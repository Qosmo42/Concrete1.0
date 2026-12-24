from fastapi import APIRouter, Depends, HTTPException
from app.schema.schema import UserProfileResponse, UserRegistration, LoginResponse, UserLogin
from sqlalchemy.ext.asyncio import AsyncSession
from app.config.database import get_db
from app.model.model import UserDB
from app.config.config import hash_password, verify_password, encode_access_token
from sqlalchemy import select
from  app.depends.auth_depends import require_user_id
from typing import Annotated

router = APIRouter()

@router.post("/register", response_model=UserProfileResponse)
async def register(request: UserRegistration,db:AsyncSession=Depends(get_db)):
    new_user =UserDB(
        first_name = request.first_name.strip(),
        last_name = request.last_name.strip(),
        email = request.email.lower().strip(),
        phone = request.phone.strip(),
        password = hash_password(request.password)
    )
    db.add(new_user)
    try:
        await db.commit()
        await db.refresh(new_user)
    except:
        await db.rollback()
        raise HTTPException(status_code=400, detail="Internal Server Error")

    return UserProfileResponse(
        id = new_user.id,
        first_name = new_user.first_name,
        last_name = new_user.last_name,
        email = new_user.email,
        phone = new_user.phone,
        created_at = new_user.created_at,
        updated_at = new_user.updated_at
    )

@router.post("/login", response_model=LoginResponse)
async def login(request:UserLogin,db:AsyncSession=Depends(get_db) ):
    email = request.email.lower().strip()
    password = request.password.strip()
    result = await db.execute(select(UserDB).where(UserDB.email == email))
    user = result.scalar_one_or_none()
    if user is not None and verify_password(password, user.password):
        return LoginResponse(
            access_token= encode_access_token(user.id,user.email)
        )
    raise HTTPException(status_code=401, detail="Incorrect email or password")


# Protected Route -- After Login

@router.get("/profile", response_model=UserProfileResponse)
async def profile(user_id: Annotated[int, Depends(require_user_id)], db: AsyncSession = Depends(get_db)):
    result = await db.execute(select((UserDB)).where(UserDB.id == user_id))
    user = result.scalar_one_or_none()
    if user is not None:
        return UserProfileResponse(
            id = user.id,
            first_name = user.first_name,
            last_name = user.last_name,
            email = user.email,
            phone = user.phone,
            created_at = user.created_at,
            updated_at = user.updated_at
        )
    raise HTTPException(status_code=401, detail="User not found")