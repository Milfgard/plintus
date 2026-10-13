"""Синтетические изображения: заглушки dry-run и тестовые листы для проверки нарезки без API.

Листы рисуются с удвоенным разрешением и уменьшаются (сглаженные края смешиваются с фоном, как у модели),
фон — не идеальный: градиент, шум, мазки, тени. Для каждой ячейки возвращается «правда»: маска объекта
в координатах листа и его опознавательный цвет, чтобы тесты сверяли результат нарезки с исходником.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SS = 2  # суперсэмплинг

INK = (52, 34, 22)
PAL = {
    "brown": (138, 90, 54),
    "brown_light": (168, 116, 73),
    "ginger": (196, 106, 42),
    "white": (246, 242, 232),
    "cream": (233, 223, 200),
    "ochre": (196, 160, 64),
    "terracotta": (176, 92, 62),
    "olive": (138, 138, 74),
    "dusty_blue": (122, 150, 170),
    "black": (44, 38, 34),
    "red": (196, 40, 32),
    "grey_samelum": (168, 168, 168),  # та же светлота, что у фона
    "ochre_samelum": (196, 160, 64),
    "salmon": (232, 176, 150),
}


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _font(px: int):
    try:
        return ImageFont.load_default(size=px)
    except TypeError:  # старый Pillow
        return ImageFont.load_default()


@dataclass
class CellTruth:
    name: str
    cell: tuple[int, int, int, int]  # номинальная ячейка x0, y0, x1, y1
    bbox: tuple[int, int, int, int]  # рамка объекта на листе
    mask: np.ndarray  # bool, размер листа: пиксели объекта (альфа > 0.5)
    key_color: tuple[int, int, int]  # опознавательный цвет объекта
    holes: list[tuple[int, int, int, int]]  # рамки сквозных просветов (должны стать прозрачными)
    white_core: np.ndarray | None = None  # bool: белая область, которую нельзя «выесть»


# ---------------------------------------------------------------------------
# Фон листа
# ---------------------------------------------------------------------------


def make_background(w: int, h: int, bg_hex: str, rng: np.random.Generator, *, gradient: float, noise: float, strokes: int, blotches: int) -> np.ndarray:
    """Голубой фон «почти ровный»: модель не попадает в цвет точно, есть градиент, шум и мазки."""
    base = np.array(hex_rgb(bg_hex), np.float32)
    # модель не попадает в цвет: сдвиг всего фона
    base = base + rng.normal(0, 4.0 if gradient else 0.0, 3).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    img = np.broadcast_to(base, (h, w, 3)).copy()
    if gradient:
        ang = rng.uniform(0, 2 * math.pi)
        t = (np.cos(ang) * xx / w + np.sin(ang) * yy / h)
        t = (t - t.min()) / max(1e-6, float(t.max() - t.min())) - 0.5
        img += t[..., None] * np.array([gradient * 0.6, gradient, gradient * 0.8], np.float32)
    for _ in range(blotches):
        cx, cy = rng.uniform(0, w), rng.uniform(0, h)
        r = rng.uniform(0.05, 0.18) * min(w, h)
        amp = rng.uniform(-7, 7)
        img += (amp * np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * r * r)))[..., None]
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    if strokes:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        for _ in range(strokes):
            x0, y0 = rng.uniform(0, w), rng.uniform(0, h)
            ang = rng.uniform(0, math.pi)
            ln = rng.uniform(0.05, 0.2) * w
            sh = rng.uniform(-14, 14)
            col = tuple(int(np.clip(c + sh, 0, 255)) for c in base) + (int(rng.uniform(90, 170)),)
            d.line([(x0, y0), (x0 + ln * math.cos(ang), y0 + ln * math.sin(ang))], fill=col, width=int(rng.uniform(6, 22)))
        pil = Image.alpha_composite(pil.convert("RGBA"), layer).convert("RGB")
    return np.asarray(pil).astype(np.float32)


def add_noise(arr: np.ndarray, sigma: float, rng: np.random.Generator) -> np.ndarray:
    if sigma <= 0:
        return arr
    return arr + rng.normal(0, sigma, arr.shape).astype(np.float32)


# ---------------------------------------------------------------------------
# Фигуры
# ---------------------------------------------------------------------------


def _ell(d: ImageDraw.ImageDraw, cx, cy, rx, ry, fill, outline=INK, width=6):
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=fill, outline=outline, width=width)


def draw_figure(d: ImageDraw.ImageDraw, box, *, chitin, costume, emotion: str, prop: str | None, rng: random.Random, outline_w: int = 6):
    """Таракан-заглушка в рамке box (x0, y0, x1, y1): ноги на нижней границе, усы у верхней."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    cx = (x0 + x1) / 2
    lean = {"calm": 0, "smug": -0.04, "shaken": 0.06, "defeated": 0.03}.get(emotion, 0) * w
    feet = y1
    head_r = 0.11 * h
    body_top = y0 + 0.30 * h
    # ноги
    for s in (-1, 1):
        d.line([(cx + s * 0.08 * w, y0 + 0.78 * h), (cx + s * 0.13 * w, feet - 0.02 * h)], fill=INK, width=outline_w + 6)
        d.line([(cx + s * 0.08 * w, y0 + 0.78 * h), (cx + s * 0.13 * w, feet - 0.02 * h)], fill=chitin, width=outline_w)
        _ell(d, cx + s * 0.16 * w, feet - 0.02 * h, 0.07 * w, 0.02 * h, chitin, width=outline_w // 2 + 2)
    # брюшко и грудь
    _ell(d, cx + lean * 0.5, y0 + 0.60 * h, 0.22 * w, 0.20 * h, chitin, width=outline_w)
    _ell(d, cx + lean * 0.7, body_top + 0.08 * h, 0.20 * w, 0.08 * h, costume, width=outline_w)
    d.polygon([(cx + lean - 0.2 * w, body_top + 0.1 * h), (cx + lean + 0.2 * w, body_top + 0.1 * h), (cx + lean * 0.4 + 0.18 * w, y0 + 0.74 * h), (cx + lean * 0.4 - 0.18 * w, y0 + 0.74 * h)], fill=costume, outline=INK, width=outline_w)
    # руки по эмоции
    arms = {
        "calm": [(-0.30, 0.55), (0.30, 0.55), (-0.32, 0.70), (0.32, 0.70)],
        "smug": [(-0.05, 0.42), (0.05, 0.44), (-0.34, 0.62), (0.34, 0.62)],
        "shaken": [(-0.40, 0.18), (0.40, 0.18), (-0.45, 0.55), (0.45, 0.55)],
        "defeated": [(-0.26, 0.66), (0.26, 0.66), (-0.28, 0.80), (0.30, 0.80)],
    }[emotion]
    for i, (ax, ay) in enumerate(arms):
        sx = cx + lean + (-0.16 if ax < 0 else 0.16) * w
        sy = body_top + (0.06 if i < 2 else 0.22) * h
        ex, ey = cx + lean + ax * w, y0 + ay * h
        d.line([(sx, sy), (ex, ey)], fill=INK, width=outline_w + 6)
        d.line([(sx, sy), (ex, ey)], fill=chitin, width=outline_w)
        _ell(d, ex, ey, 0.03 * w, 0.03 * w, chitin, width=outline_w // 2 + 2)
    # голова, глаза с бликом
    hx, hy = cx + lean * 1.2, y0 + 0.20 * h
    _ell(d, hx, hy, head_r * 1.05, head_r, chitin, width=outline_w)
    for s in (-1, 1):
        ex, ey = hx + s * 0.4 * head_r, hy - 0.1 * head_r
        _ell(d, ex, ey, 0.3 * head_r, 0.34 * head_r, PAL["white"], width=outline_w // 2 + 1)
        _ell(d, ex, ey + 0.05 * head_r, 0.13 * head_r, 0.13 * head_r, INK, outline=INK, width=1)
        _ell(d, ex - 0.06 * head_r, ey - 0.04 * head_r, 0.05 * head_r, 0.05 * head_r, (255, 255, 255), outline=None, width=0)
    # усы до верхней границы
    droop = emotion == "defeated"
    for s in (-1, 1):
        p0 = (hx + s * 0.3 * head_r, hy - 0.8 * head_r)
        if droop:  # поникшие усы свисают вбок
            p1, p2 = (hx + s * 0.25 * w, y0 + 0.02 * h), (hx + s * 0.42 * w, hy + 0.12 * h)
        else:  # усы поднимаются до верхней границы рамки
            p1, p2 = (hx + s * 0.12 * w, y0 + 0.02 * h), (hx + s * 0.40 * w, y0 + 0.01 * h)
        pts = []
        for k in range(13):
            t = k / 12
            pts.append(((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]))
        d.line(pts, fill=INK, width=outline_w, joint="curve")
    if prop == "suitcase" or emotion == "defeated":
        sx, sy = cx + lean + 0.30 * w, y0 + 0.80 * h
        d.rectangle([sx - 0.10 * w, sy, sx + 0.12 * w, sy + 0.12 * h], fill=PAL["ochre"], outline=INK, width=outline_w)
        d.arc([sx - 0.04 * w, sy - 0.04 * h, sx + 0.06 * w, sy + 0.02 * h], 180, 360, fill=INK, width=outline_w)
    if prop == "staff":  # окурок выше фигуры, в лапе (соединён рукой с туловищем)
        d.line([(cx + lean - 0.16 * w, body_top + 0.3 * h), (x0 + 0.06 * w, y0 + 0.5 * h)], fill=INK, width=outline_w + 6)
        d.line([(cx + lean - 0.16 * w, body_top + 0.3 * h), (x0 + 0.06 * w, y0 + 0.5 * h)], fill=chitin, width=outline_w)
        d.rectangle([x0 + 0.02 * w, y0, x0 + 0.09 * w, feet - 0.01 * h], fill=PAL["cream"], outline=INK, width=outline_w)
        d.rectangle([x0 + 0.02 * w, feet - 0.22 * h, x0 + 0.09 * w, feet - 0.01 * h], fill=PAL["ochre"], outline=INK, width=outline_w)


def draw_item(d: ImageDraw.ImageDraw, box, kind: str, color, rng: random.Random, outline_w: int = 6) -> list[tuple[float, float, float, float]]:
    """Предмет-заглушка. Возвращает рамки сквозных просветов (в координатах рисования)."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    holes: list[tuple[float, float, float, float]] = []
    if kind == "paper":
        d.polygon([(x0 + 0.1 * w, y0), (x1, y0 + 0.08 * h), (x1 - 0.08 * w, y1), (x0, y1 - 0.06 * h)], fill=color, outline=INK, width=outline_w)
        for k in range(4):
            yy = y0 + (0.25 + 0.15 * k) * h
            d.line([(x0 + 0.2 * w, yy), (x1 - 0.25 * w, yy + 0.02 * h)], fill=(120, 110, 100), width=max(2, outline_w // 2))
        _ell(d, x1 - 0.3 * w, y1 - 0.25 * h, 0.12 * w, 0.12 * w, (140, 90, 160), outline=(110, 70, 130), width=3)
    elif kind == "white_sheet":
        # белая простыня с бликами и светло-серыми складками: заливка от краёв не должна её выесть
        d.polygon([(x0 + 0.05 * w, y0 + 0.1 * h), (x1 - 0.1 * w, y0), (x1, y1 - 0.15 * h), (x0 + 0.2 * w, y1)], fill=PAL["white"], outline=INK, width=outline_w)
        for k in range(3):
            d.line([(x0 + (0.2 + 0.2 * k) * w, y0 + 0.15 * h), (x0 + (0.3 + 0.2 * k) * w, y1 - 0.1 * h)], fill=(214, 210, 204), width=outline_w)
        _ell(d, cx - 0.1 * w, cy - 0.1 * h, 0.08 * w, 0.05 * h, (255, 255, 255), outline=None, width=0)
    elif kind == "ring":
        # предмет со сквозным просветом (ручка, кольцо): просвет фона внутри должен стать прозрачным
        r = 0.48 * min(w, h)
        _ell(d, cx, cy, r, r, color, width=outline_w)
        ri = 0.5 * r
        # ImageDraw пишет значение без смешивания: прозрачная заливка вырезает сквозной просвет
        d.ellipse([cx - ri, cy - ri, cx + ri, cy + ri], fill=(0, 0, 0, 0), outline=INK, width=outline_w)
        holes.append((cx - ri * 0.7, cy - ri * 0.7, cx + ri * 0.7, cy + ri * 0.7))
    elif kind == "crumbs":
        for _ in range(9):
            px, py = rng.uniform(x0 + 0.15 * w, x1 - 0.15 * w), rng.uniform(y0 + 0.3 * h, y1 - 0.1 * h)
            rr = rng.uniform(0.05, 0.11) * w
            _ell(d, px, py, rr, rr * 0.8, color, width=outline_w // 2 + 1)
    elif kind == "clock":
        r = 0.4 * min(w, h)
        for s in (-1, 1):
            _ell(d, cx + s * 0.55 * r, cy - 0.95 * r, 0.32 * r, 0.25 * r, color, width=outline_w)
        _ell(d, cx, cy, r, r, color, width=outline_w)
        _ell(d, cx, cy, 0.78 * r, 0.78 * r, PAL["cream"], width=outline_w // 2 + 1)
        d.line([(cx, cy), (cx, cy - 0.6 * r)], fill=INK, width=outline_w)
        for s in (-1, 1):
            d.line([(cx + s * 0.5 * r, cy + 0.85 * r), (cx + s * 0.7 * r, cy + 1.15 * r)], fill=INK, width=outline_w + 2)
    elif kind == "book":
        d.polygon([(x0, y0 + 0.2 * h), (x1 - 0.1 * w, y0), (x1, y1 - 0.25 * h), (x0 + 0.1 * w, y1)], fill=color, outline=INK, width=outline_w)
        d.line([(x0 + 0.05 * w, y0 + 0.25 * h), (x0 + 0.13 * w, y1 - 0.05 * h)], fill=(210, 180, 90), width=outline_w)
    elif kind == "jar":
        d.rectangle([cx - 0.3 * w, y0 + 0.15 * h, cx + 0.3 * w, y1], fill=color, outline=INK, width=outline_w)
        d.rectangle([cx - 0.33 * w, y0, cx + 0.33 * w, y0 + 0.16 * h], fill=PAL["grey_samelum"], outline=INK, width=outline_w)
        d.rectangle([cx - 0.22 * w, y0 + 0.4 * h, cx + 0.22 * w, y0 + 0.7 * h], fill=PAL["white"], outline=INK, width=outline_w // 2)
    else:  # blob
        pts = []
        n = 9
        for k in range(n):
            a = 2 * math.pi * k / n
            rr = rng.uniform(0.75, 1.0)
            pts.append((cx + rr * 0.5 * w * math.cos(a), cy + rr * 0.5 * h * math.sin(a)))
        d.polygon(pts, fill=color, outline=INK, width=outline_w)
    return holes


# ---------------------------------------------------------------------------
# Листы
# ---------------------------------------------------------------------------

PORTRAIT_LOOKS = [
    ("brown", "white"),  # Сенека: белая простыня
    ("ginger", "black"),  # Рыжий: тужурка
    ("brown", "salmon"),  # Диоген: мыльница
    ("brown_light", "dusty_blue"),  # Беркли: пыльно-голубой халат
    ("brown", "black"),  # Сартракан
    ("brown_light", "cream"),  # Сократ
    ("ochre", "cream"),  # Эпикур: медовый хитин, светлая туника
    ("olive", "brown_light"),  # Витгенштейн: серо-зелёный хитин, твидовый пиджак
    ("black", "terracotta"),  # Ницше: тёмно-каштановый хитин, плед
]
# Персонаж -> номер внешности: заглушка рисует того, кто назван в имени спрайта, где бы он ни стоял на листе.
PORTRAIT_LOOK_IDS = ["seneca", "ryzhiy", "diogen", "berkeley", "sartrakan", "sokrat", "epikur", "wittgenstein", "nietzsche"]
STAFF_LOOK = PORTRAIT_LOOK_IDS.index("sartrakan")  # окурок-«посох» выше фигуры
ITEM_KINDS = ["paper", "blob", "paper", "crumbs", "jar", "white_sheet", "ring", "book", "clock", "paper", "blob", "blob"]
ITEM_COLORS = ["cream", "brown", "cream", "ochre", "terracotta", "white", "ochre_samelum", "olive", "ochre", "cream", "red", "salmon"]
EMOTIONS = ["calm", "smug", "shaken", "defeated"]


def portrait_cell(name: str, r: int, c: int, names: list[str], look_offset: int) -> tuple[int, str]:
    """Номер внешности и эмоция заглушки для спрайта chars/<персонаж>_<эмоция>.png.

    Известный персонаж получает свою внешность, неизвестный — по порядку появления на листе (+ look_offset);
    эмоция берётся из имени, без него — по столбцу. Так заглушка повторяет раскладку листа: персонаж
    может занимать строку (листы 1×4) или столбец (лист второстепенных 3×2).
    """
    stem = name.split("/")[-1].removesuffix(".png")
    who, _, emotion = stem.rpartition("_")
    if who in PORTRAIT_LOOK_IDS:
        look = PORTRAIT_LOOK_IDS.index(who)
    elif who:
        order = list(dict.fromkeys(n.split("/")[-1].removesuffix(".png").rpartition("_")[0] for n in names))
        look = order.index(who) + look_offset
    else:
        look = r + look_offset
    return look % len(PORTRAIT_LOOKS), emotion if emotion in EMOTIONS else EMOTIONS[c % 4]


def sheet_stub(w: int, h: int, rows: int, cols: int, names: list[str], kind: str, *, bg_hex: str = "#3DBBE0", seed: int = 1,
               harsh: bool = False, jitter: float = 0.04, shadows: bool = False, label: bool = True,
               look_offset: int = 0, col_lines: list[float] | None = None, row_lines: list[float] | None = None) -> tuple[Image.Image, list[CellTruth]]:
    """Лист-заглушка: сетка объектов на голубом фоне.

    kind: portraits | items. harsh — тяжёлые условия: сильный градиент, шум, мазки, разброс сетки и размеров.
    col_lines/row_lines — неравные ячейки (линии с краями листа), как у модели, нарушившей сетку.
    """
    rng = np.random.default_rng(seed)
    prng = random.Random(seed)
    bg = make_background(w, h, bg_hex, rng, gradient=14 if harsh else 5, noise=0, strokes=10 if harsh else 3, blotches=6 if harsh else 2)
    W, H = w * SS, h * SS
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    truths: list[CellTruth] = []
    xs_l = list(col_lines) if col_lines else [c * w / cols for c in range(cols + 1)]
    ys_l = list(row_lines) if row_lines else [r * h / rows for r in range(rows + 1)]
    shadow_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0)) if shadows else None
    for idx, name in enumerate(names):
        r, c = divmod(idx, cols)
        cell = (int(round(xs_l[c])), int(round(ys_l[r])), int(round(xs_l[c + 1])), int(round(ys_l[r + 1])))
        cw, ch = xs_l[c + 1] - xs_l[c], ys_l[r + 1] - ys_l[r]
        ox, oy = xs_l[c] - c * cw, ys_l[r] - r * ch  # сдвиг, чтобы (c + 0.5) * cw + ox попадало в центр ячейки
        # смещение центра ячейки (неточная сетка) и разный размер
        jx = prng.uniform(-jitter, jitter) * cw
        jy = prng.uniform(-jitter, jitter) * ch
        if kind == "portraits":
            look_idx, emotion = portrait_cell(name, r, c, names, look_offset)
            look = PORTRAIT_LOOKS[look_idx]
            fh = ch * (0.70 + prng.uniform(-0.015, 0.015))  # одинаковый рост у всех эмоций
            fw = fh * {"calm": 0.62, "smug": 0.66, "shaken": 0.80, "defeated": 0.70}[emotion]
            fw = min(fw, cw * 0.8)
            base_y = (r + 1) * ch + oy - 0.12 * ch + jy * 0.3
            box = ((c + 0.5) * cw + ox + jx - fw / 2, base_y - fh, (c + 0.5) * cw + ox + jx + fw / 2, base_y)
        else:
            sc = prng.uniform(0.45, 0.72) if harsh else prng.uniform(0.5, 0.66)
            fw, fh = cw * sc * prng.uniform(0.8, 1.0), ch * sc * prng.uniform(0.8, 1.0)
            ccx, ccy = (c + 0.5) * cw + ox + jx, (r + 0.5) * ch + oy + jy
            box = (ccx - fw / 2, ccy - fh / 2, ccx + fw / 2, ccy + fh / 2)
        obj = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(obj)
        sbox = tuple(v * SS for v in box)
        holes: list = []
        if kind == "portraits":
            chit, cost = PAL[look[0]], PAL[look[1]]
            prop = "staff" if look_idx == STAFF_LOOK else None
            draw_figure(d, sbox, chitin=chit, costume=cost, emotion=emotion, prop=prop, rng=prng, outline_w=3 * SS)
            key = cost
        else:
            ik = ITEM_KINDS[idx % len(ITEM_KINDS)]
            col = PAL[ITEM_COLORS[idx % len(ITEM_COLORS)]]
            holes = [tuple(v / SS for v in hb) for hb in draw_item(d, sbox, ik, col, prng, outline_w=3 * SS)]
            key = col
        if label:
            f = _font(int(14 * SS))
            tx, ty = (sbox[0] + sbox[2]) / 2, sbox[1] + 0.55 * (sbox[3] - sbox[1])
            d.text((tx, ty), name.split("/")[-1].removesuffix(".png"), fill=INK, font=f, anchor="mm")
        small = obj.resize((w, h), Image.Resampling.LANCZOS, reducing_gap=None)
        a = np.asarray(small)[..., 3]
        mask = a > 127
        ys, xs = np.nonzero(mask)
        bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if xs.size else cell
        white_core = None
        if kind == "items" and ITEM_KINDS[idx % len(ITEM_KINDS)] == "white_sheet":
            arr = np.asarray(small).astype(np.int16)
            white_core = mask & (arr[..., :3].min(axis=2) > 200)
        if kind == "portraits" and look[1] == "white":
            arr = np.asarray(small).astype(np.int16)
            white_core = mask & (arr[..., :3].min(axis=2) > 225)
        truths.append(CellTruth(name=name, cell=cell, bbox=bbox, mask=mask, key_color=key, holes=[tuple(int(round(v)) for v in hb) for hb in holes], white_core=white_core))
        layer = Image.alpha_composite(layer, obj)
        if shadow_layer is not None:
            sd = ImageDraw.Draw(shadow_layer)
            bx0, by0, bx1, by1 = bbox
            sd.ellipse([bx0 - 0.02 * cw, by1 - 0.03 * ch, bx1 + 0.12 * cw, by1 + 0.035 * ch], fill=(10, 40, 60, 70))
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8)).convert("RGBA")
    if shadow_layer is not None:
        img = Image.alpha_composite(img, shadow_layer)
    small_layer = layer.resize((w, h), Image.Resampling.LANCZOS, reducing_gap=None)
    img = Image.alpha_composite(img, small_layer).convert("RGB")
    arr = add_noise(np.asarray(img).astype(np.float32), 3.0 if harsh else 1.2, rng)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)), truths


def triptych_stub(w: int, h: int, names: list[str], *, bg_hex: str = "#3DBBE0", seed: int = 1, harsh: bool = False, label: bool = True) -> tuple[Image.Image, list[tuple[int, int, int, int]]]:
    """Три вертикальные панели на голубом фоне с промежутками. Возвращает лист и рамки панелей."""
    rng = np.random.default_rng(seed)
    prng = random.Random(seed)
    bg = make_background(w, h, bg_hex, rng, gradient=10 if harsh else 4, noise=0, strokes=4 if harsh else 1, blotches=3)
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    n = len(names)
    m = int(round(0.03 * w))
    pw = (w - (n + 1) * m) / n
    rects = []
    warm = [(214, 186, 140), (190, 120, 80), (140, 110, 80)]
    for i, name in enumerate(names):
        jx = prng.uniform(-0.01, 0.01) * w if harsh else 0
        x0 = int(round(m + i * (pw + m) + jx))
        x1 = int(round(x0 + pw))
        y0, y1 = m + int(prng.uniform(-4, 4)), h - m + int(prng.uniform(-4, 4))
        top, bot = warm[i % 3], tuple(max(0, c - 70) for c in warm[i % 3])
        for y in range(y0, y1):
            t = (y - y0) / max(1, y1 - y0 - 1)
            d.line([(x0, y), (x1 - 1, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(top, bot)))
        for _ in range(6):
            cx, cy = prng.uniform(x0 + 0.15 * pw, x1 - 0.15 * pw), prng.uniform(y0 + 0.15 * (y1 - y0), y1 - 0.15 * (y1 - y0))
            rr = prng.uniform(0.05, 0.14) * pw
            _ell(d, cx, cy, rr, rr * prng.uniform(0.6, 1.4), tuple(prng.randint(60, 230) for _ in range(3)), width=3)
        if label:
            d.text(((x0 + x1) / 2, (y0 + y1) / 2), name.split("/")[-1].removesuffix(".png"), fill=INK, font=_font(28), anchor="mm")
        rects.append((x0, y0, x1, y1))
    arr = add_noise(np.asarray(img).astype(np.float32), 2.5 if harsh else 1.0, rng)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)), rects


def background_stub(w: int, h: int, label: str, *, seed: int = 1) -> Image.Image:
    """Фон-заглушка с разметкой композиции: нижняя треть (окно диалога), правая треть (портрет), полоса 16:9."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    wall = np.array([214, 190, 150], np.float32)
    floor = np.array([150, 112, 78], np.float32)
    t = (yy / h)[..., None]
    img = np.where(t < 0.63, wall - t * 40, floor - (t - 0.63) * 60)
    img = img + rng.normal(0, 3, img.shape).astype(np.float32)
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil, "RGBA")
    d.rectangle([0, int(h * 2 / 3), w, h], fill=(40, 30, 20, 70))
    d.rectangle([int(w * 2 / 3), 0, w, int(h * 2 / 3)], fill=(60, 90, 120, 40))
    band = (h - w * 9 / 16) / 2
    if band > 0:
        d.rectangle([0, 0, w, band], fill=(200, 0, 0, 90))
        d.rectangle([0, h - band, w, h], fill=(200, 0, 0, 90))
    for k in range(6):
        x0 = int(w * (0.06 + 0.1 * k))
        d.rectangle([x0, int(h * 0.3), x0 + int(w * 0.07), int(h * 0.62)], fill=(120, 80, 50, 255), outline=INK, width=4)
    d.text((w * 0.04, h * 0.05), f"DRY-RUN  {label}  {w}x{h}", fill=INK, font=_font(max(18, h // 30)))
    d.text((w * 0.04, h * 0.70), "нижняя треть: окно диалога", fill=(250, 240, 220), font=_font(max(14, h // 45)))
    d.text((w * 0.70, h * 0.05), "правая треть: портрет", fill=INK, font=_font(max(14, h // 45)))
    return pil
