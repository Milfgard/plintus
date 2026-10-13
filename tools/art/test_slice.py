"""Тесты нарезки без API: синтетические листы с неточной сеткой, неровным фоном, тенями и трудными цветами.

    PYTHONUTF8=1 python -m pytest tools/art

Результаты для проверки глазами кладутся в tools/art/out/test/ (превью *_grid.png и *_cut.png).
"""
from __future__ import annotations

from collections import deque

import numpy as np
import pytest
from PIL import Image

import common as C
import slice as sl
import synth

TEST_OUT = C.OUT_DIR / "test"


@pytest.fixture(scope="module")
def game() -> C.GameArt:
    return C.load_game_art()


@pytest.fixture(scope="module")
def man(game) -> C.Manifest:
    return C.load_manifest(game=game)


def _save(res: sl.SliceResult, img: Image.Image, stem: str) -> None:
    TEST_OUT.mkdir(parents=True, exist_ok=True)
    img.save(TEST_OUT / f"{stem}_sheet.png")
    sl.save_previews(res, img, TEST_OUT, stem=stem)


def _iou(a, b) -> float:
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union else 0.0


def _cell_view(mask: np.ndarray, cell) -> np.ndarray:
    x0, y0, x1, y1 = cell
    return mask[y0:y1, x0:x1]


def _check_cut_against_truth(cut: sl.Cut, truth: synth.CellTruth) -> None:
    """Объект целиком непрозрачен внутри, фон вокруг прозрачен, просветы прозрачны, белое не выедено."""
    alpha = cut.alpha_cell
    ys, xs = np.nonzero(alpha > 0.5)
    tight = (cut.cell[0] + xs.min(), cut.cell[1] + ys.min(), cut.cell[0] + xs.max() + 1, cut.cell[1] + ys.max() + 1)
    assert _iou(tight, truth.bbox) > 0.9, f"{cut.name}: рамка {tight} не совпадает с объектом {truth.bbox}"
    gt = _cell_view(truth.mask, cut.cell)
    inner = sl.erode(gt, 3)
    if inner.any():
        holes_in_object = (alpha[inner] < 0.98).mean()
        assert holes_in_object < 0.002, f"{cut.name}: дыры внутри объекта — {holes_in_object:.2%} внутренних пикселей прозрачны"
    outside = ~sl.dilate(gt, 3)
    leaked = (alpha[outside] > 0).mean()
    assert leaked < 0.001, f"{cut.name}: фон не удалён — {leaked:.2%} пикселей вокруг объекта непрозрачны"
    if truth.white_core is not None:
        white = sl.erode(_cell_view(truth.white_core, cut.cell), 1)
        if white.any():
            assert (alpha[white] >= 0.98).mean() > 0.999, f"{cut.name}: заливка выела белое (простыня, блики)"
    x0, y0 = cut.cell[:2]
    for hx0, hy0, hx1, hy1 in truth.holes:
        hole = alpha[hy0 - y0 + 3:hy1 - y0 - 3, hx0 - x0 + 3:hx1 - x0 - 3]
        assert hole.size and (hole == 0).mean() > 0.97, f"{cut.name}: сквозной просвет не стал прозрачным"


def _check_no_fringe(im: Image.Image, bg: sl.BgModel) -> None:
    """В полупрозрачных пикселях нет оттенка фона (голубой каймы)."""
    a = np.asarray(im.convert("RGBA")).astype(np.float32)
    al = a[..., 3]
    semi = (al > 0) & (al < 250)
    if not semi.any():
        return
    ref = sl.srgb_to_lab(bg.seed_rgb)
    hue = ref[1:3] / np.hypot(*ref[1:3])
    lean = sl.srgb_to_lab(a[semi][:, :3]) [:, 1:3] @ hue
    assert (lean > 8).mean() < 0.002, f"голубая кайма: {(lean > 8).sum()} полупрозрачных пикселей с оттенком фона"


def _check_transparent_corners(im: Image.Image) -> None:
    a = np.asarray(im.convert("RGBA"))[..., 3]
    k = 6
    for corner in (a[:k, :k], a[:k, -k:], a[-k:, :k], a[-k:, -k:]):
        assert corner.max() == 0, "угол спрайта не прозрачен"


