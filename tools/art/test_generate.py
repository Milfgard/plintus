"""Тесты generate.py без сети и без денег: фальшивый клиент OpenAI, временные папки и журнал.

Настоящий openai.OpenAI в этих тестах создать нельзя (заблокирован), ключ — фальшивый,
корень проекта подменён временной папкой, поэтому plintus/.env не читается.
"""
from __future__ import annotations

import base64
import io
import json

import httpx
import openai
import pytest
from PIL import Image

import common as C
import generate as G

FAKE_KEY = "sk-test-NOT-A-REAL-KEY-0123456789"


class _Obj:
    def __init__(self, **kw):
        self.__dict__.update(kw)


class _Usage(_Obj):
    def model_dump(self):
        return dict(self.__dict__)


class FakeImages:
    def __init__(self, fail: list | None = None):
        self.calls: list[tuple[str, dict]] = []
        self.fail = list(fail or [])

    def _respond(self, method, kwargs):
        rec = {k: v for k, v in kwargs.items() if k != "image"}
        if "image" in kwargs:
            rec["image_names"] = [getattr(f, "name", "?") for f in kwargs["image"]]
        self.calls.append((method, rec))
        if self.fail:
            raise self.fail.pop(0)
        w, h = (int(v) for v in kwargs["size"].split("x"))
        buf = io.BytesIO()
        Image.new("RGB", (w, h), (200, 180, 140)).save(buf, "PNG")
        usage = _Usage(input_tokens=1000, output_tokens=5300, total_tokens=6300,
                       input_tokens_details={"image_tokens": 3100 if method == "edit" else 0, "text_tokens": 900})
        return _Obj(data=[_Obj(b64_json=base64.b64encode(buf.getvalue()).decode())], usage=usage)

    def generate(self, **kwargs):
        return self._respond("generate", kwargs)

    def edit(self, **kwargs):
        return self._respond("edit", kwargs)


class FakeClient:
    def __init__(self, fail=None):
        self.images = FakeImages(fail)


@pytest.fixture
def env(tmp_path, monkeypatch):
    def forbidden(*a, **k):
        raise AssertionError("тест попытался создать настоящий клиент OpenAI")

    monkeypatch.setattr(openai, "OpenAI", forbidden)
    monkeypatch.setenv("OPENAI_API_KEY", FAKE_KEY)
    paths = G.Paths(out_dir=tmp_path / "out", log=tmp_path / "out" / "log.jsonl", archive=tmp_path / "out" / "archive",
                    provenance=tmp_path / "out" / "provenance.json", root=tmp_path)
    client = FakeClient()

    def run(*argv, fail=None):
        if fail is not None:
            client.images.fail = list(fail)
        return G.main(list(argv), paths=paths, api_factory=lambda key: G.ImageApi(key, client=client, sleep=lambda s: None))

    return paths, client, run


def _log(paths) -> list[dict]:
    return C.read_log(paths.log)


def _install_style_ref(paths, *, dry_run=False):
    """Имитация slice kitchen: assets/bg/kitchen.png из out/kitchen.png и запись о происхождении."""
    src = paths.out_dir / "kitchen.png"
    ref = paths.root / "assets" / "bg" / "kitchen.png"
    ref.parent.mkdir(parents=True, exist_ok=True)
    Image.open(src).convert("RGB").crop((0, 4, 1920, 1084)).save(ref)
    C.write_provenance({"bg/kitchen.png": {"source": "tools/art/out/kitchen.png", "source_sha256": C.file_sha256(src),
                                           "dry_run": dry_run, "sha256": C.file_sha256(ref)}}, paths.provenance)
    return ref


def test_preview_without_yes_sends_nothing(env, capsys):
    paths, client, run = env
    assert run("render", "kitchen") == 0
    out = capsys.readouterr().out
    assert "Запрос не отправлен" in out and "Проверки пройдены" in out
    assert "Soviet children's book illustration" in out  # промпт показан
    assert client.images.calls == [] and _log(paths) == []
    assert FAKE_KEY not in out


def test_missing_key_is_clear_error(env, monkeypatch, capsys):
    paths, client, run = env
    monkeypatch.delenv("OPENAI_API_KEY")
    assert run("render", "kitchen", "--yes") == 5
    err = capsys.readouterr().err
    assert "нет ключа OPENAI_API_KEY" in err and client.images.calls == []


def test_generate_then_hash_guard_then_force(env, capsys):
    paths, client, run = env
    assert run("render", "kitchen", "--yes") == 0
    method, kw = client.images.calls[0]
    assert method == "generate"
    assert kw["model"] == "gpt-image-2" and kw["size"] == "1920x1088" and kw["quality"] == "high" and kw["output_format"] == "png"
    assert "background" not in kw and "input_fidelity" not in kw and "response_format" not in kw
    (rec,) = _log(paths)
    assert rec["dry_run"] is False and rec["billed"] == "yes" and rec["file_sha256"] == C.file_sha256(paths.out_dir / "kitchen.png")
    assert rec["cost_usd"] == pytest.approx((900 * 5 + 5300 * 30) / 1e6)  # по usage, а не по оценке
    # тот же промпт и качество — отказ без --force, запрос не отправлен
    assert run("render", "kitchen", "--yes") == 5
    assert "уже отрендерен" in capsys.readouterr().err and len(client.images.calls) == 1
    # --force: второй запрос, прежний файл в архиве
    assert run("render", "kitchen", "--yes", "--force") == 0
    assert len(client.images.calls) == 2 and len(list(paths.archive.glob("kitchen-*.png"))) == 1
    log_text = paths.log.read_text(encoding="utf-8")
    assert FAKE_KEY not in log_text and FAKE_KEY not in capsys.readouterr().out


