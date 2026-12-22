from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from bot.db.models import Base

engine = create_async_engine("sqlite+aiosqlite:///links.db")
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def init_db() -> None:
	"""Создаёт файл базы и таблицы, если их ещё нет."""
	async with engine.begin() as conn:
		await conn.run_sync(Base.metadata.create_all)
