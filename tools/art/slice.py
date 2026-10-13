"""Нарезка листов gpt-image-2 на файлы игры (арт-библия, «Нарезка»).

    python tools/art/slice.py slice <id>                         в assets/ (только из платного рендера)
    python tools/art/slice.py slice <id> --out tools/art/out/sliced   в другую папку (заглушки игры не трогаются)
    python tools/art/slice.py slice all --out tools/art/out/sliced
    python tools/art/slice.py slice <id> --src путь/к/листу.png   резать другой файл вместо out/<id>.png

Алгоритм для листов спрайтов:
1. Цвет фона определяется по самому листу: медиана краёв листа, затем гладкое поле фона по блокам
   (модель не попадает в #3DBBE0 и даёт градиент); допуск по цвету подбирается по шуму фона.
2. Границы ячеек ищутся по полосам фонового цвета рядом с расчётными линиями сетки: сначала строки
   по всей ширине, затем столбцы внутри каждой строки. Ручные границы — поле bounds в манифесте.
3. Фон в ячейке удаляется заливкой от её краёв (связные области цвета фона и его теней/мазков,
   касающиеся края). Белое и светлое внутри объекта заливка не трогает: туда нет пути через фон.
   Замкнутые просветы чистого цвета фона (ручка, кольцо) тоже становятся прозрачными.
4. Кромка: альфа по разложению смеси «объект ↔ фон», сглаживание на 1–2 пикселя, цвет полупрозрачных
   пикселей берётся у ближайшего чистого пикселя объекта — голубая кайма подавляется.
5. Спрайт обрезается по содержимому и приводится к размеру, который ждёт игра (src/data/art.ts):
   портреты — общий холст на все эмоции персонажа (персонаж определяется по имени спрайта, а не по
   строке листа), общий масштаб и общая линия ног; улики — квадрат; концовки — панели без удаления
   фона; фоны — центральная обрезка до 16:9 и масштабирование. Поле copies манифеста дописывает
   копии нарезанных спрайтов под другими именами.
"""
from __future__ import annotations

import argparse
import math
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402

# ---------------------------------------------------------------------------
# Цвет
# ---------------------------------------------------------------------------

_M_RGB2XYZ = np.array(
    [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]],
    dtype=np.float32,
)
_WHITE = np.array([0.95047, 1.0, 1.08883], dtype=np.float32)


def srgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """sRGB 0..255 (любой формы ...x3) → CIE Lab (D65), float32."""
    c = np.asarray(rgb, dtype=np.float32) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    xyz = (lin @ _M_RGB2XYZ.T) / _WHITE
    eps, k = 216 / 24389, 24389 / 27
    f = np.where(xyz > eps, np.cbrt(xyz), (k * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1).astype(np.float32)


def delta_e(lab: np.ndarray, ref: np.ndarray) -> np.ndarray:
    return np.sqrt(((lab - ref) ** 2).sum(axis=-1))


def rgb_hex(rgb) -> str:
    r, g, b = (int(round(float(v))) for v in rgb)
    return f"#{r:02X}{g:02X}{b:02X}"


# ---------------------------------------------------------------------------
# Морфология и связность (numpy, без scipy)
# ---------------------------------------------------------------------------


def shifted(a: np.ndarray, dy: int, dx: int, fill) -> np.ndarray:
    """out[y, x] = a[y + dy, x + dx]; за краем — fill."""
    out = np.full_like(a, fill)
    h, w = a.shape[:2]
    if abs(dy) >= h or abs(dx) >= w:
        return out
    out[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)] = a[max(0, dy):h - max(0, -dy), max(0, dx):w - max(0, -dx)]
    return out


def dilate(mask: np.ndarray, r: int = 1) -> np.ndarray:
    out = mask.copy()
    for _ in range(r):
        cur = out.copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy or dx:
                    out |= shifted(cur, dy, dx, False)
    return out


def erode(mask: np.ndarray, r: int = 1) -> np.ndarray:
    return ~dilate(~mask, r)


def label(mask: np.ndarray) -> tuple[np.ndarray, int]:
    """Связные компоненты (8-связность). Векторно: серии пикселей по строкам + слияние перекрывающихся серий."""
    mask = np.asarray(mask, dtype=bool)
    h, w = mask.shape
    m = np.zeros((h, w + 2), dtype=np.int8)
    m[:, 1:-1] = mask
    d = np.diff(m, axis=1)
    sr, sc = np.nonzero(d == 1)  # начало серии (столбец)
    er, ec = np.nonzero(d == -1)  # конец серии (не включительно)
    n = sr.size
    if n == 0:
        return np.zeros((h, w), np.int32), 0
    stride = w + 2
    key_s = sr.astype(np.int64) * stride + sc
    key_e = er.astype(np.int64) * stride + ec
    # для серии b в строке y: серии строки y-1 с e_a >= s_b и s_a <= e_b (8-связность)
    prev = sr - 1
    lo = np.searchsorted(key_e, prev.astype(np.int64) * stride + sc, side="left")
    hi = np.searchsorted(key_s, prev.astype(np.int64) * stride + ec, side="right") - 1
    cnt = np.where(sr > 0, np.clip(hi - lo + 1, 0, None), 0)
    if cnt.sum():
        u = np.repeat(np.arange(n), cnt)
        start = np.repeat(lo, cnt)
        offs = np.arange(cnt.sum()) - np.repeat(np.cumsum(cnt) - cnt, cnt)
        v = start + offs
    else:
        u = v = np.zeros(0, np.int64)
    lab = np.arange(n)
    if u.size:
        while True:
            lu, lv = lab[u], lab[v]
            if np.array_equal(lu, lv):
                break
            mn = np.minimum(lu, lv)
            np.minimum.at(lab, lu, mn)
            np.minimum.at(lab, lv, mn)
            while True:
                nl = lab[lab]
                if np.array_equal(nl, lab):
                    break
                lab = nl
    _, comp = np.unique(lab, return_inverse=True)
    comp = comp + 1
    diff = np.zeros((h, w + 1), np.int64)
    diff[sr, sc] = comp
    diff[er, ec] -= comp
    return np.cumsum(diff, axis=1)[:, :w].astype(np.int32), int(comp.max())


def border_labels(labels: np.ndarray) -> np.ndarray:
    edge = np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]])
    u = np.unique(edge)
    return u[u > 0]


def box_sum(a: np.ndarray, r: int) -> np.ndarray:
    """Сумма по окну (2r+1)x(2r+1) с нулями за краем (через кумулятивные суммы)."""
    pad = [(r + 1, r), (r + 1, r)] + [(0, 0)] * (a.ndim - 2)
    c = np.pad(a.astype(np.float64), pad).cumsum(0).cumsum(1)
    k = 2 * r + 1
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]).astype(np.float32)


