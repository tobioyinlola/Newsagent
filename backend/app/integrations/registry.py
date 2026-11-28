"""Single place where concrete providers are chosen. Feature code calls these getters only."""

from app.config import get_settings
from app.integrations.avatar.base import AvatarProvider
from app.integrations.email.base import EmailProvider
from app.integrations.llm.base import ScriptLLM
from app.integrations.malware.base import MalwareScanner
from app.integrations.renderer.base import RendererClient
from app.integrations.storage.base import StorageProvider
from app.integrations.transcription.base import TranscriptionProvider
from app.integrations.tts.base import TTSProvider

_cache: dict[str, object] = {}


def _get(name: str, factory):
    if name not in _cache:
        _cache[name] = factory()
    return _cache[name]


def reset_providers(**overrides: object) -> None:
    _cache.clear()
    _cache.update(overrides)


def override(**providers: object) -> None:
    """Replace specific providers (tests) without discarding the others."""
    _cache.update(providers)


def get_storage() -> StorageProvider:
    def make() -> StorageProvider:
        if get_settings().use_mocks:
            from app.integrations.storage.local import LocalStorage

            return LocalStorage(get_settings().local_storage_dir or None)
        from app.integrations.storage.r2 import R2Storage

        return R2Storage()

    return _get("storage", make)  # type: ignore[return-value]


def get_avatar_named(name: str) -> AvatarProvider:
    """A specific provider by name, for failover. In mock mode every name resolves to a mock that bills as that vendor."""

    def make() -> AvatarProvider:
        if get_settings().use_mocks:
            from app.integrations.avatar.mock import MockAvatarProvider

            return MockAvatarProvider(name=name, green_screen=name == "synthesia")
        if name == "synthesia":
            from app.integrations.avatar.synthesia import SynthesiaProvider

            return SynthesiaProvider()
        from app.integrations.avatar.heygen import HeyGenProvider

        return HeyGenProvider()

    return _get(f"avatar:{name}", make)  # type: ignore[return-value]


def get_avatar() -> AvatarProvider:
    def make() -> AvatarProvider:
        if get_settings().use_mocks:
            from app.integrations.avatar.mock import MockAvatarProvider

            return MockAvatarProvider()
        from app.integrations.avatar.heygen import HeyGenProvider

        return HeyGenProvider()

    return _get("avatar", make)  # type: ignore[return-value]


async def avatar_chain(session) -> list[AvatarProvider]:
    """Providers to try, in order. Default: the one provider from configuration. With the operator's failover
    setting: the chosen primary, then the secondary if failover is on."""
    from app.models import SystemSetting

    row = await session.get(SystemSetting, "avatar")
    cfg = row.value if row else {}
    if not cfg.get("primary") and not cfg.get("failover"):
        return [get_avatar()]
    chain = [get_avatar_named(cfg.get("primary") or "heygen")]
    if cfg.get("failover") and cfg.get("secondary") and cfg["secondary"] != cfg.get("primary", "heygen"):
        chain.append(get_avatar_named(cfg["secondary"]))
    return chain


def get_broll():  # -> BrollProvider
    """AI-generated B-roll. In mock mode a placeholder maker; otherwise a provider only if one is configured, and none is
    implemented yet, so this says so rather than fabricating a result."""

    def make():
        if get_settings().use_mocks:
            from app.integrations.broll.mock import MockBrollProvider

            return MockBrollProvider()
        return None

    return _get("broll", make)


def get_llm() -> ScriptLLM:
    def make() -> ScriptLLM:
        if get_settings().use_mocks:
            from app.integrations.llm.mock import MockScriptLLM

            return MockScriptLLM()
        if get_settings().llm_provider == "openai":
            from app.integrations.llm.openai import OpenAIScriptLLM

            return OpenAIScriptLLM()
        from app.integrations.llm.anthropic import AnthropicScriptLLM

        return AnthropicScriptLLM()

    return _get("llm", make)  # type: ignore[return-value]


def get_renderer() -> RendererClient:
    def make() -> RendererClient:
        if get_settings().use_mocks and get_settings().renderer_backend != "http":
            from app.integrations.renderer.mock import MockRenderer

            return MockRenderer(get_storage())
        from app.integrations.renderer.http import HttpRenderer

        return HttpRenderer()

    return _get("renderer", make)  # type: ignore[return-value]


