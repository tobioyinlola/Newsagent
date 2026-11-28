"""Try the chosen speech vendor; if it errors, let the backup vendor answer so an interview is not lost."""

import logging

from app.integrations.transcription.base import Transcript, TranscriptionProvider
from app.integrations.tts.base import TTSProvider

log = logging.getLogger("integrations.fallback")


class FallbackTranscription(TranscriptionProvider):
    def __init__(self, primary: TranscriptionProvider, backup: TranscriptionProvider) -> None:
        self._primary, self._backup = primary, backup

    async def transcribe(self, media_url: str) -> Transcript:
        try:
            return await self._primary.transcribe(media_url)
        except Exception:
            log.warning("transcription vendor failed; using the backup", exc_info=True)
            return await self._backup.transcribe(media_url)


class FallbackTTS(TTSProvider):
    def __init__(self, primary: TTSProvider, backup: TTSProvider) -> None:
        self._primary, self._backup = primary, backup

    def estimate_cost(self, text: str) -> float:
        return self._primary.estimate_cost(text)

    async def synthesize(self, text: str) -> bytes | None:
        try:
            return await self._primary.synthesize(text)
        except Exception:
            log.warning("voice vendor failed; using the backup", exc_info=True)
            return await self._backup.synthesize(text)
