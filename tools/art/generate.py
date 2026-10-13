"""Рендер арта «Критики чистого плинтуса» в OpenAI gpt-image-2 по манифесту tools/art/manifest.yaml.

    python tools/art/generate.py plan                      что будет отрендерено, размеры, оценка стоимости
    python tools/art/generate.py render <id>               показать промпт, оценку и проверки; ничего не вызывает
    python tools/art/generate.py render <id> --yes         один платный запрос
    python tools/art/generate.py render <id> --dry-run     заглушка той же раскладки вместо API (бесплатно)

Результат: tools/art/out/<id>.png, строка в tools/art/out/log.jsonl. Нарезка в файлы игры — slice.py.

Защиты (кредитов ≈ на 12 изображений, план — 9 запросов и 3 в резерве):
- без --yes запрос не отправляется;
- повторный рендер с тем же хэшем промпта и качеством, если результат на месте, — только с --force;
- платных запросов в журнале 25 и больше — только с --over-budget;
- edit-запрос требует настоящий лист стиля: assets/bg/kitchen.png, нарезанный из платного рендера kitchen
  (иначе --allow-unverified-ref), чтобы не отправить заглушку игры референсом;
- автоповтор только для ответов, которые точно не тарифицируются (429) и для 5xx; таймаут и обрыв связи
  не повторяются: запрос мог быть выполнен и оплачен.
Значение ключа нигде не печатается и не пишется в журнал.
"""
from __future__ import annotations

import argparse
import base64
import datetime as _dt
import io
import random
import re
import shutil
import sys
import time
from dataclasses import dataclass
from email.utils import parsedate_to_datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402

# ---------------------------------------------------------------------------
# Параметры модели (фиксируются до конца проекта)
# ---------------------------------------------------------------------------

MODEL = "gpt-image-2"
QUALITY = "high"  # финальное качество по арт-библии
QUALITIES = ("high", "low")
OUTPUT_FORMAT = "png"
# Прозрачный фон у API не запрашивается: поддержка параметра background у этой модели не проверена,
# а неудачная попытка стоит денег. Прозрачность даёт нарезка (slice.py).
PAID_LIMIT = 25  # по пересчёту пользователя (2026-10-03): после первых 10 запросов осталось ещё 15
RPM = 4.0  # не чаще 4 запросов в минуту
TIMEOUT_S = 600  # high-качество большого размера генерируется минутами
RATE_LIMIT_DELAYS = [15, 30, 60, 120, 240, 480]  # 429 не тарифицируется — можно ждать и повторять
SERVER_ERROR_DELAYS = [20, 60]  # 5xx: генерация не состоялась; два повтора
# Таймаут и обрыв соединения не повторяются: сервер мог выполнить и оплатить запрос.


class RenderError(C.ArtError):
    def __init__(self, msg: str, code: int = 3, billed: str = "unknown"):
        super().__init__(msg, code)
        self.billed = billed  # yes | no | unknown — тарифицирован ли запрос


class ModerationBlocked(RenderError):
    pass


@dataclass
class Paths:
    out_dir: Path = C.OUT_DIR
    log: Path = C.LOG_PATH
    archive: Path = C.ARCHIVE_DIR
    provenance: Path = C.PROVENANCE_PATH
    root: Path = C.PROJECT_ROOT


def safe_response_metadata(headers) -> dict:
    """Только лимиты и request-id; authorization/cookie и прочие заголовки не копируются."""
    if headers is None:
        return {}
    out: dict = {}
    request_id = headers.get("x-request-id")
    if isinstance(request_id, str) and re.fullmatch(r"req_[A-Za-z0-9_-]{1,120}", request_id):
        out["request_id"] = request_id
    limits = {}
    for metric in ("requests", "tokens", "images"):
        for kind in ("limit", "remaining", "reset"):
            name = f"x-ratelimit-{kind}-{metric}"
            value = headers.get(name)
            if isinstance(value, str) and len(value) <= 64 and re.fullmatch(r"(?:\d+(?:\.\d+)?(?:ms|s|m|h|d)?)+", value):
                limits[name] = value
    if limits:
        out["rate_limits"] = limits
    retry = headers.get("retry-after")
    if isinstance(retry, str):
        try:
            seconds = float(retry) if re.fullmatch(r"\d+(?:\.\d+)?", retry) else (parsedate_to_datetime(retry) - _dt.datetime.now(_dt.timezone.utc)).total_seconds()
            if 0 <= seconds <= 86400:
                out["retry_after_s"] = seconds
        except (ValueError, TypeError, OverflowError):
            pass
    return out


