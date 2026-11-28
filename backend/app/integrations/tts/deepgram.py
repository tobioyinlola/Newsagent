"""The interviewer's voice through Deepgram's `/speak` endpoint (Aura voices). Returns MP3 bytes like the OpenAI provider."""

import httpx

from app.config import VENDOR_POLICIES, get_settings
from app.integrations.tts.base import TTSProvider

# Estimate only (about $0.03 per 1,000 characters for Aura-2): confirm against the Deepgram price page and adjust.
USD_PER_CHAR = 0.00003
MAX_CHARS = 600


class DeepgramTTS(TTSProvider):
    def __init__(self, client: httpx.AsyncClient | None = None) -> None:
        s = get_settings()
        self._model = s.deepgram_tts_model
        self._client = client or httpx.AsyncClient(
            base_url=s.deepgram_api_url.rstrip("/"),
            headers={"Authorization": f"Token {s.deepgram_api_key}"},
            timeout=VENDOR_POLICIES["tts"].timeout_s,
        )

    def estimate_cost(self, text: str) -> float:
        return round(min(len(text), MAX_CHARS) * USD_PER_CHAR, 6)

    async def synthesize(self, text: str) -> bytes | None:
        r = await self._client.post(
            "/speak", params={"model": self._model, "encoding": "mp3"}, json={"text": text[:MAX_CHARS]}
        )
        r.raise_for_status()
        return r.content or None