# ---------------------------------------------------------------------------
# Связность и манифест
# ---------------------------------------------------------------------------


def _bfs_count(mask: np.ndarray) -> int:
    seen = np.zeros_like(mask)
    h, w = mask.shape
    n = 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not seen[y, x]:
                n += 1
                q = deque([(y, x)])
                seen[y, x] = True
                while q:
                    cy, cx = q.popleft()
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                                seen[ny, nx] = True
                                q.append((ny, nx))
    return n


@pytest.mark.parametrize("p", [0.35, 0.5, 0.62])
def test_label_matches_bfs(p):
    rng = np.random.default_rng(int(p * 100))
    mask = rng.random((60, 80)) < p
    labels, n = sl.label(mask)
    assert n == _bfs_count(mask)
    assert ((labels > 0) == mask).all()
    for i in range(1, n + 1):  # каждая метка — одна связная область
        assert _bfs_count(labels == i) == 1


def test_manifest_produces_exactly_game_files(man, game):
    expected = game.expected_paths()
    produced = [p for im in man.images for p in im.outputs()]
    assert len(produced) == len(set(produced)), "один файл игры выдают два изображения"
    # pending_game: персонажи ещё не добавлены в src/data — их файлы в сверку 1:1 не входят, но и только они
    pending = [p for im in man.images if im.pending_game for p in im.outputs() if p not in expected]
    assert sorted(p for p in produced if p not in pending) == sorted(expected)
    for im in man.images:
        C.validate_image_size(im.size)
        assert im.experimental_size or im.wh[0] * im.wh[1] <= C.MAX_STABLE_PIXELS, f"{im.id}: размер в экспериментальной зоне API"
        prompt = C.compose_prompt(man, im)
        assert man.style_tail in prompt and prompt.endswith(man.style_tail)
        if im.is_sheet:
            assert "#3DBBE0" in prompt


# ---------------------------------------------------------------------------
# Листы персонажей: по листу на персонажа, четыре эмоции в строку
# ---------------------------------------------------------------------------


def _portrait_sheet(man, philosopher: str) -> C.ImageSpec:
    """Лист, который выдаёт портреты этого персонажа (по именам спрайтов, а не по id листа)."""
    for im in man.images:
        if im.kind == "portraits" and any(p.startswith(f"chars/{philosopher}_") for p in im.outputs()):
            return im
    raise AssertionError(f"в манифесте нет листа с портретами {philosopher}")


def _alpha_rows(im: Image.Image) -> tuple[int, int]:
    """Верхняя и нижняя строки непрозрачной части спрайта."""
    ys = np.nonzero(np.asarray(im)[..., 3].max(axis=1) > 0)[0]
    return int(ys.min()), int(ys.max())


def _check_portrait_row(row: list[Image.Image], res: sl.SliceResult, where: str) -> tuple[int, int]:
    """Общий холст на все эмоции, ноги на одной линии в 7 % от низа, макушка самой высокой позы — в 3 % от верха."""
    sizes = {im.size for im in row}
    assert len(sizes) == 1, f"{where}: разные холсты {sizes} — смена эмоции изменит рост"
    cw_, ch_ = sizes.pop()
    tops, feet = zip(*(_alpha_rows(im) for im in row))
    assert max(feet) - min(feet) <= 3, f"{where}: ноги на разной высоте {feet}"
    assert abs((ch_ - 1 - max(feet)) - round(0.07 * ch_)) <= 3, f"{where}: линия ног {max(feet)} на холсте {ch_}"
    assert abs(min(tops) - round(0.03 * ch_)) <= 3, f"{where}: макушка {min(tops)} на холсте {ch_}"
    for im in row:
        _check_transparent_corners(im)
        _check_no_fringe(im, res.bg)
    return cw_, ch_


