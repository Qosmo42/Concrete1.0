from sqlalchemy.orm import  declarative_base
from app.config.config import DATABASE_URL
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

# Database model
DBmodel = declarative_base()


#Database connection
engine = create_async_engine(DATABASE_URL)
DBSession = async_sessionmaker(bind=engine, expire_on_commit=False)

async def get_db():
    async with DBSession() as session:
        yield session