# ---------------------------------------------------------------------------
# Вызов API (единственное место, где используется SDK)
# ---------------------------------------------------------------------------


class ImageApi:
    def __init__(self, api_key: str, client=None, sleep=time.sleep):
        self._api_key = api_key
        self._client = client
        self._last_call = 0.0
        self._sleep = sleep
        self.response_metadata: dict = {}
        self.attempts = 0

    def client(self):
        if self._client is None:
            try:
                from openai import OpenAI
            except ImportError as e:
                raise RenderError('пакет openai не установлен: pip install openai', code=6, billed="no") from e
            self._client = OpenAI(api_key=self._api_key, timeout=TIMEOUT_S, max_retries=0)
        return self._client

    def _throttle(self) -> None:
        if RPM <= 0:
            return
        wait = 60.0 / RPM - (time.monotonic() - self._last_call)
        if wait > 0 and self._last_call:
            self._sleep(wait)

    def _with_retries(self, fn):
        from openai import APIConnectionError, APIStatusError, APITimeoutError, AuthenticationError, BadRequestError, RateLimitError

        n_rate = n_5xx = 0
        while True:
            try:
                self._throttle()
                self._last_call = time.monotonic()
                self.attempts += 1
                return fn()
            except RateLimitError as e:
                text = str(e).lower()
                if "insufficient_quota" in text or "quota" in text or "billing" in text:
                    raise RenderError(f"на счёте OpenAI закончились средства или квота: {e}", billed="no") from e
                if n_rate >= len(RATE_LIMIT_DELAYS):
                    raise RenderError(f"лимит запросов не снят после {n_rate} повторов: {e}", billed="no") from e
                retry_after = 0.0
                try:
                    retry_after = float(getattr(e, "response", None).headers.get("retry-after", 0))  # type: ignore[union-attr]
                except Exception:
                    retry_after = 0.0
                delay = max(retry_after, RATE_LIMIT_DELAYS[n_rate]) + random.uniform(0, 3)
                n_rate += 1
                print(f"  429: лимит запросов, жду {delay:.0f} с (повтор {n_rate})", flush=True)
                self._sleep(delay)
            except AuthenticationError as e:
                raise RenderError(f"ключ не принят (401): {e}", code=4, billed="no") from e
            except BadRequestError as e:
                text = str(e).lower()
                if any(w in text for w in ("moderation", "safety", "content_policy", "content policy", "rejected")):
                    raise ModerationBlocked(f"запрос отклонён модерацией: {e}", billed="no") from e
                raise RenderError(f"неверный запрос к API (размер, параметр, файл): {e}", code=4, billed="no") from e
            except APITimeoutError as e:  # подкласс APIConnectionError — ловим раньше
                raise RenderError(f"таймаут {TIMEOUT_S} с: сервер мог выполнить запрос — проверьте расход в кабинете OpenAI, повтор только вручную: {e}", billed="unknown") from e
            except APIConnectionError as e:
                raise RenderError(f"обрыв соединения: запрос мог дойти — проверьте расход в кабинете OpenAI, повтор только вручную: {e}", billed="unknown") from e
            except APIStatusError as e:
                status = getattr(e, "status_code", 500)
                if status >= 500 and n_5xx < len(SERVER_ERROR_DELAYS):
                    delay = SERVER_ERROR_DELAYS[n_5xx] + random.uniform(0, 3)
                    n_5xx += 1
                    print(f"  {status}: ошибка сервера, жду {delay:.0f} с (повтор {n_5xx})", flush=True)
                    self._sleep(delay)
                    continue
                raise RenderError(f"ошибка API {status}: {e}", billed="unknown" if status >= 500 else "no") from e

    def _image_request(self, method: str, kwargs: dict):
        client = self.client()
        self.response_metadata = {}
        raw_api = getattr(client.images, "with_raw_response", None)
        if raw_api is None:
            return getattr(client.images, method)(**kwargs)
        response = getattr(raw_api, method)(**kwargs)
        self.response_metadata = safe_response_metadata(response.headers)
        return response.parse()

    def _call_generate(self, prompt: str, size: str, quality: str) -> tuple[bytes, dict | None]:
        def call():
            kwargs = dict(model=MODEL, prompt=prompt, size=size, quality=quality, n=1, output_format=OUTPUT_FORMAT)
            return self._image_request("generate", kwargs)

        return _decode_response(self._with_retries(call))

    def _call_edit(self, prompt: str, ref_paths: list[Path], size: str, quality: str) -> tuple[bytes, dict | None]:
        """images.edit со списком референсов. input_fidelity не передаётся: у gpt-image-2 он фиксирован (high)."""

        def call():
            files = [open(p, "rb") for p in ref_paths]
            try:
                kwargs = dict(model=MODEL, image=files, prompt=prompt, size=size, quality=quality, n=1, output_format=OUTPUT_FORMAT)
                return self._image_request("edit", kwargs)
            finally:
                for f in files:
                    f.close()

        return _decode_response(self._with_retries(call))