@pytest.mark.parametrize(
    "philosopher,seed,harsh,jitter",
    [
        ("seneca", 11, True, 0.06),  # белая простыня; градиент, шум, мазки, тени
        ("diogen", 12, True, 0.06),  # широкая мыльница
        ("berkeley", 13, True, 0.04),  # пыльно-голубой халат, близкий к фону по тону
        ("sartrakan", 14, False, 0.03),  # окурок-«посох» выше фигуры
    ],
)
def test_portrait_sheet_keeps_native_resolution(man, game, philosopher, seed, harsh, jitter):
    """HD-лист: фигуры крупнее холста из art.ts — холст растёт пропорционально, фигуры не уменьшаются."""
    spec = _portrait_sheet(man, philosopher)
    w, h = spec.wh
    img, truths = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "portraits", seed=seed, harsh=harsh, jitter=jitter,
                                   shadows=True, label=False, look_offset=game.philosophers.index(philosopher))
    res = sl.slice_image(img, spec, game, man.sheet_background)
    _save(res, img, f"portraits_{philosopher}")
    assert [n for n, _ in res.outputs] == spec.sprites
    assert not [w_ for w_ in res.warnings if "касается" in w_ or "объект" in w_], res.warnings
    pw, ph = game.sizes["portrait"]
    for cut, truth in zip(res.cuts, truths):
        _check_cut_against_truth(cut, truth)
        # тень на полу не попала в спрайт: низ непрозрачной части — низ ног (рамка cut.box включает поле)
        bottom = cut.cell[1] + int(np.nonzero(cut.alpha_cell.max(axis=1) > 0.5)[0].max()) + 1
        assert bottom - truth.bbox[3] <= 2, f"{cut.name}: в спрайт попала тень (низ {bottom}, ноги {truth.bbox[3]})"
    for r in range(spec.rows):
        row = [im for _, im in res.outputs[r * spec.cols:(r + 1) * spec.cols]]
        cw_, ch_ = _check_portrait_row(row, res, f"{spec.id}, строка {r}")
        # Самая высокая фигура на листе выше 90 % холста из art.ts: холст вырос, а не фигура сжалась.
        cuts = res.cuts[r * spec.cols:(r + 1) * spec.cols]
        tallest_cut = max(int(np.ptp(np.nonzero(c.rgba[..., 3] > 2)[0])) + 1 for c in cuts)
        assert tallest_cut > 0.9 * ph, "лист-заглушка должен быть HD: фигуры крупнее холста из art.ts"
        tallest_sprite = max(bottom - top + 1 for top, bottom in map(_alpha_rows, row))
        # Масштаб ≈ 1: допуск — округление полей холста (доли процента), а не пересчёт фигуры.
        assert abs(tallest_sprite - tallest_cut) <= max(3, 0.005 * tallest_cut), f"фигура пересчитана: {tallest_cut} → {tallest_sprite} пикс."
        assert ch_ > ph and cw_ >= pw
        # Холст растёт пропорционально минимальному: ширина не меньше пересчитанной по высоте.
        assert cw_ >= pw * ch_ / ph - 2, f"холст {cw_}x{ch_} уже пропорции {pw}x{ph}"


def test_manifest_flags_are_validated(tmp_path, game):
    """Экспериментальный размер без флага, копия несуществующего спрайта и чужие файлы без pending_game — ошибки."""
    import dataclasses

    import yaml

    data = yaml.safe_load(C.MANIFEST_PATH.read_text(encoding="utf-8"))
    minor = next(im for im in data["images"] if im["id"] == "minor")
    who = {sl.portrait_owner(p) for p in minor["sprites"]}
    # состав игры без второстепенных — как до их добавления в src/data (тест не зависит от того, добавлены ли они)
    game_without = dataclasses.replace(game, philosophers=[p for p in game.philosophers if p not in who])

    def load(mutate) -> str:
        d = yaml.safe_load(yaml.safe_dump(data))
        mutate(next(im for im in d["images"] if im["id"] == "minor"))
        p = tmp_path / "manifest.yaml"
        p.write_text(yaml.safe_dump(d, allow_unicode=True), encoding="utf-8")
        with pytest.raises(C.ArtError) as e:
            C.load_manifest(p, game=game_without)
        return e.value.msg

    assert minor["experimental_size"] and "pending_game" not in minor
    assert "experimental_size" in load(lambda im: im.pop("experimental_size"))
    assert "нет в sprites" in load(lambda im: im["copies"].update({"chars/x_smug.png": "chars/x_calm.png"}))
    # без pending_game файлы персонажей, которых нет в составе игры, — ошибка; с флагом они пропускаются
    assert "нет в составе арта игры" in load(lambda im: None)
    d = yaml.safe_load(yaml.safe_dump(data))
    next(im for im in d["images"] if im["id"] == "minor")["pending_game"] = True
    p = tmp_path / "manifest_pending.yaml"
    p.write_text(yaml.safe_dump(d, allow_unicode=True), encoding="utf-8")
    C.load_manifest(p, game=game_without)


