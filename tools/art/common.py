"""Общие части инструментов арта: пути, манифест, состав арта игры, промпты, хэши, журнал, оценка стоимости.

Используется generate.py (рендер), slice.py (нарезка) и тестами. Зависимости: pyyaml, numpy, pillow.
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import json
import math
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

# ---------------------------------------------------------------------------
# Пути
# ---------------------------------------------------------------------------

ART_TOOLS = Path(__file__).resolve().parent  # plintus/tools/art
PROJECT_ROOT = ART_TOOLS.parent.parent  # plintus
ASSETS_DIR = PROJECT_ROOT / "assets"
MANIFEST_PATH = ART_TOOLS / "manifest.yaml"
OUT_DIR = ART_TOOLS / "out"
LOG_PATH = OUT_DIR / "log.jsonl"
ARCHIVE_DIR = OUT_DIR / "archive"
PREVIEW_DIR = OUT_DIR / "preview"
PROVENANCE_PATH = OUT_DIR / "provenance.json"
ENV_FILE = PROJECT_ROOT / ".env"
SRC_DATA = PROJECT_ROOT / "src" / "data"


class ArtError(Exception):
    """Ошибка с кодом выхода для CLI."""

    def __init__(self, msg: str, code: int = 2):
        super().__init__(msg)
        self.msg = msg
        self.code = code


def now_iso() -> str:
    return _dt.datetime.now().isoformat(timespec="seconds")


def rel(path: Path) -> str:
    """Путь относительно корня проекта (для сообщений и журнала)."""
    try:
        return Path(path).resolve().relative_to(PROJECT_ROOT).as_posix()
    except ValueError:
        return str(path)


# ---------------------------------------------------------------------------
# Размеры (правила validate_image_size из комикс-конвейера)
# ---------------------------------------------------------------------------

SIZE_RE = re.compile(r"^\d{2,4}x\d{2,4}$")
# Документация OpenAI: «Resolutions above 2560x1440 are experimental». Для единственной попытки не рискуем.
MAX_STABLE_PIXELS = 2560 * 1440


def parse_size(size: str) -> tuple[int, int]:
    w, h = size.lower().split("x")
    return int(w), int(h)


def validate_image_size(size: str) -> str:
    """Явный размер GPT Image 2: стороны кратны 16, не больше 3840, соотношение до 3:1, площадь 655360–8294400."""
    if not SIZE_RE.fullmatch(size):
        raise ValueError(f"размер {size!r} должен быть вида 1920x1088")
    w, h = parse_size(size)
    if min(w, h) <= 0 or w % 16 or h % 16 or max(w, h) > 3840:
        raise ValueError(f"размер {size}: стороны должны быть положительными, кратными 16 и не больше 3840")
    if max(w, h) > 3 * min(w, h) or not 655360 <= w * h <= 8294400:
        raise ValueError(f"размер {size}: соотношение сторон не больше 3:1, площадь от 655360 до 8294400 пикселей")
    return size


# ---------------------------------------------------------------------------
# Состав арта игры (источник истины — src/data/*.ts, читаем как текст)
# ---------------------------------------------------------------------------


def _ts_string_array(text: str, name: str) -> list[str]:
    m = re.search(rf"export const {name}\s*=\s*\[(.*?)\]\s*as const", text, re.S)
    if not m:
        raise ArtError(f"в src/data не найден массив {name}")
    return re.findall(r"'([a-z0-9_]+)'", m.group(1))


@dataclass(frozen=True)
class GameArt:
    backgrounds: list[str]
    philosophers: list[str]
    emotions: list[str]
    evidence: list[str]
    endings: list[str]
    illustrations: list[str]
    sizes: dict[str, tuple[int, int]]  # background | portrait | item | ending | illustration -> (w, h)

    def expected_paths(self) -> dict[str, str]:
        """Путь внутри assets/ -> вид арта. Повторяет ART_MANIFEST из src/data/art.ts."""
        out: dict[str, str] = {}
        for b in self.backgrounds:
            out[f"bg/{b}.png"] = "background"
        for p in self.philosophers:
            for e in self.emotions:
                out[f"chars/{p}_{e}.png"] = "portrait"
        for ev in self.evidence:
            out[f"items/{ev}.png"] = "item"
        for en in self.endings:
            out[f"endings/{en}.png"] = "ending"
        for il in self.illustrations:
            out[f"illustrations/{il}.png"] = "illustration"
        return out


def load_game_art(src_data: Path = SRC_DATA) -> GameArt:
    def read(name: str) -> str:
        p = src_data / name
        if not p.exists():
            raise ArtError(f"нет файла {rel(p)}: состав арта берётся из src/data")
        return p.read_text(encoding="utf-8")

    art = read("art.ts")
    chars = read("characters.ts")
    sizes: dict[str, tuple[int, int]] = {}
    block = re.search(r"PLACEHOLDER_SIZES[^=]*=\s*\{(.*?)\n\};", art, re.S)
    if not block:
        raise ArtError("в src/data/art.ts не найден PLACEHOLDER_SIZES")
    for kind, w, h in re.findall(r"(\w+):\s*\{\s*width:\s*(\d+),\s*height:\s*(\d+)\s*\}", block.group(1)):
        sizes[kind] = (int(w), int(h))
    for kind in ("background", "portrait", "item", "ending", "illustration"):
        if kind not in sizes:
            raise ArtError(f"в PLACEHOLDER_SIZES нет размера {kind!r}")
    return GameArt(
        backgrounds=_ts_string_array(art, "BACKGROUND_IDS"),
        philosophers=_ts_string_array(chars, "PHILOSOPHER_IDS"),
        emotions=_ts_string_array(chars, "EMOTION_IDS"),
        evidence=_ts_string_array(read("evidence.ts"), "EVIDENCE_IDS"),
        endings=_ts_string_array(read("endings.ts"), "ENDING_IDS"),
        illustrations=_ts_string_array(art, "ILLUSTRATION_IDS"),
        sizes=sizes,
    )


# ---------------------------------------------------------------------------
# Манифест
# ---------------------------------------------------------------------------

# background и illustration — цельные кадры (файл = результат); остальные — листы, которые режутся на спрайты.
KINDS = {"background", "illustration", "portraits", "items", "endings"}
WHOLE_KINDS = {"background": "background", "illustration": "illustration"}
SPRITE_KIND = {"portraits": "portrait", "items": "item", "endings": "ending"}


@dataclass
class ImageSpec:
    id: str
    file: str  # имя по арт-библии: bg/kitchen.png, sheets/chars_1.png
    kind: str  # background | illustration | portraits | items | endings
    size: str
    mode: str  # generate | edit
    content: str
    frame: str
    rows: int = 1
    cols: int = 1
    sprites: list[str] = field(default_factory=list)
    bounds: dict | None = None  # ручные границы ячеек: {rows: [...], cols: [...] | [[...], ...]}
    slice_opts: dict = field(default_factory=dict)
    copies: dict[str, str] = field(default_factory=dict)  # файл в assets/ -> спрайт листа, копией которого он пишется
    pending_game: bool = False  # выдаёт файлы, которых ещё нет в составе арта игры (src/data): сверка их не требует
    experimental_size: bool = False  # размер больше 2560x1440 (экспериментальная зона API) выбран осознанно

    @property
    def is_sheet(self) -> bool:
        return self.kind not in WHOLE_KINDS

    @property
    def wh(self) -> tuple[int, int]:
        return parse_size(self.size)

    def outputs(self) -> list[str]:
        """Файлы в assets/, которые даёт нарезка этого изображения (спрайты, затем их копии)."""
        return list(self.sprites) + list(self.copies) if self.is_sheet else [self.file]


@dataclass
class Manifest:
    style_tail: str
    style_ref: str  # путь от корня проекта
    edit_preamble: str
    sheet_background: str
    images: list[ImageSpec]
    path: Path = MANIFEST_PATH

    def get(self, image_id: str) -> ImageSpec:
        for im in self.images:
            if im.id == image_id:
                return im
        raise ArtError(f"в манифесте нет изображения {image_id!r}; есть: {', '.join(i.id for i in self.images)}")

    @property
    def style_ref_path(self) -> Path:
        return PROJECT_ROOT / self.style_ref


HEX_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
ID_RE = re.compile(r"^[a-z][a-z0-9_]{0,31}$")


def _req(d: dict, key: str, where: str):
    if key not in d or d[key] in (None, ""):
        raise ArtError(f"манифест: у {where} нет поля {key!r}")
    return d[key]


def load_manifest(path: Path = MANIFEST_PATH, game: GameArt | None = None, check_game: bool = True) -> Manifest:
    if not path.exists():
        raise ArtError(f"нет манифеста {rel(path)}")
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ArtError("манифест должен быть словарём")
    style_tail = str(_req(data, "style_tail", "манифеста")).strip()
    style_ref = str(_req(data, "style_ref", "манифеста")).strip()
    edit_preamble = str(_req(data, "edit_preamble", "манифеста")).strip()
    sheet_bg = str(_req(data, "sheet_background", "манифеста")).strip()
    if not HEX_RE.fullmatch(sheet_bg):
        raise ArtError(f"sheet_background {sheet_bg!r} должен быть вида #3DBBE0")
    images: list[ImageSpec] = []
    seen: set[str] = set()
    for i, raw in enumerate(_req(data, "images", "манифеста")):
        where = f"images[{i}]"
        iid = str(_req(raw, "id", where))
        where = f"изображения {iid!r}"
        if not ID_RE.fullmatch(iid) or iid in seen:
            raise ArtError(f"манифест: id {iid!r} пустой, некорректный или повторяется")
        seen.add(iid)
        kind = str(_req(raw, "kind", where))
        if kind not in KINDS:
            raise ArtError(f"манифест: kind {kind!r} у {where}; допустимо {sorted(KINDS)}")
        mode = str(_req(raw, "mode", where))
        if mode not in ("generate", "edit"):
            raise ArtError(f"манифест: mode {mode!r} у {where}; допустимо generate | edit")
        size = str(_req(raw, "size", where))
        try:
            validate_image_size(size)
        except ValueError as e:
            raise ArtError(f"манифест, {where}: {e}") from e
        flags = {}
        for key in ("pending_game", "experimental_size"):
            v = raw.get(key, False)
            if not isinstance(v, bool):
                raise ArtError(f"манифест, {where}: {key} — true или false")
            flags[key] = v
        spec = ImageSpec(
            id=iid,
            file=str(_req(raw, "file", where)),
            kind=kind,
            size=size,
            mode=mode,
            content=str(_req(raw, "content", where)).strip(),
            frame=str(_req(raw, "frame", where)).strip(),
            bounds=raw.get("bounds"),
            slice_opts=dict(raw.get("slice") or {}),
            **flags,
        )
        w, h = spec.wh
        if w * h > MAX_STABLE_PIXELS and not spec.experimental_size:
            raise ArtError(f"манифест, {where}: размер {size} больше 2560x1440 — экспериментальная зона API; "
                           "если это осознанный выбор, добавьте experimental_size: true")
        if spec.is_sheet:
            grid = _req(raw, "grid", where)
            spec.rows, spec.cols = int(_req(grid, "rows", where)), int(_req(grid, "cols", where))
            spec.sprites = [str(s) for s in _req(raw, "sprites", where)]
            if spec.rows * spec.cols != len(spec.sprites):
                raise ArtError(f"манифест, {where}: сетка {spec.rows}x{spec.cols} = {spec.rows * spec.cols} ячеек, а спрайтов {len(spec.sprites)}")
            if spec.kind == "endings" and spec.rows != 1:
                raise ArtError(f"манифест, {where}: триптих концовок — одна строка панелей")
            spec.copies = _parse_copies(raw.get("copies"), spec.sprites, where)
        elif raw.get("copies"):
            raise ArtError(f"манифест, {where}: copies бывают только у листов спрайтов")
        if spec.bounds is not None:
            validate_bounds(spec.bounds, spec.rows, spec.cols, where)
        images.append(spec)
    if not images:
        raise ArtError("манифест: пустой список images")
    if images[0].mode != "generate":
        raise ArtError("манифест: первое изображение (лист стиля) должно рендериться в режиме generate")
    man = Manifest(style_tail=style_tail, style_ref=style_ref, edit_preamble=edit_preamble, sheet_background=sheet_bg, images=images, path=path)
    if check_game:
        check_against_game(man, game or load_game_art())
    return man


def _parse_copies(raw, sprites: list[str], where: str) -> dict[str, str]:
    """copies: {файл в assets/: спрайт этого листа} — файл пишется копией уже нарезанного спрайта."""
    if raw is None:
        return {}
    if not isinstance(raw, dict) or not raw:
        raise ArtError(f"манифест, {where}: copies — словарь «файл: спрайт листа»")
    out: dict[str, str] = {}
    for dest, src in raw.items():
        dest, src = str(dest), str(src)
        if src not in sprites:
            raise ArtError(f"манифест, {where}: copies.{dest} ссылается на {src}, которого нет в sprites этого листа")
        if dest in sprites:
            raise ArtError(f"манифест, {where}: copies.{dest} совпадает со спрайтом листа")
        out[dest] = src
    return out


def validate_bounds(bounds: dict, rows: int, cols: int, where: str) -> None:
    if not isinstance(bounds, dict) or not set(bounds) <= {"rows", "cols"} or not bounds:
        raise ArtError(f"манифест, {where}: bounds — словарь с ключами rows и/или cols")
    if "rows" in bounds:
        _check_lines(bounds["rows"], rows + 1, f"{where}, bounds.rows")
    if "cols" in bounds:
        c = bounds["cols"]
        if c and isinstance(c[0], (list, tuple)):
            if len(c) != rows:
                raise ArtError(f"манифест, {where}: bounds.cols по строкам — нужен список из {rows} списков")
            for r, line in enumerate(c):
                _check_lines(line, cols + 1, f"{where}, bounds.cols[{r}]")
        else:
            _check_lines(c, cols + 1, f"{where}, bounds.cols")


def _check_lines(lines, n: int, where: str) -> None:
    if not isinstance(lines, (list, tuple)) or len(lines) != n:
        raise ArtError(f"манифест, {where}: нужно {n} линий (включая края листа)")
    vals = [float(v) for v in lines]
    if any(b <= a for a, b in zip(vals, vals[1:])):
        raise ArtError(f"манифест, {where}: линии должны строго возрастать")


def check_against_game(man: Manifest, game: GameArt) -> None:
    """Нарезка всего манифеста должна дать ровно те файлы, которые ждёт игра (src/data/art.ts).

    Исключение — изображение с pending_game: true. Его файлы, которых в игре ещё нет (персонажей добавляют
    в src/data отдельно), сверку не валят; остальные правила (дубли, вид арта) действуют и для него.
    Когда персонажи появятся в src/data, флаг перестаёт что-либо пропускать и его нужно убрать.
    """
    expected = game.expected_paths()
    produced: dict[str, str] = {}
    for im in man.images:
        for p in im.outputs():
            if p in produced:
                raise ArtError(f"манифест: файл {p} выдают два изображения ({produced[p]} и {im.id})")
            produced[p] = im.id
            want = expected.get(p)
            if want is None:
                if im.pending_game:
                    continue
                raise ArtError(f"манифест: {im.id} выдаёт {p}, которого нет в составе арта игры (src/data/art.ts)")
            got = WHOLE_KINDS.get(im.kind) or SPRITE_KIND[im.kind]
            if want != got:
                raise ArtError(f"манифест: {p} в игре — {want}, а {im.id} выдаёт его как {got}")
    missing = sorted(set(expected) - set(produced))
    if missing:
        raise ArtError("манифест не покрывает файлы игры: " + ", ".join(missing))


# ---------------------------------------------------------------------------
# Промпт и хэши
# ---------------------------------------------------------------------------


def compose_prompt(man: Manifest, spec: ImageSpec) -> str:
    """Полный промпт: [вступление для edit] + содержание + требования к кадру + стилевой хвост."""
    parts = []
    if spec.mode == "edit":
        parts.append(man.edit_preamble)
    parts += [spec.content, spec.frame, man.style_tail]
    return "\n\n".join(p.strip() for p in parts if p.strip())


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def prompt_sha(prompt: str, *, model: str, mode: str, size: str, quality: str, ref_sha: str | None) -> str:
    h = hashlib.sha256()
    h.update(prompt.encode("utf-8"))
    h.update(f"|{model}|{mode}|{size}|{quality}|{ref_sha or '-'}".encode("utf-8"))
    return h.hexdigest()[:16]


# ---------------------------------------------------------------------------
# Журнал
# ---------------------------------------------------------------------------


def append_log(record: dict, path: Path = LOG_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


def read_log(path: Path = LOG_PATH) -> list[dict]:
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return out


def is_paid(entry: dict) -> bool:
    """Запрос, который считается платным: живой вызов API, кроме явно не тарифицируемых отказов (4xx)."""
    return not entry.get("dry_run", True) and entry.get("billed", "yes") in ("yes", "unknown")


def paid_count(entries: list[dict]) -> int:
    return sum(1 for e in entries if is_paid(e))


def spent_usd(entries: list[dict]) -> float:
    return round(sum(float(e.get("cost_usd") or 0) for e in entries if is_paid(e)), 4)


def entry_for_file(entries: list[dict], sha: str) -> dict | None:
    """Последняя запись журнала, создавшая файл с таким sha256."""
    for e in reversed(entries):
        if e.get("file_sha256") == sha:
            return e
    return None


def read_provenance(path: Path = PROVENANCE_PATH) -> dict:
    """Происхождение файлов, записанных нарезкой в assets/: путь в assets -> источник, его sha256, dry_run."""
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


def write_provenance(data: dict, path: Path = PROVENANCE_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


# ---------------------------------------------------------------------------
# Стоимость
# ---------------------------------------------------------------------------

# Расценки gpt-image-2 за 1M токенов: страница цен OpenAI (developers.openai.com/api/docs/pricing),
# совпадают с константами комикс-конвейера (Prices.per_1m).
PRICE_PER_1M = {"text_in": 5.0, "image_in": 8.0, "out": 30.0}

# Выходные токены gpt-image-2 по размеру и качеству: формула калькулятора из руководства OpenAI
# (опубликована на community.openai.com, тема «Gpt-image-2 output pricing calculator»). Сверена с официальными
# ценами OpenAI: 1024x1024 high/medium/low = 0.211/0.053/0.006 $, 1024x1536 high/medium/low = 0.165/0.041/0.005 $ —
# все шесть значений сходятся до цента. Для нестандартных размеров официальных чисел нет: это оценка.
_QUALITY_AXIS = {"low": 16, "medium": 48, "high": 96}
_AREA_OFFSET = 2_000_000
_AREA_DENOM = 4_000_000

# Входные токены одного изображения-референса (gpt-image-2 всегда читает вход в высокой точности).
# Официальной таблицы нет; сторонние замеры — около 3050 токенов на 1024x1024. Берём с запасом.
REF_IMAGE_TOKENS_EST = 4500


def output_tokens(width: int, height: int, quality: str) -> int:
    f = _QUALITY_AXIS[quality]
    long_edge, short_edge = max(width, height), min(width, height)
    short_axis = (2 * f * short_edge + long_edge) // (2 * long_edge)
    return (f * short_axis * (_AREA_OFFSET + width * height) + _AREA_DENOM - 1) // _AREA_DENOM


def text_tokens_est(prompt: str) -> int:
    return math.ceil(len(prompt) / 4)


@dataclass
class CostEstimate:
    out_tokens: int
    text_tokens: int
    ref_tokens: int
    usd: float

    def describe(self) -> str:
        return (
            f"≈ {self.usd:.3f} $ (выход {self.out_tokens} ток. × {PRICE_PER_1M['out']:g} $/1M"
            f" + текст ≈{self.text_tokens} ток. × {PRICE_PER_1M['text_in']:g}"
            + (f" + референс ≈{self.ref_tokens} ток. × {PRICE_PER_1M['image_in']:g}" if self.ref_tokens else "")
            + ")"
        )


def estimate_cost(size: str, quality: str, n_refs: int, prompt: str, ref_tokens: int | None = None) -> CostEstimate:
    w, h = parse_size(size)
    out = output_tokens(w, h, quality)
    txt = text_tokens_est(prompt)
    refs = n_refs * (ref_tokens if ref_tokens is not None else REF_IMAGE_TOKENS_EST)
    usd = (out * PRICE_PER_1M["out"] + txt * PRICE_PER_1M["text_in"] + refs * PRICE_PER_1M["image_in"]) / 1_000_000
    return CostEstimate(out, txt, refs, round(usd, 4))


def cost_from_usage(usage: dict | None) -> float | None:
    """Фактическая стоимость по usage ответа API."""
    if not usage:
        return None
    details = usage.get("input_tokens_details") or {}
    img_in = details.get("image_tokens", 0) or 0
    txt_in = details.get("text_tokens", 0) or 0
    if not details and usage.get("input_tokens"):
        txt_in = usage["input_tokens"]
    out = usage.get("output_tokens", 0) or 0
    return round((img_in * PRICE_PER_1M["image_in"] + txt_in * PRICE_PER_1M["text_in"] + out * PRICE_PER_1M["out"]) / 1_000_000, 5)


def observed_ref_tokens(entries: list[dict]) -> int | None:
    """Если уже был платный edit, берём фактические входные токены картинки из его usage."""
    for e in reversed(entries):
        if is_paid(e) and e.get("mode") == "edit" and e.get("usage"):
            d = (e["usage"] or {}).get("input_tokens_details") or {}
            n = d.get("image_tokens")
            if n:
                return int(n)
    return None


def load_env_key(env_file: Path = ENV_FILE) -> tuple[str | None, str]:
    """Ключ OPENAI_API_KEY: окружение, затем plintus/.env. Возвращает (ключ, источник). Значение не печатать."""
    key = os.environ.get("OPENAI_API_KEY")
    if key and key.strip():
        return key.strip(), "переменная окружения"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip().removeprefix("export ").strip() == "OPENAI_API_KEY":
                v = v.strip().strip('"').strip("'")
                if v:
                    return v, rel(env_file)
    return None, ""