def _decode_response(resp) -> tuple[bytes, dict | None]:
    data = (getattr(resp, "data", None) or [None])[0]
    if data is None:
        raise RenderError("ответ API без изображения (пустой data)", billed="unknown")
    b64 = getattr(data, "b64_json", None)
    if not b64:
        url = getattr(data, "url", None)
        if url:
            import urllib.request

            with urllib.request.urlopen(url, timeout=120) as r:  # noqa: S310
                return r.read(), _usage_dict(resp)
        raise RenderError("ответ API без изображения (нет b64_json и url)", billed="unknown")
    return base64.b64decode(b64), _usage_dict(resp)


def _usage_dict(resp) -> dict | None:
    usage = getattr(resp, "usage", None)
    if usage is None:
        return None
    if hasattr(usage, "model_dump"):
        return usage.model_dump()
    if isinstance(usage, dict):
        return usage
    return {k: getattr(usage, k) for k in ("input_tokens", "output_tokens", "total_tokens") if hasattr(usage, k)}


# ---------------------------------------------------------------------------
# Подготовка запроса и проверки
# ---------------------------------------------------------------------------


@dataclass
class Job:
    spec: C.ImageSpec
    quality: str
    prompt: str
    ref: Path | None
    ref_sha: str | None
    sha: str
    estimate: C.CostEstimate
    out: Path


def make_job(man: C.Manifest, spec: C.ImageSpec, quality: str, paths: Paths, entries: list[dict]) -> Job:
    prompt = C.compose_prompt(man, spec)
    ref = (paths.root / man.style_ref) if spec.mode == "edit" else None
    ref_sha = C.file_sha256(ref) if ref is not None and ref.exists() else None
    sha = C.prompt_sha(prompt, model=MODEL, mode=spec.mode, size=spec.size, quality=quality, ref_sha=ref_sha)
    est = C.estimate_cost(spec.size, quality, 1 if ref is not None else 0, prompt, C.observed_ref_tokens(entries))
    return Job(spec, quality, prompt, ref, ref_sha, sha, est, paths.out_dir / f"{spec.id}.png")


def style_source_id(man: C.Manifest) -> str | None:
    """id изображения, нарезка которого даёт лист стиля (style_ref)."""
    ref_rel = man.style_ref.removeprefix("assets/")
    for im in man.images:
        if im.kind == "background" and im.file == ref_rel:
            return im.id
    return None


def verify_style_ref(man: C.Manifest, job: Job, paths: Paths, entries: list[dict]) -> str | None:
    """None, если лист стиля — нарезка платного рендера; иначе текст проблемы."""
    if job.ref is None:
        return None
    if not job.ref.exists():
        return f"нет листа стиля {C.rel(job.ref)}: сначала render и slice изображения {style_source_id(man) or '(источник style_ref)'}"
    prov = C.read_provenance(paths.provenance).get(man.style_ref.removeprefix("assets/"))
    src_id = style_source_id(man)
    if not prov or prov.get("sha256") != job.ref_sha:
        return (f"{C.rel(job.ref)} не записан нарезкой (похоже на заглушку игры или ручную правку). "
                f"Нарежьте платный рендер: python tools/art/slice.py slice {src_id}; осознанно другой файл — --allow-unverified-ref")
    if prov.get("dry_run"):
        return f"{C.rel(job.ref)} нарезан из заглушки dry-run, а не из платного рендера {src_id}"
    paid_src = [e for e in entries if C.is_paid(e) and e.get("id") == src_id and e.get("file_sha256") == prov.get("source_sha256") and not e.get("error")]
    if not paid_src:
        return f"источник {C.rel(job.ref)} ({prov.get('source')}) не найден среди платных рендеров {src_id} в журнале"
    return None


