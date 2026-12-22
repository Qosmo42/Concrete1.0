from bot.db.database import SessionLocal
from bot.db.models import Link
from sqlalchemy import select


async def save_link(user_id: int, url: str, title: str, analysis: dict) -> Link:
	link = Link(
		user_id=user_id,
		url=url,
		title=title[:500],
		summary=analysis["summary"],
		key_points=analysis["key_points"],
		category=analysis["category"],
	)
	async with SessionLocal() as session:
		session.add(link)
		await session.commit()
	return link

async def get_recent_links(user_id: int, limit: int = 10) -> list[Link]:
    async with SessionLocal() as session:
        result = await session.execute(
            select(Link)
            .where(Link.user_id == user_id)
            .order_by(Link.created_at.desc())
            .limit(limit)
        )
        return list(result.scalars())


async def get_links_by_category(user_id: int, category: str, limit: int = 10) -> list[Link]:
    async with SessionLocal() as session:
        result = await session.execute(
            select(Link)
            .where(Link.user_id == user_id, Link.category == category)
            .order_by(Link.created_at.desc())
            .limit(limit)
        )
        return list(result.scalars())


async def find_link_by_url(user_id: int, url: str) -> Link | None:
    async with SessionLocal() as session:
        result = await session.execute(
            select(Link).where(Link.user_id == user_id, Link.url == url).limit(1)
        )
        return result.scalars().first()