def shade_like(lab: np.ndarray, field_lab: np.ndarray) -> np.ndarray:
    """Тот же тон, что у фона, сопоставимая насыщенность, другая светлота: тени, мазки, кайма."""
    fa, fb, fl = field_lab[..., 1], field_lab[..., 2], field_lab[..., 0]
    ca = np.hypot(lab[..., 1], lab[..., 2])
    cb = np.hypot(fa, fb)
    cos = (lab[..., 1] * fa + lab[..., 2] * fb) / (ca * cb + 1e-6)
    return (cb > 12) & (cos > math.cos(math.radians(12))) & (ca > 0.55 * cb) & (ca < 1.5 * cb) & (lab[..., 0] > 0.35 * fl) & (lab[..., 0] < 1.12 * fl)


def smooth3(a: np.ndarray) -> np.ndarray:
    """Биномиальное сглаживание 3x3 (≈ гаусс с радиусом 0.7 пикселя)."""
    k = (0.25, 0.5, 0.25)
    t = sum(w * shifted(a, 0, dx, 0.0) for w, dx in zip(k, (-1, 0, 1)))
    t = np.where(np.isfinite(t), t, 0)
    return sum(w * shifted(t, dy, 0, 0.0) for w, dy in zip(k, (-1, 0, 1)))


# ---------------------------------------------------------------------------
# Модель фона
# ---------------------------------------------------------------------------

TOL_MIN, TOL_MAX = 6.0, 16.0  # ΔE76; пыльно-голубой палитры отстоит от фона на ≈24


@dataclass
class BgModel:
    seed_rgb: np.ndarray
    field_lab: np.ndarray  # h x w x 3
    field_rgb: np.ndarray  # h x w x 3
    d: np.ndarray  # ΔE пикселя до поля фона
    shade: np.ndarray  # bool: тот же тон, что у фона (тени, мазки, заливки другой светлоты)
    tol: float  # строгий допуск: замкнутые просветы, проверка остатков фона
    noise: float

    @property
    def flood_tol(self) -> float:
        """Допуск заливки от краёв (гистерезис): шире строгого, чтобы сглаженный край тени или мазка
        не прилипал к объекту; заливка идёт только по связности от края, а цвета палитры дальше 16."""
        return max(self.tol, min(2.0 * self.tol, TOL_MAX))

    def passable(self, use_shade: bool = True) -> np.ndarray:
        return (self.d < self.flood_tol) | self.shade if use_shade else self.d < self.flood_tol