def duplicate_of(job: Job, paths: Paths, entries: list[dict]) -> dict | None:
    """Платный рендер с тем же хэшем и качеством, чей файл всё ещё лежит в out/."""
    if not job.out.exists():
        return None
    cur = C.file_sha256(job.out)
    for e in reversed(entries):
        if C.is_paid(e) and not e.get("error") and e.get("prompt_sha") == job.sha and e.get("quality") == job.quality and e.get("file_sha256") == cur:
            return e
    return None


def current_file_kind(job: Job, entries: list[dict]) -> str:
    if not job.out.exists():
        return "нет"
    e = C.entry_for_file(entries, C.file_sha256(job.out))
    if e is None:
        return "файл вне журнала"
    if e.get("dry_run"):
        return "dry-run"
    return "платный" + (" (тот же промпт)" if e.get("prompt_sha") == job.sha and e.get("quality") == job.quality else " (промпт изменён)")


def archive(path: Path, paths: Paths) -> Path | None:
    if not path.exists():
        return None
    paths.archive.mkdir(parents=True, exist_ok=True)
    dest = paths.archive / f"{path.stem}-{_dt.datetime.now().strftime('%Y%m%d-%H%M%S')}{path.suffix}"
    shutil.move(str(path), dest)
    return dest


# ---------------------------------------------------------------------------
# Заглушка dry-run
# ---------------------------------------------------------------------------


def make_stub(spec: C.ImageSpec, man: C.Manifest, seed: int):
    import synth

    w, h = spec.wh
    if spec.kind in ("background", "illustration"):
        return synth.background_stub(w, h, spec.id, seed=seed)
    if spec.kind == "endings":
        img, _ = synth.triptych_stub(w, h, spec.sprites, bg_hex=man.sheet_background, seed=seed)
        return img
    # Портреты: внешность и эмоцию каждой ячейки заглушка берёт из имени спрайта (synth.portrait_cell).
    img, _ = synth.sheet_stub(w, h, spec.rows, spec.cols, spec.sprites, spec.kind, bg_hex=man.sheet_background, seed=seed,
                              jitter=0.04, shadows=True)
    return img


# ---------------------------------------------------------------------------
# Команды
# ---------------------------------------------------------------------------


def cmd_plan(man: C.Manifest, paths: Paths) -> int:
    entries = C.read_log(paths.log)
    rows = []
    total = todo = 0.0
    for i, spec in enumerate(man.images, start=1):
        job = make_job(man, spec, QUALITY, paths, entries)
        status = current_file_kind(job, entries)
        total += job.estimate.usd
        if not status.startswith("платный (тот же"):
            todo += job.estimate.usd
        rows.append((str(i), spec.id, spec.file, spec.mode + (" +ref" if job.ref else ""), spec.size, QUALITY,
                     str(job.estimate.out_tokens), f"{job.estimate.usd:.3f}", status))
    head = ("№", "id", "файл", "режим", "размер", "кач.", "вых.ток.", "оценка $", "out/<id>.png")
    widths = [max(len(r[k]) for r in rows + [head]) for k in range(len(head))]
    fmt = "  ".join(f"{{:{'>' if k in (0, 6, 7) else '<'}{w}}}" for k, w in enumerate(widths))
    print(f"Модель {MODEL}, качество {QUALITY}, формат {OUTPUT_FORMAT}; манифест {C.rel(man.path)}")
    print(fmt.format(*head))
    for r in rows:
        print(fmt.format(*r))
    paid = C.paid_count(entries)
    ref_tok = C.observed_ref_tokens(entries)
    print(f"\nСумма по плану: ≈ {total:.2f} $ (осталось отрендерить ≈ {todo:.2f} $)")
    print(f"Платных запросов в журнале: {paid} из {PAID_LIMIT} (план {len(man.images)}, резерв {PAID_LIMIT - len(man.images)}); потрачено ≈ {C.spent_usd(entries):.3f} $")
    print("Оценка: выходные токены — формула калькулятора OpenAI для gpt-image-2 (сверена с официальными ценами 1024x1024 и 1024x1536),"
          f" вход референса — {ref_tok or C.REF_IMAGE_TOKENS_EST} ток. ({'по факту из журнала' if ref_tok else 'оценка с запасом'}), расценки $/1M: "
          + ", ".join(f"{k} {v:g}" for k, v in C.PRICE_PER_1M.items()))
    return 0


