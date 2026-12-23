from asyncio import to_thread
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import bcrypt
import jwt

from app.config import settings
from app.exceptions import Conflict, Unauthorized
from app.models import User
from app.schemas import Tokens


class AuthService:
    def __init__(self, users):
        self.users = users

    async def register(self, data):
        email = data.email.lower()
        if await self.users.by_email(email):
            raise Conflict("Этот email уже используется")
        hashed = await to_thread(
            bcrypt.hashpw, data.password.encode(), bcrypt.gensalt()
        )
        return await self.users.save(User(email=email, password_hash=hashed.decode()))

    async def login(self, data):
        user = await self.users.by_email(data.email.lower())
        if not user or not await to_thread(
            bcrypt.checkpw, data.password.encode(), user.password_hash.encode()
        ):
            raise Unauthorized()
        return await self.issue(user)

    async def issue(self, user):
        user.refresh_id = uuid4().hex
        await self.users.save(user)

        def token(kind, lifetime):
            return jwt.encode(
                {
                    "sub": str(user.id),
                    "type": kind,
                    "jti": user.refresh_id if kind == "refresh" else uuid4().hex,
                    "exp": datetime.now(UTC) + lifetime,
                },
                settings.jwt_secret,
                algorithm="HS256",
            )

        return Tokens(
            access_token=token("access", timedelta(minutes=30)),
            refresh_token=token("refresh", timedelta(days=7)),
        )

    async def verify(self, token, kind):
        try:
            payload = jwt.decode(
                token,
                settings.jwt_secret,
                algorithms=["HS256"],
                options={"require": ["exp", "sub", "type", "jti"]},
            )
            if payload["type"] != kind:
                raise Unauthorized()
            user = await self.users.by_id(int(payload["sub"]), lock=kind == "refresh")
        except (jwt.InvalidTokenError, ValueError) as exc:
            raise Unauthorized() from exc
        if not user or (kind == "refresh" and user.refresh_id != payload["jti"]):
            raise Unauthorized()
        return user

    async def refresh(self, data):
        return await self.issue(await self.verify(data.refresh_token, "refresh"))