def test_minor_sheet_groups_portraits_by_character(man, game):
    """Лист второстепенных 3×2: столбец — персонаж, строки — эмоции. Холст общий на эмоции персонажа
    (а не на строку листа), копии smug и shaken совпадают с calm."""
    spec = man.get("minor")
    assert (spec.rows, spec.cols) == (2, 3)
    w, h = spec.wh
    img, truths = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "portraits", seed=71, harsh=True, jitter=0.04,
                                   shadows=True, label=False)
    res = sl.slice_image(img, spec, game, man.sheet_background)
    _save(res, img, "portraits_minor")
    assert not res.errors, res.errors
    assert [n for n, _ in res.outputs] == spec.outputs()
    assert not [w_ for w_ in res.warnings if "касается" in w_ or "объект" in w_], res.warnings
    for cut, truth in zip(res.cuts, truths):
        _check_cut_against_truth(cut, truth)
    out = dict(res.outputs)
    for who in ("epikur", "wittgenstein", "nietzsche"):
        group = [out[f"chars/{who}_{e}.png"] for e in ("calm", "defeated")]
        _check_portrait_row(group, res, who)
        for e in ("smug", "shaken"):
            assert np.array_equal(np.asarray(out[f"chars/{who}_{e}.png"]), np.asarray(group[0])), f"{who}_{e} — не копия calm"
    # заглушка повторяет раскладку: в столбце один персонаж (одна внешность), в строке — разные
    looks = [synth.portrait_cell(n, *divmod(i, spec.cols), spec.sprites, 0)[0] for i, n in enumerate(spec.sprites)]
    assert looks[:3] == looks[3:] and len(set(looks[:3])) == 3