def cmd_render(man: C.Manifest, args, paths: Paths, api_factory=None) -> int:
    spec = man.get(args.id)
    quality = args.quality or QUALITY
    entries = C.read_log(paths.log)
    job = make_job(man, spec, quality, paths, entries)
    paths.out_dir.mkdir(parents=True, exist_ok=True)

    if args.dry_run:
        kind = current_file_kind(job, entries)
        if kind.startswith("платный") and not args.force:
            raise C.ArtError(f"{C.rel(job.out)} — платный рендер; заглушка его не заменит (--force переместит его в архив)")
        if kind.startswith("платный"):
            print(f"платный рендер перемещён в {C.rel(archive(job.out, paths))}")
        seed = args.seed if args.seed is not None else random.randrange(1 << 30)
        t0 = time.monotonic()
        img = make_stub(spec, man, seed)
        img.save(job.out)
        rec = _record(job, dry_run=True, billed="no", cost=0.0, estimated=True, latency=time.monotonic() - t0)
        rec["seed"] = seed
        C.append_log(rec, paths.log)
        print(f"dry-run {spec.id}: заглушка {img.size[0]}x{img.size[1]} ({spec.kind}, seed {seed}) → {C.rel(job.out)}")
        print(f"  платный запрос стоил бы {job.estimate.describe()}")
        if spec.mode == "edit":
            problem = verify_style_ref(man, job, paths, entries)
            if problem:
                print(f"  внимание для платного режима: {problem}")
        print(f"  дальше: python tools/art/slice.py slice {spec.id} --out tools/art/out/sliced")
        return 0

    key, key_src = C.load_env_key(paths.root / ".env")
    paid = C.paid_count(entries)
    print(f"== {spec.id} → {C.rel(job.out)}  ({spec.file})")
    print(f"   модель {MODEL}, режим {spec.mode}, размер {spec.size}, качество {quality}, формат {OUTPUT_FORMAT}")
    if job.ref is not None:
        print(f"   лист стиля: {C.rel(job.ref)}" + (f" (sha256 {job.ref_sha[:12]}…)" if job.ref_sha else " — НЕТ ФАЙЛА"))
    print(f"   хэш промпта: {job.sha}; стоимость {job.estimate.describe()}")
    print(f"   платных запросов: {paid} из {PAID_LIMIT}; ключ OPENAI_API_KEY: {'найден (' + key_src + ')' if key else 'не найден'}")
    print("\n----- промпт -----\n" + job.prompt + "\n------------------")

    problems: list[str] = []
    if spec.experimental_size:
        print(f"   внимание: размер {spec.size} больше 2560x1440 — экспериментальная зона API (experimental_size в манифесте);"
              " отказ по размеру (4xx) не тарифицируется")
    if quality != QUALITY:
        print(f"   внимание: качество {quality} — не финальное; запрос всё равно засчитывается в лимит {PAID_LIMIT}")
    if key is None:
        problems.append("нет ключа OPENAI_API_KEY: задайте переменную окружения или строку OPENAI_API_KEY=... в plintus/.env")
    dup = duplicate_of(job, paths, entries)
    if dup and not args.force:
        problems.append(f"такой промпт в качестве {quality} уже отрендерен ({dup.get('ts')}, {C.rel(job.out)}) — повтор только с --force")
    if paid >= PAID_LIMIT and not args.over_budget:
        problems.append(f"в журнале уже {paid} платных запросов (лимит {PAID_LIMIT}) — дальше только с --over-budget")
    if job.ref is not None and not args.allow_unverified_ref:
        problem = verify_style_ref(man, job, paths, entries)
        if problem:
            problems.append(problem)
    if job.ref is not None and args.allow_unverified_ref and job.ref_sha is None:
        problems.append(f"нет файла листа стиля {C.rel(job.ref)}")

    if not args.yes:
        if problems:
            print("\nСейчас запрос был бы отклонён:")
            for p in problems:
                print("  - " + p)
        else:
            print("\nПроверки пройдены.")
        print(f"Запрос не отправлен. Отправить: python tools/art/generate.py render {spec.id}" + (f" --quality {quality}" if quality != QUALITY else "") + " --yes")
        return 0
    if problems:
        raise C.ArtError("запрос не отправлен:\n  - " + "\n  - ".join(problems), code=5)

    api = (api_factory or ImageApi)(key)
    t0 = time.monotonic()
    try:
        if job.ref is not None:
            png, usage = api._call_edit(job.prompt, [job.ref], spec.size, quality)
        else:
            png, usage = api._call_generate(job.prompt, spec.size, quality)
    except RenderError as e:
        rec = _record(job, dry_run=False, billed=e.billed, cost=job.estimate.usd if e.billed != "no" else 0.0, estimated=True,
                      latency=time.monotonic() - t0, error=e.msg, response=api.response_metadata, attempts=api.attempts)
        rec["file"] = rec["file_sha256"] = None
        C.append_log(rec, paths.log)
        raise
    from PIL import Image

    try:
        with Image.open(io.BytesIO(png)) as im:
            got = f"{im.size[0]}x{im.size[1]}"
    except Exception:
        got = "не читается"
    old = archive(job.out, paths) if job.out.exists() and current_file_kind(job, entries).startswith("платный") else None
    job.out.write_bytes(png)
    real = C.cost_from_usage(usage)
    rec = _record(job, dry_run=False, billed="yes", cost=real if real is not None else job.estimate.usd, estimated=real is None,
                  latency=time.monotonic() - t0, usage=usage, response=api.response_metadata, attempts=api.attempts)
    rec["received_size"] = got
    C.append_log(rec, paths.log)
    print(f"\nГотово: {C.rel(job.out)} {got}, {rec['cost_usd']:.4f} $" + (" (оценка: usage не пришёл)" if real is None else " (по usage)")
          + f", {rec['latency_s']} с; платных запросов: {C.paid_count(C.read_log(paths.log))} из {PAID_LIMIT}")
    if old:
        print(f"Прежний рендер сохранён: {C.rel(old)}")
    if got != spec.size:
        print(f"ВНИМАНИЕ: API вернул {got} вместо {spec.size}; нарезка работает по фактическому размеру")
    print(f"Дальше: посмотреть {C.rel(job.out)}, затем python tools/art/slice.py slice {spec.id}")
    return 0