def test_low_quality_is_a_different_hash(env):
    paths, client, run = env
    assert run("render", "kitchen", "--yes") == 0
    assert run("render", "kitchen", "--yes", "--quality", "low") == 0
    assert [c[1]["quality"] for c in client.images.calls] == ["high", "low"]


def test_edit_requires_real_style_ref(env, capsys):
    paths, client, run = env
    # листа стиля нет
    assert run("render", "bathroom", "--yes") == 5
    assert "нет листа стиля" in capsys.readouterr().err
    # лист стиля — заглушка игры без записи о происхождении
    ref = paths.root / "assets" / "bg" / "kitchen.png"
    ref.parent.mkdir(parents=True)
    Image.new("RGB", (1920, 1080), (90, 90, 90)).save(ref)
    assert run("render", "bathroom", "--yes") == 5
    assert "не записан нарезкой" in capsys.readouterr().err
    # нарезан из заглушки dry-run
    assert run("render", "kitchen", "--dry-run", "--seed", "1") == 0
    _install_style_ref(paths, dry_run=True)
    assert run("render", "bathroom", "--yes") == 5
    assert "dry-run" in capsys.readouterr().err
    assert client.images.calls == []
    # платный kitchen → нарезка → edit проходит, референс отправлен
    assert run("render", "kitchen", "--yes") == 0
    _install_style_ref(paths)
    assert run("render", "bathroom", "--yes") == 0
    method, kw = client.images.calls[-1]
    assert method == "edit" and kw["image_names"][0].endswith("kitchen.png")
    assert kw["prompt"].startswith("Create a completely new image.")
    assert "background" not in kw and "input_fidelity" not in kw
    assert C.observed_ref_tokens(_log(paths)) == 3100  # план дальше считает вход референса по факту


def test_budget_limit(env, capsys):
    paths, client, run = env
    paths.out_dir.mkdir(parents=True)
    with open(paths.log, "w", encoding="utf-8") as f:
        for i in range(G.PAID_LIMIT):
            f.write(json.dumps({"id": f"x{i}", "dry_run": False, "billed": "yes", "cost_usd": 0.2}) + "\n")
    assert run("render", "kitchen", "--yes") == 5
    assert f"лимит {G.PAID_LIMIT}" in capsys.readouterr().err and client.images.calls == []
    assert run("render", "kitchen", "--yes", "--over-budget") == 0
    assert C.paid_count(_log(paths)) == G.PAID_LIMIT + 1


def test_timeout_is_not_retried_and_counted_as_possibly_billed(env, capsys):
    paths, client, run = env
    req = httpx.Request("POST", "https://api.openai.com/v1/images/generations")
    assert run("render", "kitchen", "--yes", fail=[openai.APITimeoutError(request=req)]) == 3
    assert len(client.images.calls) == 1  # без автоповтора: запрос мог быть оплачен
    (rec,) = _log(paths)
    assert rec["billed"] == "unknown" and rec["error"] and C.paid_count([rec]) == 1
    assert not (paths.out_dir / "kitchen.png").exists()


def test_rate_limit_is_retried_quota_is_not(env, capsys):
    paths, client, run = env
    req = httpx.Request("POST", "https://api.openai.com/v1/images/generations")
    rate = openai.RateLimitError("Rate limit reached", response=httpx.Response(429, request=req), body=None)
    assert run("render", "kitchen", "--yes", fail=[rate]) == 0
    assert len(client.images.calls) == 2 and _log(paths)[-1]["attempts"] == 2
    quota = openai.RateLimitError("You exceeded your current quota (insufficient_quota)", response=httpx.Response(429, request=req), body=None)
    assert run("render", "kitchen", "--yes", "--force", fail=[quota]) == 3
    assert _log(paths)[-1]["billed"] == "no" and "средства" in capsys.readouterr().err


def test_moderation_block_is_logged_not_billed(env, capsys):
    paths, client, run = env
    req = httpx.Request("POST", "https://api.openai.com/v1/images/generations")
    bad = openai.BadRequestError("Your request was rejected by the safety system (moderation_blocked)", response=httpx.Response(400, request=req), body=None)
    assert run("render", "kitchen", "--yes", fail=[bad]) == 3
    rec = _log(paths)[-1]
    assert rec["billed"] == "no" and "модерац" in rec["error"] and C.paid_count(_log(paths)) == 0


def test_dry_run_does_not_replace_paid_render(env, capsys):
    paths, client, run = env
    assert run("render", "kitchen", "--yes") == 0
    paid_sha = C.file_sha256(paths.out_dir / "kitchen.png")
    assert run("render", "kitchen", "--dry-run") == 2
    assert C.file_sha256(paths.out_dir / "kitchen.png") == paid_sha


def test_plan_lists_all_images(env, capsys):
    paths, client, run = env
    assert run("plan") == 0
    out = capsys.readouterr().out
    man = C.load_manifest(game=C.load_game_art())
    for im in man.images:
        assert im.id in out, f"в плане нет изображения {im.id}"
    assert "Сумма по плану" in out and f"0 из {G.PAID_LIMIT}" in out and client.images.calls == []
