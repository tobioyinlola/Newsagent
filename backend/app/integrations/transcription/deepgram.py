"""Speech-to-text through Deepgram's `/listen` endpoint. Returns the same Transcript as the Whisper provider, so nothing after it changes."""

import httpx

from app.config import VENDOR_POLICIES, get_settings
from app.integrations.transcription.base import Transcript, TranscriptionProvider

MAX_AUDIO_BYTES = 24 * 1024 * 1024  # the same cap as the Whisper provider


def _stamp(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def to_srt(utterances: list[dict]) -> str:
    cues = []
    for i, u in enumerate(x for x in utterances if str(x.get("transcript", "")).strip()):
        cues.append(f"{i + 1}\n{_stamp(u['start'])} --> {_stamp(u['end'])}\n{u['transcript'].strip()}\n")
    return "\n".join(cues)


class DeepgramTranscription(TranscriptionProvider):
    def __init__(self, client: httpx.AsyncClient | None = None, download: httpx.AsyncClient | None = None) -> None:
        s = get_settings()
        self._download = download or httpx.AsyncClient(timeout=60)
        self._model = s.deepgram_stt_model
        self._client = client or httpx.AsyncClient(
            base_url=s.deepgram_api_url.rstrip("/"),
            headers={"Authorization": f"Token {s.deepgram_api_key}"},
            timeout=VENDOR_POLICIES["transcription"].timeout_s,
        )

    async def transcribe(self, media_url: str) -> Transcript:
        audio = await self._download.get(media_url)
        audio.raise_for_status()
        if len(audio.content) > MAX_AUDIO_BYTES:
            raise ValueError("audio too large to transcribe")
        r = await self._client.post(
            "/listen",
            params={
                "model": self._model,
                "language": "en",
                "smart_format": "true",
                "punctuate": "true",
                "utterances": "true",
            },
            content=audio.content,
            headers={"Content-Type": "audio/mpeg"},
        )
        r.raise_for_status()
        body = r.json()
        results = body.get("results") or {}
        alt = ((results.get("channels") or [{}])[0].get("alternatives") or [{}])[0]
        text = str(alt.get("transcript") or "").strip()
        if not text:
            return Transcript(text="", srt="", has_speech=False)
        srt = to_srt(results.get("utterances") or []) or f"1\n00:00:00,000 --> 00:00:00,000\n{text}\n"
        return Transcript(text=text, srt=srt, has_speech=True)