def _record(job: Job, *, dry_run: bool, billed: str, cost: float, estimated: bool, latency: float, usage=None, error=None, response=None, attempts: int = 0) -> dict:
    return {
        "ts": C.now_iso(),
        "id": job.spec.id,
        "file": C.rel(job.out),
        "file_sha256": C.file_sha256(job.out) if job.out.exists() else None,
        "prompt_sha": job.sha,
        "model": MODEL,
        "mode": job.spec.mode,
        "size": job.spec.size,
        "quality": job.quality,
        "ref": C.rel(job.ref) if job.ref else None,
        "ref_sha256": job.ref_sha,
        "dry_run": dry_run,
        "billed": billed,
        "usage": usage,
        "cost_usd": round(float(cost), 5),
        "estimated": estimated,
        "estimate_usd": job.estimate.usd,
        "latency_s": round(latency, 1),
        "attempts": attempts,
        "error": error,
        "response": response or {},
    }


def main(argv: list[str] | None = None, paths: Paths | None = None, api_factory=None) -> int:
    ap = argparse.ArgumentParser(prog="generate.py", description="Рендер арта в gpt-image-2 по манифесту")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("plan", help="таблица изображений, размеров и оценки стоимости; ничего не вызывает")
    r = sub.add_parser("render", help="один запрос (без --yes только показывает промпт и оценку)")
    r.add_argument("id")
    r.add_argument("--quality", choices=QUALITIES, default=None, help=f"по умолчанию {QUALITY}")
    r.add_argument("--yes", action="store_true", help="отправить платный запрос")
    r.add_argument("--dry-run", action="store_true", help="заглушка той же раскладки вместо API")
    r.add_argument("--force", action="store_true", help="повторить уже отрендеренный промпт / заменить платный файл заглушкой")
    r.add_argument("--over-budget", action="store_true", help=f"разрешить запрос сверх {PAID_LIMIT} платных")
    r.add_argument("--allow-unverified-ref", action="store_true", help="отправить лист стиля, не прошедший проверку происхождения")
    r.add_argument("--seed", type=int, default=None, help="зерно заглушки dry-run")
    args = ap.parse_args(argv)
    paths = paths or Paths()
    try:
        man = C.load_manifest()
        if args.cmd == "plan":
            return cmd_plan(man, paths)
        return cmd_render(man, args, paths, api_factory)
    except C.ArtError as e:
        print(f"ошибка: {e.msg}", file=sys.stderr)
        return e.code


if __name__ == "__main__":
    sys.exit(main())