def get_email() -> EmailProvider:
    def make() -> EmailProvider:
        if get_settings().use_mocks:
            from app.integrations.email.mock import MockEmail

            return MockEmail()
        from app.integrations.email.resend import ResendEmail

        return ResendEmail()

    return _get("email", make)  # type: ignore[return-value]


def get_broadcast():  # -> BroadcastProvider
    """Resend Broadcasts for marketing campaigns. In mock mode a recorder."""

    def make():
        if get_settings().use_mocks:
            from app.integrations.broadcast.mock import MockBroadcast

            return MockBroadcast()
        from app.integrations.broadcast.resend import ResendBroadcast

        return ResendBroadcast()

    return _get("broadcast", make)


def get_outreach_email() -> EmailProvider:
    """Who sends the outreach emails: the configured mailbox (Gmail / Workspace over SMTP) or, when none is set, the usual sender."""
    s = get_settings()
    if not s.outreach_smtp_host:
        return get_email()

    def make() -> EmailProvider:
        from email.utils import formataddr

        from app.integrations.email.smtp import SmtpEmail

        sender = formataddr((s.outreach_from_name, s.outreach_mailbox or s.outreach_smtp_user))
        return SmtpEmail(
            s.outreach_smtp_host,
            s.outreach_smtp_port,
            s.outreach_smtp_user,
            s.outreach_smtp_password,
            starttls=True,
            sender=sender,
        )

    return _get("outreach_email", make)  # type: ignore[return-value]


def get_transcription() -> TranscriptionProvider:
    def make() -> TranscriptionProvider:
        if get_settings().use_mocks:
            from app.integrations.transcription.mock import MockTranscription

            return MockTranscription()
        from app.integrations.transcription.whisper_api import WhisperApiTranscription

        st = get_settings()
        if st.transcription_provider == "deepgram" and st.deepgram_api_key:
            from app.integrations.fallback import FallbackTranscription
            from app.integrations.transcription.deepgram import DeepgramTranscription

            primary = DeepgramTranscription()
            return FallbackTranscription(primary, WhisperApiTranscription()) if st.transcription_api_key else primary
        return WhisperApiTranscription()

    return _get("transcription", make)  # type: ignore[return-value]


def get_tts() -> TTSProvider:
    def make() -> TTSProvider:
        if get_settings().use_mocks:
            from app.integrations.tts.mock import MockTTS

            return MockTTS()
        from app.integrations.tts.openai import OpenAITTS

        st = get_settings()
        if st.tts_provider == "deepgram" and st.deepgram_api_key:
            from app.integrations.fallback import FallbackTTS
            from app.integrations.tts.deepgram import DeepgramTTS

            primary = DeepgramTTS()
            return FallbackTTS(primary, OpenAITTS()) if (st.tts_api_key or st.transcription_api_key) else primary
        return OpenAITTS()

    return _get("tts", make)  # type: ignore[return-value]


def get_scanner() -> MalwareScanner:
    def make() -> MalwareScanner:
        if get_settings().use_mocks:
            from app.integrations.malware.mock import MockScanner

            return MockScanner()
        if not get_settings().clamd_host:
            if get_settings().allow_unscanned_uploads:
                from app.integrations.malware.mock import UnscannedUploads

                return UnscannedUploads()
            raise RuntimeError("CLAMD_HOST must be set: uploads are refused without a malware scanner")
        from app.integrations.malware.clamav import ClamAvScanner

        return ClamAvScanner()

    return _get("scanner", make)  # type: ignore[return-value]


def get_billing():
    def make():
        from app.integrations.billing.mock import MockBilling

        if get_settings().billing_provider == "nuvion":
            return get_nuvion_billing()
        if get_settings().billing_provider != "mock":
            raise RuntimeError("No payment provider adapter is configured. See docs/decisions.md.")
        return MockBilling()

    return _get("billing", make)


def get_stripe_billing():
    """The Stripe adapter, or None when no Stripe key is configured."""
    from app.integrations.billing.stripe import StripeBilling, enabled

    if "stripe_billing" not in _cache and not enabled():
        return None
    return _get("stripe_billing", StripeBilling)


def get_nuvion_billing():
    from app.integrations.billing.nuvion import NuvionBilling

    return _get("nuvion_billing", NuvionBilling)


def get_nuvion_ngn_billing():
    from app.integrations.billing.nuvion import NuvionBilling

    return _get("nuvion_ngn_billing", lambda: NuvionBilling(currency="NGN"))
