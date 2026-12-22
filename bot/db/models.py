from datetime import datetime, timezone

from sqlalchemy import JSON, BigInteger, DateTime, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
	"""Общий родитель для всех моделей."""


class Link(Base):
	__tablename__ = "links"

	id: Mapped[int] = mapped_column(primary_key=True)
	user_id: Mapped[int] = mapped_column(BigInteger, index=True)
	url: Mapped[str] = mapped_column(String(2048))
	title: Mapped[str] = mapped_column(String(500))
	summary: Mapped[str] = mapped_column(Text)
	key_points: Mapped[list[str]] = mapped_column(JSON)
	category: Mapped[str] = mapped_column(String(50), index=True)
	created_at: Mapped[datetime] = mapped_column(
		DateTime, default=lambda: datetime.now(timezone.utc)
	)