def test_small_portraits_fill_minimum_canvas(man, game):
    """Мелкие фигуры (лист меньше расчётного) ложатся на холст из art.ts и растягиваются до 90 % его высоты."""
    spec = _portrait_sheet(man, "ryzhiy")
    w, h = spec.wh
    img, _ = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "portraits", seed=15, jitter=0.03,
                              label=False, look_offset=game.philosophers.index("ryzhiy"))
    small = img.resize((w // 2, h // 2), Image.LANCZOS)
    res = sl.slice_image(small, spec, game, man.sheet_background)
    _save(res, small, "portraits_small")
    assert any("размер листа" in w_ for w_ in res.warnings)
    pw, ph = game.sizes["portrait"]
    row = [im for _, im in res.outputs]
    cw_, ch_ = _check_portrait_row(row, res, "мелкий лист")
    assert ch_ == ph and cw_ >= pw
    tallest_sprite = max(bottom - top + 1 for top, bottom in map(_alpha_rows, row))
    assert abs(tallest_sprite - (ph - round(0.03 * ph) - round(0.07 * ph))) <= 3


def test_narrow_slit_without_pure_background_becomes_see_through():
    """Щель в 2 пикселя (между пальцами, листьями венка, ногой и чемоданом) целиком из смеси фона с краской:
    чистого фона в ней нет, заливка, тени и критерий дыр её не видят. Она не должна остаться голубой точкой —
    ни замкнутая, ни открытая наружу; пыльно-голубая деталь и тёплая краска рядом остаются непрозрачными."""
    bgc = np.array(synth.hex_rgb("#3DBBE0"), np.float32)
    ink = np.array(synth.INK, np.float32)
    img = np.broadcast_to(bgc, (400, 400, 3)).copy()
    img[80:330, 100:300] = synth.PAL["ochre"]
    img[100:300, 120:180] = synth.PAL["brown"]
    img[130:160, 230:270] = synth.PAL["dusty_blue"]
    mix = 0.65 * bgc + 0.35 * np.array(synth.PAL["brown"], np.float32)
    img[150:174, 196:202] = ink
    img[152:172, 198:200] = mix  # замкнутая щель 2x20
    img[306:330, 146:152] = ink
    img[306:330, 148:150] = mix  # щель, открытая вниз, как между пальцами ног
    img += np.random.default_rng(5).normal(0, 1.0, img.shape)
    rgb = np.clip(img, 0, 255).astype(np.float32)
    bg = sl.estimate_background(rgb, sl.srgb_to_lab(rgb))
    slits = [(slice(152, 172), slice(198, 200)), (slice(308, 326), slice(148, 150))]
    for s in slits:  # условие теста: прежние правила (заливка, строгий допуск, тени) щель не находят
        assert (bg.d[s] >= bg.flood_tol).all() and bg.shade[s].mean() < 0.1
    cut = sl.cut_cell(rgb, bg, (0, 0, 400, 400), "chars/test_calm.png", sl.SliceOptions())
    a = cut.alpha_cell
    for s in slits:
        assert a[s].mean() < 0.6, f"щель {s} осталась непрозрачной: альфа {a[s].mean():.2f}"
    assert (a[130:160, 230:270] >= 0.98).all(), "пыльно-голубую деталь приняли за щель"
    assert (a[102:298, 122:178] >= 0.98).all() and (a[82:328, 102:118] >= 0.98).all(), "выедена краска объекта"
    _check_no_fringe(Image.fromarray(cut.rgba, "RGBA"), bg)


# ---------------------------------------------------------------------------
# Улики 4x3
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("seed", [21, 22])
def test_items_sheet(man, game, seed):
    spec = man.get("evidence")
    w, h = spec.wh
    img, truths = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "items", seed=seed, harsh=True, jitter=0.05, shadows=(seed % 2 == 0), label=False)
    res = sl.slice_image(img, spec, game, man.sheet_background)
    _save(res, img, f"items_{seed}")
    assert [n for n, _ in res.outputs] == spec.sprites
    assert not [w_ for w_ in res.warnings if "касается" in w_], res.warnings
    for cut, truth in zip(res.cuts, truths):
        _check_cut_against_truth(cut, truth)
    for name, im in res.outputs:
        assert im.size == game.sizes["item"], name
        _check_transparent_corners(im)
        _check_no_fringe(im, res.bg)
    crumbs = res.cuts[spec.sprites.index("items/crumbs.png")]
    assert crumbs.objects > 1, "крошки — несколько кусков, все должны остаться"


# ---------------------------------------------------------------------------
# Неровная сетка и ручные границы
# ---------------------------------------------------------------------------


def test_uneven_grid_auto_and_manual_bounds(man, game):
    spec = _portrait_sheet(man, "diogen")
    w, h = spec.wh
    cols = [0, 520, 1330, 1960, 2560]  # модель нарушила сетку: столбцы разной ширины
    rows = [0, h]
    img, truths = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "portraits", seed=31, harsh=False, jitter=0.0,
                                   label=False, look_offset=game.philosophers.index("diogen"), col_lines=cols, row_lines=rows)
    auto = sl.slice_image(img, spec, game, man.sheet_background)
    _save(auto, img, "uneven_auto")
    manual_spec = C.ImageSpec(**{**spec.__dict__, "bounds": {"rows": [r / h for r in rows], "cols": cols}})
    manual = sl.slice_image(img, manual_spec, game, man.sheet_background)
    _save(manual, img, "uneven_manual")
    assert manual.grid.rows == rows and manual.grid.cols == [cols] * spec.rows
    for cut, truth in zip(manual.cuts, truths):
        _check_cut_against_truth(cut, truth)
    # автоматический поиск полос фона справляется с умеренным перекосом: каждый спрайт — свой объект
    for cut, truth in zip(auto.cuts, truths):
        assert _iou(cut.box, truth.bbox) > 0.85, (cut.name, cut.box, truth.bbox, auto.warnings)


def test_shifted_column_found_by_background_band(man, game):
    spec = man.get("evidence")
    w, h = spec.wh
    # первый столбец шире: объекты заходят за расчётную линию 512, но рядом есть полоса фона
    cols = [0, 700, 1180, 1600, 2048]
    img, truths = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "items", seed=41, jitter=0.0, label=False, col_lines=cols)
    res = sl.slice_image(img, spec, game, man.sheet_background)
    _save(res, img, "shifted")
    for cut, truth in zip(res.cuts, truths):
        _check_cut_against_truth(cut, truth)


