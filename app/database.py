from sqlalchemy import URL
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.config import settings

engine = create_async_engine(
    URL.create(
        "postgresql+asyncpg",
        username="clinic",
        password=settings.postgres_password,
        host="db",
        database="clinic",
    )
)
Session = async_sessionmaker(engine, expire_on_commit=False)


async def get_session():
    async with Session() as session:
        yield session
