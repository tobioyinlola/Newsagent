import httpx
import pytest

from app.integrations.renderer.base import ProcessRequest
from app.integrations.renderer.http import HttpRenderer
from app.integrations.transcription.whisper_api import WhisperApiTranscription, srt_to_text

SRT = "1\n00:00:00,000 --> 00:00:02,000\nHello from Lagos.\n\n2\n00:00:02,000 --> 00:00:04,000\nWe build tools.\n"


def test_srt_to_text():
    assert srt_to_text(SRT) == "Hello from Lagos. We build tools."
    assert srt_to_text("") == ""


def _download(content=b"audio-bytes"):
    return httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(200, content=content)))


async def test_whisper_api_request_shape_and_result():
    seen = {}

    def api(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["auth"], seen["body"] = str(req.url), req.headers.get("authorization"), req.read()
        return httpx.Response(200, text=SRT)

    client = httpx.AsyncClient(
        base_url="https://api.example.com/v1", headers={"Authorization": "Bearer k"}, transport=httpx.MockTransport(api)
    )
    t = await WhisperApiTranscription(client, _download()).transcribe("https://storage/x.mp3")
    assert seen["url"] == "https://api.example.com/v1/audio/transcriptions" and seen["auth"] == "Bearer k"
    assert b'name="model"' in seen["body"] and b"audio-bytes" in seen["body"] and b"srt" in seen["body"]
    assert t.has_speech and t.text.startswith("Hello from Lagos.")


async def test_whisper_empty_result_means_no_speech():
    client = httpx.AsyncClient(
        base_url="https://x/v1", transport=httpx.MockTransport(lambda r: httpx.Response(200, text=""))
    )
    t = await WhisperApiTranscription(client, _download()).transcribe("https://storage/x.mp3")
    assert not t.has_speech and t.srt == ""


async def test_whisper_rejects_oversized_audio():
    client = httpx.AsyncClient(
        base_url="https://x/v1", transport=httpx.MockTransport(lambda r: httpx.Response(200, text=SRT))
    )
    big = _download(b"x" * (25 * 1024 * 1024))
    with pytest.raises(ValueError, match="too large"):
        await WhisperApiTranscription(client, big).transcribe("https://storage/x.mp3")


async def test_http_renderer_process_polls_until_done(monkeypatch):
    calls = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append((req.method, req.url.path))
        if req.method == "POST":
            return httpx.Response(202, json={"render_id": "r1"})
        done = sum(1 for m, _ in calls if m == "GET") >= 2
        if not done:
            return httpx.Response(200, json={"status": "running"})
        return httpx.Response(
            200,
            json={
                "status": "succeeded",
                "result": {
                    "audio_key": "a.mp3",
                    "video_key": "v.mp4",
                    "duration_s": 5.5,
                    "flags": ["dark_video"],
                    "stats": {"speech_s": 4},
                },
            },
        )

    async def no_sleep(_):
        return None

    monkeypatch.setattr("app.integrations.renderer.http.asyncio.sleep", no_sleep)
    r = HttpRenderer()
    r._client = httpx.AsyncClient(base_url="http://renderer", transport=httpx.MockTransport(handler))
    res = await r.process(ProcessRequest(chunk_urls=["u1"], kind="video", ext="webm", output_prefix="p"))
    assert res.video_key == "v.mp4" and res.flags == ["dark_video"] and res.duration_s == 5.5
    assert calls[0] == ("POST", "/process")


async def test_http_renderer_process_surfaces_failure(monkeypatch):
    def handler(req: httpx.Request) -> httpx.Response:
        if req.method == "POST":
            return httpx.Response(202, json={"render_id": "r1"})
        return httpx.Response(200, json={"status": "failed", "error": "chunk download failed: 404"})

    r = HttpRenderer()
    r._client = httpx.AsyncClient(base_url="http://renderer", transport=httpx.MockTransport(handler))
    with pytest.raises(RuntimeError, match="chunk download failed"):
        await r.process(ProcessRequest(chunk_urls=["u1"], kind="video", ext="webm", output_prefix="p"))


async def test_http_renderer_waits_out_429_busy_then_succeeds(monkeypatch):
    from app.integrations.renderer.base import RenderRequest

    sleeps, posts = [], []

    def handler(req: httpx.Request) -> httpx.Response:
        posts.append(1)
        if len(posts) <= 2:
            return httpx.Response(429, headers={"retry-after": "7"}, json={"error": "renderer busy"})
        return httpx.Response(202, json={"render_id": "r9"})

    async def fake_sleep(s):
        sleeps.append(s)

    monkeypatch.setattr("app.integrations.renderer.http.asyncio.sleep", fake_sleep)
    r = HttpRenderer()
    r._client = httpx.AsyncClient(base_url="http://renderer", transport=httpx.MockTransport(handler))
    rid = await r.submit(
        RenderRequest(composition="NewsStudio", props={}, outputs=[], input_urls={}, output_prefix="p")
    )
    assert rid == "r9" and sleeps == [7.0, 7.0] and len(posts) == 3


async def test_http_renderer_gives_up_if_busy_for_too_long(monkeypatch):

    async def fake_sleep(s):
        return None

    monkeypatch.setattr("app.integrations.renderer.http.asyncio.sleep", fake_sleep)
    r = HttpRenderer()
    r._client = httpx.AsyncClient(
        base_url="http://x", transport=httpx.MockTransport(lambda q: httpx.Response(429, headers={"retry-after": "60"}))
    )
    with pytest.raises(httpx.HTTPStatusError):
        await r._post("/renders", {}, max_wait_s=120)


async def test_openai_tts_request_shape_and_cost():
    import json

    from app.integrations.tts.openai import USD_PER_CHAR, OpenAITTS

    seen = {}

    def api(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["body"] = str(req.url), json.loads(req.read())
        return httpx.Response(200, content=b"mp3-bytes")

    client = httpx.AsyncClient(base_url="https://api.example.com/v1", transport=httpx.MockTransport(api))
    tts = OpenAITTS(client)
    assert await tts.synthesize("Hi Tobi, welcome.") == b"mp3-bytes"
    assert seen["url"] == "https://api.example.com/v1/audio/speech"
    assert seen["body"]["input"] == "Hi Tobi, welcome." and seen["body"]["response_format"] == "mp3"
    assert seen["body"]["model"] and seen["body"]["voice"]
    assert tts.estimate_cost("x" * 100) == pytest.approx(100 * USD_PER_CHAR)
    assert tts.estimate_cost("x" * 5000) == pytest.approx(600 * USD_PER_CHAR)  # capped like the request itself


async def test_openai_tts_vendor_error_is_raised_not_swallowed():
    from app.integrations.tts.openai import OpenAITTS

    client = httpx.AsyncClient(base_url="https://x/v1", transport=httpx.MockTransport(lambda r: httpx.Response(429)))
    with pytest.raises(httpx.HTTPStatusError):
        await OpenAITTS(client).synthesize("hello")


# ---------- Deepgram: same results as the OpenAI providers, with OpenAI as the backup ----------
from app.integrations.fallback import FallbackTranscription, FallbackTTS  # noqa: E402
from app.integrations.transcription.base import Transcript  # noqa: E402
from app.integrations.transcription.deepgram import DeepgramTranscription  # noqa: E402
from app.integrations.tts.deepgram import DeepgramTTS  # noqa: E402

DG = {
    "results": {
        "channels": [{"alternatives": [{"transcript": "Hello from Lagos. We build tools."}]}],
        "utterances": [
            {"start": 0.0, "end": 2.0, "transcript": "Hello from Lagos."},
            {"start": 2.0, "end": 4.5, "transcript": "We build tools."},
        ],
    }
}


async def test_deepgram_transcription_request_and_result():
    seen = {}

    def api(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["auth"], seen["body"] = str(req.url), req.headers.get("authorization"), req.read()
        return httpx.Response(200, json=DG)

    client = httpx.AsyncClient(
        base_url="https://api.example.com/v1", headers={"Authorization": "Token k"}, transport=httpx.MockTransport(api)
    )
    t = await DeepgramTranscription(client, _download()).transcribe("https://storage/x.mp3")
    assert seen["url"].startswith("https://api.example.com/v1/listen?") and "model=nova-3" in seen["url"]
    assert seen["auth"] == "Token k" and seen["body"] == b"audio-bytes"
    assert t.has_speech and t.text == "Hello from Lagos. We build tools."
    assert "00:00:02,000 --> 00:00:04,500" in t.srt and srt_to_text(t.srt) == t.text


async def test_deepgram_silence_means_no_speech():
    empty = {"results": {"channels": [{"alternatives": [{"transcript": ""}]}]}}
    client = httpx.AsyncClient(
        base_url="https://x/v1", transport=httpx.MockTransport(lambda r: httpx.Response(200, json=empty))
    )
    t = await DeepgramTranscription(client, _download()).transcribe("https://storage/x.mp3")
    assert not t.has_speech and t.srt == ""


async def test_deepgram_tts_returns_mp3():
    seen = {}

    def api(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["auth"] = str(req.url), req.headers.get("authorization")
        return httpx.Response(200, content=b"ID3mp3")

    client = httpx.AsyncClient(
        base_url="https://api.example.com/v1", headers={"Authorization": "Token k"}, transport=httpx.MockTransport(api)
    )
    assert await DeepgramTTS(client).synthesize("Welcome.") == b"ID3mp3"
    assert "/speak?" in seen["url"] and "encoding=mp3" in seen["url"] and seen["auth"] == "Token k"


class _Boom:
    async def transcribe(self, media_url):
        raise httpx.ConnectError("down")

    async def synthesize(self, text):
        raise httpx.ConnectError("down")

    def estimate_cost(self, text):
        return 0.0


class _Ok:
    async def transcribe(self, media_url):
        return Transcript(text="from backup", srt="", has_speech=True)

    async def synthesize(self, text):
        return b"backup"

    def estimate_cost(self, text):
        return 0.1


async def test_speech_falls_back_to_openai_when_deepgram_fails():
    assert (await FallbackTranscription(_Boom(), _Ok()).transcribe("u")).text == "from backup"
    assert await FallbackTTS(_Boom(), _Ok()).synthesize("hi") == b"backup"


def test_registry_picks_deepgram_only_when_chosen_and_keyed(monkeypatch):
    from app.config import get_settings
    from app.integrations import registry

    base = get_settings()
    cases = [("openai", "k", "WhisperApiTranscription"), ("deepgram", "", "WhisperApiTranscription"), ("deepgram", "k", "DeepgramTranscription")]
    try:
        for provider, key, expected in cases:
            chosen = base.model_copy(update={"use_mocks": False, "transcription_provider": provider, "deepgram_api_key": key, "transcription_api_key": ""})
            monkeypatch.setattr(registry, "get_settings", lambda chosen=chosen: chosen)
            registry.reset_providers()
            assert type(registry.get_transcription()).__name__ == expected
    finally:
        monkeypatch.undo()
        registry.reset_providers()