def test_object_crossing_grid_line_is_reported_and_fixed_by_bounds(man, game):
    spec = man.get("evidence")
    w, h = spec.wh
    # первый столбец почти вдвое шире: у расчётной линии 512 полосы фона нет совсем
    cols = [0, 1000, 1350, 1700, 2048]
    img, truths = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "items", seed=42, jitter=0.0, label=False, col_lines=cols)
    auto = sl.slice_image(img, spec, game, man.sheet_background)
    _save(auto, img, "crossing_auto")
    assert any("пересекает" in w_ for w_ in auto.warnings), auto.warnings
    assert auto.errors or any("касается" in w_ or "чужой" in w_ for w_ in auto.warnings), "кривая нарезка должна быть видна в отчёте"
    fixed = sl.slice_image(img, C.ImageSpec(**{**spec.__dict__, "bounds": {"cols": cols}}), game, man.sheet_background)
    _save(fixed, img, "crossing_manual")
    for cut, truth in zip(fixed.cuts, truths):
        _check_cut_against_truth(cut, truth)


def test_stray_caption_is_dropped_and_reported(man, game):
    """Модель иногда подписывает спрайты, хотя промпт запрещает: подпись не должна попасть в спрайт."""
    from PIL import ImageDraw

    spec = man.get("evidence")
    w, h = spec.wh
    img, truths = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, "items", seed=61, jitter=0.0, label=False)
    d = ImageDraw.Draw(img)
    t = truths[1]
    d.text(((t.bbox[0] + t.bbox[2]) / 2, t.bbox[3] + 22), "slipper", fill=(40, 30, 20), font=synth._font(18), anchor="mm")
    res = sl.slice_image(img, spec, game, man.sheet_background)
    _save(res, img, "caption")
    _check_cut_against_truth(res.cuts[1], t)
    assert any("в стороне" in w_ for w_ in res.warnings if w_.startswith("items/slipper")), res.warnings
    crumbs = res.cuts[spec.sprites.index("items/crumbs.png")]
    _check_cut_against_truth(crumbs, truths[3])  # куски крошек (multi_part) не отбрасываются


# ---------------------------------------------------------------------------
# Триптих и фоны
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("seed,harsh", [(51, False), (52, True)])
def test_triptych(man, game, seed, harsh):
    spec = man.get("endings")
    w, h = spec.wh
    img, rects = synth.triptych_stub(w, h, spec.sprites, seed=seed, harsh=harsh)
    res = sl.slice_image(img, spec, game, man.sheet_background)
    _save(res, img, f"triptych_{seed}")
    assert [n for n, _ in res.outputs] == spec.sprites
    for (name, im), box, rect in zip(res.outputs, res.panels, rects):
        assert im.size == game.sizes["ending"] and im.mode == "RGB", name
        # панель найдена внутри нарисованной картинки и почти целиком
        assert box[0] >= rect[0] and box[1] >= rect[1] and box[2] <= rect[2] and box[3] <= rect[3], (name, box, rect)
        assert _iou(box, rect) > 0.9, (name, box, rect)
        # по краю результата нет голубого фона
        a = np.asarray(im).astype(np.float32)
        lab = sl.srgb_to_lab(np.concatenate([a[:3].reshape(-1, 3), a[-3:].reshape(-1, 3), a[:, :3].reshape(-1, 3), a[:, -3:].reshape(-1, 3)]))
        ref = sl.srgb_to_lab(res.bg.seed_rgb)
        assert (sl.delta_e(lab, ref) < 15).mean() < 0.01, f"{name}: на краю панели остался фон"


@pytest.mark.parametrize("size", ["1920x1088", "1536x1024", "2048x1152"])
def test_background_to_game_frame(man, game, size):
    spec = C.ImageSpec(**{**man.get("kitchen").__dict__, "size": size})
    w, h = spec.wh
    img = synth.background_stub(w, h, "kitchen")
    res = sl.slice_image(img, spec, game)
    (name, out), = res.outputs
    assert name == "bg/kitchen.png" and out.size == game.sizes["background"] and out.mode == "RGB"
    if size == "1920x1088":  # родной размер игры + 8 пикс.: только обрезка по 4 пикс., без масштабирования
        assert np.array_equal(np.asarray(out), np.asarray(img.convert("RGB"))[4:1084])
