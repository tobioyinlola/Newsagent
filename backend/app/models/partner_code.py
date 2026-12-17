"""Partner referral codes: made by the team for a named person, so what that person brings in can be tracked."""

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, new_id


class PartnerCode(Base, TimestampMixin):
    __tablename__ = "partner_codes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    code: Mapped[str] = mapped_column(String(24), unique=True)  # lower case; the link is /signup?ref=<code>
    person_name: Mapped[str] = mapped_column(String(200), default="")
    email: Mapped[str] = mapped_column(String(320), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(10), default="active", index=True)  # active | paused
    created_by: Mapped[str] = mapped_column(String(320), default="")


class PartnerSignup(Base, TimestampMixin):
    """One business that signed up with a partner code. A business is credited to one code, once."""

    __tablename__ = "partner_signups"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    partner_code_id: Mapped[str] = mapped_column(ForeignKey("partner_codes.id", ondelete="CASCADE"), index=True)
    workspace_id: Mapped[str] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), unique=True)