def _block_field(lab: np.ndarray, cand: np.ndarray, block: int, fallback: np.ndarray) -> np.ndarray:
    h, w = cand.shape
    gh, gw = math.ceil(h / block), math.ceil(w / block)
    grid = np.full((gh, gw, 3), np.nan, np.float32)
    need = max(16, block * block // 5)
    for gy in range(gh):
        for gx in range(gw):
            ys, xs = slice(gy * block, min(h, (gy + 1) * block)), slice(gx * block, min(w, (gx + 1) * block))
            m = cand[ys, xs]
            if m.sum() >= need:
                grid[gy, gx] = np.median(lab[ys, xs][m], axis=0)
    if np.isnan(grid[..., 0]).all():
        grid[:] = fallback
    for _ in range(gh + gw):  # заполнение пустых блоков средним соседей
        miss = np.isnan(grid[..., 0])
        if not miss.any():
            break
        acc = np.zeros_like(grid)
        cnt = np.zeros((gh, gw, 1), np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nb = shifted(grid, dy, dx, np.nan)
            ok = ~np.isnan(nb[..., :1])
            acc += np.where(ok, nb, 0)
            cnt += ok
        fill = acc / np.maximum(cnt, 1)
        grid = np.where(miss[..., None] & (cnt > 0), fill, grid)
    # блоки → пиксели (билинейно, по центрам блоков)
    out = np.empty((h, w, 3), np.float32)
    for c in range(3):
        im = Image.fromarray(grid[..., c].astype(np.float32), mode="F").resize((gw * block, gh * block), Image.Resampling.BILINEAR)
        out[..., c] = np.asarray(im)[:h, :w]
    return out


def lab_to_rgb(lab: np.ndarray) -> np.ndarray:
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    fy = (L + 16) / 116
    fx, fz = fy + a / 500, fy - b / 200
    eps, k = 216 / 24389, 24389 / 27
    x = np.where(fx ** 3 > eps, fx ** 3, (116 * fx - 16) / k)
    y = np.where(L > k * eps, fy ** 3, L / k)
    z = np.where(fz ** 3 > eps, fz ** 3, (116 * fz - 16) / k)
    xyz = np.stack([x, y, z], -1) * _WHITE
    lin = xyz @ np.linalg.inv(_M_RGB2XYZ).T
    lin = np.clip(lin, 0, 1)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    return (srgb * 255).astype(np.float32)


def estimate_background(rgb: np.ndarray, lab: np.ndarray, tol: float | None = None) -> BgModel:
    h, w = lab.shape[:2]
    b = max(3, int(round(0.012 * min(h, w))))
    ring = np.concatenate([lab[:b].reshape(-1, 3), lab[-b:].reshape(-1, 3), lab[:, :b].reshape(-1, 3), lab[:, -b:].reshape(-1, 3)])
    seed = np.median(ring, axis=0)
    near = delta_e(ring, seed) < 15
    if near.sum() > ring.shape[0] * 0.2:
        seed = np.median(ring[near], axis=0)
    block = max(16, int(round(min(h, w) / 20)))
    field_lab = _block_field(lab, delta_e(lab, seed) < 22, block, seed)
    field_lab = _block_field(lab, delta_e(lab, field_lab) < 12, block, seed)
    d = delta_e(lab, field_lab)
    bgpix = d < 12
    noise = float(np.percentile(d[bgpix], 90)) if bgpix.any() else 3.0
    if tol is None:
        tol = float(np.clip(2.5 * noise + 3.0, TOL_MIN, TOL_MAX))
    shade = shade_like(lab, field_lab)  # тени и мазки
    seed_rgb = lab_to_rgb(seed[None, :])[0]
    return BgModel(seed_rgb=seed_rgb, field_lab=field_lab, field_rgb=lab_to_rgb(field_lab), d=d, shade=shade, tol=tol, noise=noise)


# ---------------------------------------------------------------------------
# Сетка
# ---------------------------------------------------------------------------


def _best_line(frac: np.ndarray, center: float, half: float) -> tuple[int, float]:
    n = frac.size
    lo, hi = max(1, int(center - half)), min(n - 1, int(center + half) + 1)
    seg = frac[lo:hi]
    best = float(seg.max())
    good = seg >= best - 0.004
    pad = np.concatenate([[False], good, [False]])
    st = np.nonzero(~pad[:-1] & pad[1:])[0]
    en = np.nonzero(pad[:-1] & ~pad[1:])[0]
    # самая широкая полоса фона; при равенстве — ближайшая к расчётной линии
    mids = (st + en - 1) / 2 + lo
    order = sorted(range(st.size), key=lambda i: (-(en[i] - st[i]), abs(mids[i] - center)))
    return int(round(mids[order[0]])), best


def _resolve(lines, length: int) -> list[int]:
    vals = [float(v) for v in lines]
    if all(v <= 1.0 for v in vals):
        vals = [v * length for v in vals]
    return [int(round(v)) for v in vals]


@dataclass
class Grid:
    rows: list[int]
    cols: list[list[int]]  # по строкам
    notes: list[str] = field(default_factory=list)

    def cell(self, r: int, c: int) -> tuple[int, int, int, int]:
        return self.cols[r][c], self.rows[r], self.cols[r][c + 1], self.rows[r + 1]


def detect_grid(passable: np.ndarray, rows: int, cols: int, bounds: dict | None = None, window: float = 0.22) -> Grid:
    h, w = passable.shape
    notes: list[str] = []
    if bounds and "rows" in bounds:
        rl = _resolve(bounds["rows"], h)
        notes.append("строки: ручные границы из манифеста")
    else:
        frac = np.convolve(passable.mean(axis=1), np.ones(3) / 3, mode="same")
        rl = [0]
        for k in range(1, rows):
            pos, q = _best_line(frac, k * h / rows, window * h / rows)
            rl.append(pos)
            if q < 0.985:
                notes.append(f"граница строк {k}/{k + 1}: в лучшей полосе фона {q:.1%} пикселей — объект пересекает линию сетки")
        rl.append(h)
    cl: list[list[int]] = []
    manual_cols = bounds.get("cols") if bounds else None
    for r in range(rows):
        if manual_cols is not None:
            line = manual_cols[r] if isinstance(manual_cols[0], (list, tuple)) else manual_cols
            cl.append(_resolve(line, w))
            continue
        band = passable[rl[r]:rl[r + 1]]
        frac = np.convolve(band.mean(axis=0), np.ones(3) / 3, mode="same")
        line = [0]
        for k in range(1, cols):
            pos, q = _best_line(frac, k * w / cols, window * w / cols)
            line.append(pos)
            if q < 0.985:
                notes.append(f"строка {r + 1}, граница столбцов {k}/{k + 1}: в лучшей полосе фона {q:.1%} — объект пересекает линию сетки")
        line.append(w)
        cl.append(line)
    if manual_cols is not None:
        notes.append("столбцы: ручные границы из манифеста")
    return Grid(rows=rl, cols=cl, notes=notes)


# ---------------------------------------------------------------------------
# Вырезание объекта из ячейки
# ---------------------------------------------------------------------------


@dataclass
class SliceOptions:
    tolerance: float | None = None
    shade: bool = True
    holes: bool = True
    multi_part: frozenset[str] = frozenset()
    margin: int = 4

    @classmethod
    def from_spec(cls, spec: C.ImageSpec) -> "SliceOptions":
        o = spec.slice_opts
        return cls(
            tolerance=float(o["tolerance"]) if o.get("tolerance") is not None else None,
            shade=bool(o.get("shade", True)),
            holes=bool(o.get("holes", True)),
            multi_part=frozenset(o.get("multi_part") or ()),
        )


@dataclass
class Cut:
    name: str
    cell: tuple[int, int, int, int]
    box: tuple[int, int, int, int]  # рамка содержимого на листе
    rgba: np.ndarray  # uint8, обрезано по box
    alpha_cell: np.ndarray  # float32, альфа во всей ячейке (для тестов и отчёта)
    removed: float  # доля ячейки, ставшая прозрачной
    center_x: float  # медиана массы альфы по горизонтали, в координатах rgba
    objects: int
    warnings: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    hue: np.ndarray | None = None  # единичный вектор тона фона в плоскости a, b (Lab)


def _matte(rgb: np.ndarray, B: np.ndarray, fg: np.ndarray, field_lab: np.ndarray, tol: float) -> tuple[np.ndarray, np.ndarray]:
    """Альфа и очищенный цвет на кромке объекта.

    Пиксель кромки C считается смесью цвета объекта F и местного фона Bl: C = Bl + a (F - Bl).
    F ищется сначала среди внутренних пикселей объекта (не ближе 3 пикс. к фону) в радиусе 4 —
    у них нет примеси фона; для тонких деталей (усы, линии) — среди более «чистых» пикселей кромки.
    Цвет полупрозрачного пикселя берётся у F, поэтому голубая кайма не остаётся.
    """
    h, w = fg.shape
    bgm = ~fg
    band_in = fg & dilate(bgm, 2)
    band_out = bgm & dilate(fg, 1)
    band = band_in | band_out
    interior = fg & ~band_in
    alpha = fg.astype(np.float32)
    color = rgb.copy()
    if not band.any():
        return alpha, color
    # местный фон: среднее чистых пикселей фона (не ближе 2 пикс. к объекту) в окне 7x7 —
    # кромка у тени или мазка раскладывается относительно настоящего соседнего фона
    pure = bgm & ~band_out
    ys, xs = np.nonzero(band)
    cnt = box_sum(pure.astype(np.float32), 3)[ys, xs]
    num = box_sum(rgb * pure[..., None], 3)[ys, xs]
    Bl = np.where((cnt > 0.5)[:, None], num / np.maximum(cnt, 1e-3)[:, None], B[ys, xs])
    Cc = rgb[ys, xs]
    cb = Cc - Bl
    own = (cb * cb).sum(1)
    n = ys.size
    best_res = np.full(n, np.inf, np.float32)
    best_a = np.zeros(n, np.float32)
    best_F = Cc.copy()

    def scan(cand: np.ndarray, radius: int, purity: bool, todo: np.ndarray) -> None:
        nonlocal best_res, best_a, best_F
        idx = np.nonzero(todo)[0]
        if idx.size == 0:
            return
        y, x, cbi, Bi, owni = ys[idx], xs[idx], cb[idx], Bl[idx], own[idx]
        for dy in range(-radius, radius + 1):
            for dx in range(-radius, radius + 1):
                if not (dy or dx):
                    continue
                yy, xx = y + dy, x + dx
                inb = (yy >= 0) & (yy < h) & (xx >= 0) & (xx < w)
                yy, xx = np.clip(yy, 0, h - 1), np.clip(xx, 0, w - 1)
                ok = inb & cand[yy, xx]
                F = rgb[yy, xx]
                v = F - Bi
                den = (v * v).sum(1)
                ok &= den > 400.0
                if purity:
                    ok &= den >= owni
                a = np.clip((cbi * v).sum(1) / np.maximum(den, 1e-3), 0.0, 1.0)
                res = ((cbi - a[:, None] * v) ** 2).sum(1) + 2.0 * (dy * dy + dx * dx)
                better = ok & (res < best_res[idx])
                if better.any():
                    j = idx[better]
                    best_res[j] = res[better]
                    best_a[j] = a[better]
                    best_F[j] = F[better]

    scan(interior, 4, False, np.ones(n, bool))
    scan(fg, 2, True, ~np.isfinite(best_res))
    found = np.isfinite(best_res)
    # запасной цвет для пикселей без пары: ближайший пиксель объекта
    any_F = Cc.copy()
    has_any = np.zeros(n, bool)
    for r in (1, 2):
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                if max(abs(dy), abs(dx)) != r:
                    continue
                yy, xx = np.clip(ys + dy, 0, h - 1), np.clip(xs + dx, 0, w - 1)
                m = ~has_any & fg[yy, xx]
                any_F[m] = rgb[yy[m], xx[m]]
                has_any |= m
    is_fg = fg[ys, xs]
    a_band = np.where(found, best_a, is_fg.astype(np.float32))
    unmixed = np.clip(Bl + cb / np.maximum(a_band, 1e-3)[:, None], 0, 255)
    ref = np.where(found[:, None], best_F, np.where((is_fg | ~has_any)[:, None], Cc, any_F))
    col = np.where((found & (a_band >= 0.6))[:, None], unmixed, ref)
    # подавление оттенка фона: если цвет кромки всё ещё похож на фон или его тень — берём цвет объекта
    fl = field_lab[ys, xs]
    lab_col = srgb_to_lab(col)
    still_bg = (delta_e(lab_col, srgb_to_lab(Bl)) < tol * 1.5) | (delta_e(lab_col, fl) < tol * 1.5) | shade_like(lab_col, fl)
    alt = np.where(found[:, None], best_F, any_F)
    col = np.where((still_bg & (found | has_any))[:, None], alt, col)
    # подавление фонового оттенка: у тонких деталей (усы, линии) даже «чистый» сосед — смесь с фоном,
    # поэтому на кромке вычитаем составляющую цветности вдоль тона фона (в Lab, светлота не меняется)
    lab_col = srgb_to_lab(col)
    hue = fl[:, 1:3] / np.maximum(np.hypot(fl[:, 1], fl[:, 2]), 1e-3)[:, None]
    lean = (lab_col[:, 1:3] * hue).sum(1)
    lab_col[:, 1:3] -= np.maximum(lean, 0.0)[:, None] * hue
    col = np.where((lean > 0)[:, None], lab_to_rgb(lab_col), col)
    alpha[ys, xs] = a_band
    color[ys, xs] = col
    # смягчение края на 1–2 пикселя; прозрачность не выходит за кольцо band_out,
    # где цвет уже очищен, иначе чистый фон получил бы альфу со своим голубым цветом
    soft = smooth3(alpha)
    zone = dilate(band, 1)
    alpha = np.where(zone, np.minimum(np.maximum(soft, alpha * 0.5), 1.0), alpha)
    alpha = np.where(interior, 1.0, alpha)
    alpha = np.where(fg | band_out, alpha, 0.0)
    return alpha.astype(np.float32), color


POCKET_LEAN = 0.3  # пиксель кармашка: сдвиг цветности к тону фона больше этой доли цветности фона
POCKET_PEAK = 0.55  # хотя бы один пиксель кармашка сдвинут сильнее (пыльно-голубой палитры — ≈ 0.39)
POCKET_MAX_AREA = 0.0004  # кармашек не больше этой доли ячейки (≈ 400 пикс. в ячейке 1024x1024)


def _narrow_pockets(sub: np.ndarray, field_lab: np.ndarray, fg: np.ndarray, outer: np.ndarray) -> np.ndarray:
    """Узкие щели фона внутри объекта: между пальцами, листьями венка, ногой и чемоданом.

    Щель в 2–4 пикселя целиком состоит из смеси фона с контуром — чистого пикселя фона в ней нет,
    поэтому ни заливка от краёв, ни критерий дыр, ни остаточный фон (d < допуска) её не находят,
    и на тёплой палитре она остаётся голубой точкой. Признак щели — небольшая замкнутая область,
    сдвинутая по цветности к тону фона, с пиком сдвига не меньше POCKET_PEAK его цветности.
    Пыльно-голубые детали (сдвиг ≈ 0.39) и крупные области под признак не подходят. Полосу в 2 пикселя
    у внешнего фона признак не трогает: это кромка силуэта, её раскладывает _matte (band_in той же ширины);
    щель, открытая наружу (между пальцами ног), убирается своей частью глубже этой полосы.
    """
    ab = field_lab[..., 1:3]
    chroma = np.hypot(ab[..., 0], ab[..., 1])
    none = np.zeros_like(fg)
    if float(np.median(chroma)) <= 12:  # у фона нет выраженного тона — сдвиг к нему не определён
        return none
    rel = (srgb_to_lab(sub)[..., 1:3] * ab).sum(-1) / np.maximum(chroma, 1e-3) ** 2
    cand = fg & (rel > POCKET_LEAN) & ~dilate(outer, 2)
    pl, pn = label(cand)
    if not pn:
        return none
    sizes = np.bincount(pl.ravel())
    peak = np.full(sizes.size, -np.inf, np.float32)
    np.maximum.at(peak, pl.ravel(), rel.ravel().astype(np.float32))
    ok = (sizes <= max(16, int(POCKET_MAX_AREA * fg.size))) & (peak >= POCKET_PEAK)
    ok[0] = False
    ids = np.nonzero(ok)[0]
    return np.isin(pl, ids) if ids.size else none


def cut_cell(rgb: np.ndarray, bg: BgModel, rect: tuple[int, int, int, int], name: str, opts: SliceOptions) -> Cut:
    x0, y0, x1, y1 = rect
    sub = rgb[y0:y1, x0:x1].astype(np.float32)
    d = bg.d[y0:y1, x0:x1]
    passable = d < bg.flood_tol
    if opts.shade:
        passable = passable | bg.shade[y0:y1, x0:x1]
    h, w = passable.shape
    area = h * w
    warns: list[str] = []
    lab_p, _ = label(passable)
    outer = np.isin(lab_p, border_labels(lab_p))
    fg = ~outer
    hole_px = 0
    if opts.holes and fg.any():
        strict = (d < bg.tol) & fg
        hl, hn = label(strict)
        if hn:
            sizes = np.bincount(hl.ravel())
            # крупный замкнутый просвет цвета фона — сквозная дыра (ручка, кольцо, промежуток рука–тело);
            # мелкий — только если в нём есть почти чистый пиксель фона (щель между линиями, а не шумные
            # пиксели пыльно-голубой детали, которые лишь краем попали в допуск)
            min_d = np.full(sizes.size, np.inf, np.float32)
            np.minimum.at(min_d, hl.ravel(), d.ravel())
            big = (sizes >= max(24, int(0.0001 * area))) | ((sizes >= 3) & (min_d < 0.35 * bg.tol))
            big[0] = False
            ids = np.nonzero(big)[0]
            if ids.size:
                holes = np.isin(hl, ids)
                hole_px = int(holes.sum())
                fg &= ~holes
    fl, fn = label(fg)
    objects = 0
    notes: list[str] = []
    if fn:
        sizes = np.bincount(fl.ravel())[1:]
        main = int(np.argmax(sizes)) + 1
        on_edge = set(border_labels(fl).tolist())
        my, mx = np.nonzero(fl == main)
        pad = 0.01 * max(h, w)  # свои отделённые детали (капли, крошки) лежат в рамке объекта, подписи — вне её
        main_box = (mx.min() - pad, my.min() - pad, mx.max() + pad, my.max() + pad)
        keep = [main]
        dropped_edge = dropped_far = 0
        for i, s in enumerate(sizes, start=1):
            if i == main or s < max(12, 0.002 * sizes.max()):
                continue
            comp = fl == i
            dm = d[comp]
            if np.median(dm) < 2.2 * bg.tol and np.percentile(dm, 95) < 40:
                continue  # мазок или пятно на фоне, не часть объекта
            if i in on_edge:
                dropped_edge += int(s)  # кусок соседнего объекта, заходящий через границу ячейки
                continue
            if name not in opts.multi_part and s < 0.02 * sizes[main - 1]:
                cy, cx = np.nonzero(comp)
                if cx.max() < main_box[0] or cx.min() > main_box[2] or cy.max() < main_box[1] or cy.min() > main_box[3]:
                    dropped_far += 1  # мелочь в стороне от объекта: подпись, номер, клякса
                    continue
            keep.append(i)
        fg = np.isin(fl, keep)
        objects = int(sum(1 for i in keep if sizes[i - 1] >= 0.1 * sizes[main - 1]))
        if dropped_edge:
            warns.append(f"у границы ячейки отброшен чужой кусок ({dropped_edge} пикс.) — сосед заходит в ячейку")
        if dropped_far:
            warns.append(f"отброшены мелкие детали в стороне от объекта ({dropped_far} шт.) — подпись или клякса? проверьте превью")
    else:
        fg[:] = False
    if not fg.any() or fg.sum() < 0.005 * area:
        raise C.ArtError(f"{name}: в ячейке {rect} не найден объект (почти весь фон) — проверьте сетку (превью *_grid.png) или задайте bounds")
    if objects > 1 and name not in opts.multi_part:
        warns.append(f"в ячейке {objects} крупных отдельных объекта (ждали один)")
    # Остаточный фон: крошечные кармашки цвета фона между линиями (венок, пальцы, край очков),
    # до которых не дошёл критерий дыр. На тёплой палитре они читаются как голубые пятна,
    # поэтому пиксели в допуске заливки внутри объекта становятся прозрачными. Пыльно-голубые детали
    # персонажей (халат Беркли) лежат далеко за допуском и не задеваются.
    resid = fg & (d < bg.flood_tol)
    if resid.any():
        fg &= ~resid
        hole_px += int(resid.sum())
    if opts.holes and fg.any():
        pockets = _narrow_pockets(sub, bg.field_lab[y0:y1, x0:x1], fg, outer)
        if pockets.any():
            fg &= ~pockets
            hole_px += int(pockets.sum())
    sides =[s for s, m in (("сверху", fg[0]), ("снизу", fg[-1]), ("слева", fg[:, 0]), ("справа", fg[:, -1])) if m.any()]
    if sides:
        warns.append("касается границы ячейки " + ", ".join(sides) + " — возможно, обрезан или задет сосед")
    alpha, color = _matte(sub, bg.field_rgb[y0:y1, x0:x1], fg, bg.field_lab[y0:y1, x0:x1], bg.tol)
    opaque = alpha >= 0.99
    left_bg = opaque & (d < bg.tol)
    if left_bg.sum() > max(40, 0.003 * opaque.sum()):
        warns.append(f"внутри спрайта осталось {int(left_bg.sum())} пикс. цвета фона ({left_bg.sum() / opaque.sum():.1%}) — мелкие просветы или голубые детали")
    if hole_px:
        notes.append(f"просветы фона внутри: {hole_px} пикс. → прозрачные")
    ys, xs = np.nonzero(alpha > 2 / 255)
    by0, by1 = max(0, ys.min() - opts.margin), min(h, ys.max() + 1 + opts.margin)
    bx0, bx1 = max(0, xs.min() - opts.margin), min(w, xs.max() + 1 + opts.margin)
    a8 = np.clip(np.round(alpha * 255), 0, 255).astype(np.uint8)
    rgba = np.dstack([np.clip(np.round(color), 0, 255).astype(np.uint8), a8])[by0:by1, bx0:bx1].copy()
    rgba[rgba[..., 3] == 0, :3] = 0
    mass = alpha[by0:by1, bx0:bx1].sum(axis=0)
    cum = np.cumsum(mass)
    center_x = float(np.searchsorted(cum, cum[-1] / 2)) if cum[-1] > 0 else (bx1 - bx0) / 2
    return Cut(
        name=name,
        cell=rect,
        box=(int(x0 + bx0), int(y0 + by0), int(x0 + bx1), int(y0 + by1)),
        rgba=rgba,
        alpha_cell=alpha,
        removed=float(1 - fg.mean()),
        center_x=center_x,
        objects=objects,
        warnings=warns,
        notes=notes,
        hue=_bg_hue(bg),
    )


def _bg_hue(bg: BgModel) -> np.ndarray | None:
    ab = srgb_to_lab(bg.seed_rgb)[1:3]
    n = float(np.hypot(*ab))
    return (ab / n).astype(np.float32) if n > 12 else None


# ---------------------------------------------------------------------------
# Приведение к размерам игры
# ---------------------------------------------------------------------------


def suppress_hue(rgba: np.ndarray, hue: np.ndarray | None) -> np.ndarray:
    """Убирает составляющую цветности вдоль тона фона у полупрозрачных пикселей (светлота не меняется)."""
    if hue is None:
        return rgba
    out = rgba.copy()
    semi = (out[..., 3] > 0) & (out[..., 3] < 250)
    if not semi.any():
        return out
    lab = srgb_to_lab(out[semi][:, :3].astype(np.float32))
    lean = lab[:, 1:3] @ hue
    m = lean > 0
    if m.any():
        lab[m, 1:3] -= lean[m, None] * hue
        rgb = out[semi][:, :3]
        rgb[m] = np.clip(np.round(lab_to_rgb(lab[m])), 0, 255).astype(np.uint8)
        out[semi, :3] = rgb
    return out


def resize_rgba(rgba: np.ndarray, size: tuple[int, int], hue: np.ndarray | None = None) -> Image.Image:
    """Масштабирование с предумноженной альфой. Лепестки фильтра Ланцоша при почти нулевой альфе
    искажают тон, поэтому после масштабирования фоновый оттенок полупрозрачных пикселей подавляется ещё раз."""
    im = Image.fromarray(rgba, "RGBA").convert("RGBa")
    res = np.asarray(im.resize(size, Image.Resampling.LANCZOS).convert("RGBA"))
    return Image.fromarray(suppress_hue(res, hue), "RGBA")


def _tight(rgba: np.ndarray) -> tuple[np.ndarray, int]:
    """Обрезка по альфе без поля; возвращает массив и сдвиг слева."""
    ys, xs = np.nonzero(rgba[..., 3] > 2)
    return rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1], int(xs.min())


def portrait_owner(name: str) -> str:
    """Персонаж по имени спрайта: chars/seneca_calm.png -> seneca."""
    return name.split("/")[-1].removesuffix(".png").rsplit("_", 1)[0]


def portrait_groups(sprites: list[str]) -> list[list[int]]:
    """Номера ячеек по персонажам, в порядке первого появления. Персонаж может занимать строку листа
    (листы 1×4) или столбец (лист второстепенных 3×2): группировка идёт по имени спрайта, а не по сетке."""
    groups: dict[str, list[int]] = {}
    for i, name in enumerate(sprites):
        groups.setdefault(portrait_owner(name), []).append(i)
    return list(groups.values())


def normalize_portraits(cuts: list[Cut], size: tuple[int, int]) -> tuple[list[Image.Image], list[str]]:
    """Эмоции одного персонажа: общий холст, общий масштаб, ноги на одной линии — смена эмоции не меняет рост.

    Игра ставит портрет якорем (0.5, 1) и масштабирует по высоте текстуры (src/render/Portrait.ts),
    поэтому у всех эмоций одна высота холста и одна нижняя линия.
    """
    W, H = size
    tights = []
    for c in cuts:
        t, off = _tight(c.rgba)
        tights.append((t, c.center_x - off))
    hmax = max(t.shape[0] for t, _ in tights)
    # Холст из art.ts — минимум. Если фигуры на листе крупнее (HD-листы 1×4), холст растёт
    # пропорционально, а фигура остаётся в родном разрешении: уменьшать спрайт нельзя,
    # иначе теряется весь выигрыш в чёткости. Игра масштабирует портрет по высоте сама.
    min_h = int(math.ceil(hmax / 0.90))
    if min_h > H:
        W, H = int(round(W * min_h / H)) // 2 * 2, min_h
    top, bottom = round(0.03 * H), round(0.07 * H)
    s = (H - top - bottom) / hmax
    side = round(0.03 * W)
    need = max(max(t.shape[1] for t, _ in tights) * s + 2 * side, max(2 * max(cx * s, (t.shape[1] - cx) * s) + 2 * side for t, cx in tights))
    cw = max(W, int(math.ceil(need / 2)) * 2)
    notes = []
    if cw > W:
        notes.append(f"холст персонажа расширен до {cw}x{H}: фигуры шире {W} пикс. при общем масштабе")
    heights = [t.shape[0] for t, _ in tights]
    if min(heights) < 0.8 * hmax:
        notes.append(f"рост в разных эмоциях различается: {min(heights)}–{hmax} пикс. на листе (просили одинаковый)")
    out = []
    for t, cx in tights:
        nw, nh = max(1, round(t.shape[1] * s)), max(1, round(t.shape[0] * s))
        im = resize_rgba(t, (nw, nh), cuts[0].hue)
        canvas = Image.new("RGBA", (cw, H), (0, 0, 0, 0))
        x = int(round(cw / 2 - cx * s))
        x = min(max(x, 0), cw - nw)
        canvas.alpha_composite(im, (x, H - bottom - nh))
        out.append(canvas)
    return out, notes


def fit_square(cut: Cut, size: tuple[int, int], pad_frac: float = 0.04) -> Image.Image:
    W, H = size
    t, _ = _tight(cut.rgba)
    pad = round(pad_frac * min(W, H))
    s = min((W - 2 * pad) / t.shape[1], (H - 2 * pad) / t.shape[0])
    nw, nh = max(1, round(t.shape[1] * s)), max(1, round(t.shape[0] * s))
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    canvas.alpha_composite(resize_rgba(t, (nw, nh), cut.hue), ((W - nw) // 2, (H - nh) // 2))
    return canvas


def crop_to_aspect(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Центральная обрезка до соотношения size и масштабирование до size."""
    W, H = size
    w, h = im.size
    target = W / H
    if abs(w / h - target) > 1e-4:
        if w / h > target:
            nw = round(h * target)
            x = (w - nw) // 2
            im = im.crop((x, 0, x + nw, h))
        else:
            nh = round(w / target)
            y = (h - nh) // 2
            im = im.crop((0, y, w, y + nh))
    if im.size != (W, H):
        im = im.resize((W, H), Image.Resampling.LANCZOS)
    return im


# ---------------------------------------------------------------------------
# Нарезка изображения целиком
# ---------------------------------------------------------------------------


@dataclass
class SliceResult:
    spec_id: str
    outputs: list[tuple[str, Image.Image]]  # путь внутри assets/ и картинка
    info: list[str]
    warnings: list[str]
    grid: Grid | None = None
    cuts: list[Cut] = field(default_factory=list)
    panels: list[tuple[int, int, int, int]] = field(default_factory=list)
    bg: BgModel | None = None
    errors: list[str] = field(default_factory=list)  # нарезка не удалась: файлы не пишутся


def slice_sheet(img: Image.Image, spec: C.ImageSpec, game: C.GameArt, sheet_bg_hex: str, opts: SliceOptions | None = None) -> SliceResult:
    opts = opts or SliceOptions.from_spec(spec)
    rgb = np.asarray(img.convert("RGB")).astype(np.float32)
    info: list[str] = []
    warnings: list[str] = []
    h, w = rgb.shape[:2]
    if (w, h) != spec.wh:
        warnings.append(f"размер листа {w}x{h}, в манифесте {spec.size}: сетка считается по фактическому размеру")
    lab = srgb_to_lab(rgb)
    bg = estimate_background(rgb, lab, opts.tolerance)
    nominal = srgb_to_lab(np.array(C_hex(sheet_bg_hex), np.float32))
    de_nom = float(delta_e(srgb_to_lab(bg.seed_rgb), nominal))
    info.append(f"фон листа {rgb_hex(bg.seed_rgb)} (ΔE от {sheet_bg_hex} = {de_nom:.1f}), шум фона ΔE p90 = {bg.noise:.1f}, допуск ΔE = {bg.tol:.1f} (заливка от краёв {bg.flood_tol:.1f})")
    if de_nom > 25:
        warnings.append(f"фон листа {rgb_hex(bg.seed_rgb)} далёк от {sheet_bg_hex} (ΔE {de_nom:.0f}) — проверьте, что фон действительно однотонный")
    passable = bg.passable(opts.shade)
    grid = detect_grid(passable, spec.rows, spec.cols, spec.bounds)
    warnings += [n for n in grid.notes if "ручные" not in n]
    info += [n for n in grid.notes if "ручные" in n]
    info.append("сетка: строки " + str(grid.rows) + "; столбцы " + " | ".join(str(c) for c in grid.cols))
    res = SliceResult(spec_id=spec.id, outputs=[], info=info, warnings=warnings, grid=grid, bg=bg)
    if spec.kind == "endings":
        return _slice_panels(rgb, bg, passable, grid, spec, game, res)
    cuts: list[Cut] = []
    for idx, name in enumerate(spec.sprites):
        r, c = divmod(idx, spec.cols)
        try:
            cut = cut_cell(rgb, bg, grid.cell(r, c), name, opts)
        except C.ArtError as e:  # пустая ячейка: собираем все ошибки, превью сетки всё равно сохраняется
            res.errors.append(e.msg)
            continue
        cuts.append(cut)
        res.warnings += [f"{name}: {m}" for m in cut.warnings]
    res.cuts = cuts
    if res.errors:
        return res
    if spec.kind == "portraits":
        size = game.sizes["portrait"]
        outs: list[Image.Image | None] = [None] * len(cuts)
        for idxs in portrait_groups(spec.sprites):
            group = [cuts[i] for i in idxs]
            who = portrait_owner(group[0].name)
            ims, notes = normalize_portraits(group, size)
            res.warnings += [f"{who}: {n}" for n in notes if "различается" in n]
            res.info += [f"{who}: {n}" for n in notes if "различается" not in n]
            for i, im in zip(idxs, ims):
                outs[i] = im
        res.outputs += [(c.name, im) for c, im in zip(cuts, outs)]
    elif spec.kind == "items":
        size = game.sizes["item"]
        res.outputs += [(c.name, fit_square(c, size)) for c in cuts]
    else:
        raise C.ArtError(f"неизвестный вид листа {spec.kind}")
    # Копии (copies в манифесте): тот же нарезанный спрайт под другим именем, после всех спрайтов листа.
    by_name = dict(res.outputs)
    res.outputs += [(dest, by_name[src].copy()) for dest, src in spec.copies.items()]
    return res


def C_hex(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _slice_panels(rgb: np.ndarray, bg: BgModel, passable: np.ndarray, grid: Grid, spec: C.ImageSpec, game: C.GameArt, res: SliceResult) -> SliceResult:
    """Триптих: панели между полосами фона, без удаления фона, к размеру концовки."""
    size = game.sizes["ending"]
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    for c, name in enumerate(spec.sprites):
        x0, y0, x1, y1 = grid.cell(0, c)
        p = passable[y0:y1, x0:x1]
        cols_paint = np.nonzero(p.mean(axis=0) < 0.5)[0]
        rows_paint = np.nonzero(p.mean(axis=1) < 0.5)[0]
        if cols_paint.size == 0 or rows_paint.size == 0:
            res.errors.append(f"{name}: в полосе {x0}–{x1} не найдена панель (почти весь фон)")
            continue
        px0, px1 = x0 + int(cols_paint.min()), x0 + int(cols_paint.max()) + 1
        py0, py1 = y0 + int(rows_paint.min()), y0 + int(rows_paint.max()) + 1
        inset = max(3, round(0.008 * min(px1 - px0, py1 - py0)))
        box = (px0 + inset, py0 + inset, px1 - inset, py1 - inset)
        ring = np.ones((box[3] - box[1], box[2] - box[0]), bool)
        ring[3:-3, 3:-3] = False
        left = float(passable[box[1]:box[3], box[0]:box[2]][ring].mean())
        if left > 0.03:
            res.warnings.append(f"{name}: по краю панели {left:.0%} пикселей цвета фона — край неровный, проверьте превью")
        pw, ph = box[2] - box[0], box[3] - box[1]
        target = size[0] / size[1]
        lost = 1 - min(pw / ph / target, target / (pw / ph))
        res.info.append(f"{name}: панель {pw}x{ph} в ({box[0]}, {box[1]}), обрезка до {size[0]}:{size[1]} теряет {lost:.0%}")
        if lost > 0.12:
            res.warnings.append(f"{name}: пропорции панели {pw}x{ph} далеки от {size[0]}x{size[1]}, обрезка теряет {lost:.0%}")
        res.panels.append(box)
        res.outputs.append((name, crop_to_aspect(img.crop(box), size)))
    return res


def slice_background(img: Image.Image, spec: C.ImageSpec, game: C.GameArt) -> SliceResult:
    size = game.sizes["background"]
    w, h = img.size
    out = crop_to_aspect(img.convert("RGB"), size)
    info = [f"фон {w}x{h} → центральная обрезка до 16:9 и {size[0]}x{size[1]}"]
    return SliceResult(spec_id=spec.id, outputs=[(spec.file, out)], info=info, warnings=[])


def slice_illustration(img: Image.Image, spec: C.ImageSpec, game: C.GameArt) -> SliceResult:
    """Цельная вертикальная иллюстрация: центральная обрезка к пропорции и размеру иллюстрации игры."""
    size = game.sizes["illustration"]
    w, h = img.size
    out = crop_to_aspect(img.convert("RGB"), size)
    info = [f"иллюстрация {w}x{h} → центральная обрезка до {size[0]}x{size[1]}"]
    return SliceResult(spec_id=spec.id, outputs=[(spec.file, out)], info=info, warnings=[])


def slice_image(img: Image.Image, spec: C.ImageSpec, game: C.GameArt, sheet_bg_hex: str = "#3DBBE0", opts: SliceOptions | None = None) -> SliceResult:
    if spec.kind == "background":
        return slice_background(img, spec, game)
    if spec.kind == "illustration":
        return slice_illustration(img, spec, game)
    return slice_sheet(img, spec, game, sheet_bg_hex, opts)


# ---------------------------------------------------------------------------
# Превью для проверки глазами
# ---------------------------------------------------------------------------


def _checker(w: int, h: int, cell: int = 16) -> Image.Image:
    yy, xx = np.mgrid[0:h, 0:w]
    chk = ((yy // cell + xx // cell) % 2).astype(np.uint8)
    a = np.where(chk[..., None] == 1, np.array([92, 60, 96], np.uint8), np.array([60, 40, 64], np.uint8))
    return Image.fromarray(a.astype(np.uint8), "RGB")


def save_previews(res: SliceResult, sheet: Image.Image, out_dir: Path, stem: str | None = None) -> list[Path]:
    """<id>_grid.png — лист с найденной сеткой и рамками; <id>_cut.png — спрайты на тёмной клетке (кайма видна сразу)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = stem or res.spec_id
    paths = []
    if res.grid is not None:
        g = sheet.convert("RGB").copy()
        d = ImageDraw.Draw(g)
        W, H = g.size
        lw = max(2, W // 640)
        for r in range(len(res.grid.rows) - 1):
            for x in res.grid.cols[r]:
                d.line([(x, res.grid.rows[r]), (x, res.grid.rows[r + 1])], fill=(230, 30, 30), width=lw)
        for y in res.grid.rows:
            d.line([(0, y), (W, y)], fill=(230, 30, 30), width=lw)
        for cut in res.cuts:
            d.rectangle(cut.box, outline=(255, 220, 0), width=lw)
        for box in res.panels:
            d.rectangle(box, outline=(255, 220, 0), width=lw)
        p = out_dir / f"{stem}_grid.png"
        g.save(p)
        paths.append(p)
    if res.outputs:
        thumbs = []
        for name, im in res.outputs:
            t = im.convert("RGBA")
            t.thumbnail((360, 360), Image.Resampling.LANCZOS)
            base = _checker(t.width, t.height).convert("RGBA")
            base.alpha_composite(t)
            thumbs.append((name, base))
        cols = min(4, len(thumbs))
        cw = max(t.width for _, t in thumbs) + 16
        ch = max(t.height for _, t in thumbs) + 34
        rows = math.ceil(len(thumbs) / cols)
        sheet_im = Image.new("RGB", (cols * cw, rows * ch), (30, 24, 28))
        d = ImageDraw.Draw(sheet_im)
        try:
            font = ImageFont.load_default(size=14)
        except TypeError:
            font = ImageFont.load_default()
        for i, (name, t) in enumerate(thumbs):
            r, c = divmod(i, cols)
            sheet_im.paste(t, (c * cw + 8, r * ch + 8))
            d.text((c * cw + 8, r * ch + ch - 22), f"{name}  {res.outputs[i][1].size[0]}x{res.outputs[i][1].size[1]}", fill=(235, 225, 210), font=font)
        p = out_dir / f"{stem}_cut.png"
        sheet_im.save(p)
        paths.append(p)
    return paths


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def _source_kind(src: Path) -> tuple[str, dict | None]:
    """dry-run | paid | unknown — по журналу рендера (sha256 файла)."""
    sha = C.file_sha256(src)
    e = C.entry_for_file(C.read_log(), sha)
    if e is None:
        return "unknown", None
    return ("dry-run" if e.get("dry_run") else "paid"), e


def run_one(man: C.Manifest, game: C.GameArt, image_id: str, out_dir: Path, src: Path | None, allow_dry: bool) -> int:
    spec = man.get(image_id)
    src = src or (C.OUT_DIR / f"{spec.id}.png")
    if not src.exists():
        raise C.ArtError(f"нет листа {C.rel(src)}: сначала python tools/art/generate.py render {spec.id} (или --dry-run)")
    to_assets = out_dir.resolve() == C.ASSETS_DIR.resolve()
    kind, entry = _source_kind(src)
    if to_assets and kind == "dry-run" and not allow_dry:
        raise C.ArtError(f"{C.rel(src)} — заглушка dry-run; в assets/ она затёрла бы заглушки игры. Режьте с --out tools/art/out/sliced или добавьте --allow-dry-run")
    img = Image.open(src)
    img.load()
    res = slice_image(img, spec, game, man.sheet_background)
    if res.errors:
        previews = save_previews(res, img, C.PREVIEW_DIR)
        for line in res.info + res.warnings:
            print("   " + line)
        raise C.ArtError(f"{spec.id}: нарезка не выполнена, файлы не записаны:\n  - " + "\n  - ".join(res.errors)
                         + "\n  Найденная сетка: " + ", ".join(C.rel(p) for p in previews)
                         + "\n  Задайте bounds в манифесте (README, «Если лист вышел с неровной сеткой»).")
    print(f"\n== {spec.id}: {C.rel(src)} {img.size[0]}x{img.size[1]} ({'заглушка dry-run' if kind == 'dry-run' else 'платный рендер' if kind == 'paid' else 'источник не найден в журнале'}) → {C.rel(out_dir)}")
    for line in res.info:
        print("   " + line)
    prov = C.read_provenance() if to_assets else {}
    for idx, (name, im) in enumerate(res.outputs):
        dest = out_dir / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        im.save(dest, optimize=True)
        extra = ""
        copy_of = spec.copies.get(name)
        if copy_of:
            extra = f"  копия {copy_of}"
        elif res.cuts and idx < len(res.cuts):
            cut = res.cuts[idx]
            bw, bh = cut.box[2] - cut.box[0], cut.box[3] - cut.box[1]
            extra = f"  объект {bw}x{bh} на листе в ({cut.box[0]}, {cut.box[1]}), фон удалён {cut.removed:.0%} ячейки"
            if cut.notes:
                extra += "; " + "; ".join(cut.notes)
        print(f"   {name:34s} {im.size[0]}x{im.size[1]} {im.mode}{extra}")
        if to_assets:
            prov[name] = {
                "source": C.rel(src),
                "source_sha256": C.file_sha256(src),
                "dry_run": kind == "dry-run",
                "render_prompt_sha": (entry or {}).get("prompt_sha"),
                "sha256": C.file_sha256(dest),
                "ts": C.now_iso(),
            }
            if copy_of:
                prov[name]["copy_of"] = copy_of
    if to_assets:
        C.write_provenance(prov)
    previews = save_previews(res, img, C.PREVIEW_DIR)
    print("   превью: " + ", ".join(C.rel(p) for p in previews))
    if res.warnings:
        print(f"   Предупреждения ({len(res.warnings)}):")
        for w in res.warnings:
            print("    - " + w)
    print(f"   Итого: {len(res.outputs)} файл(ов), предупреждений {len(res.warnings)}")
    return len(res.warnings)


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] == "slice":
        argv = argv[1:]
    ap = argparse.ArgumentParser(prog="slice.py slice", description="Нарезка листа по манифесту в файлы игры")
    ap.add_argument("id", help="id изображения из манифеста или all")
    ap.add_argument("--out", type=Path, default=None, help="папка вместо assets/ (например tools/art/out/sliced)")
    ap.add_argument("--src", type=Path, default=None, help="лист вместо tools/art/out/<id>.png")
    ap.add_argument("--allow-dry-run", action="store_true", help="разрешить запись заглушки dry-run в assets/")
    args = ap.parse_args(argv)
    try:
        game = C.load_game_art()
        man = C.load_manifest(game=game)
        out_dir = (args.out if args.out is not None else C.ASSETS_DIR)
        if not out_dir.is_absolute():
            out_dir = (Path.cwd() / out_dir).resolve()
        ids = [i.id for i in man.images] if args.id == "all" else [args.id]
        if args.src is not None and len(ids) != 1:
            raise C.ArtError("--src работает только с одним id")
        total_w = 0
        for iid in ids:
            total_w += run_one(man, game, iid, out_dir, args.src, args.allow_dry_run)
        if len(ids) > 1:
            print(f"\nВсего изображений: {len(ids)}, предупреждений: {total_w}")
        return 0
    except C.ArtError as e:
        print(f"ошибка: {e.msg}", file=sys.stderr)
        return e.code


if __name__ == "__main__":
    sys.exit(main())
