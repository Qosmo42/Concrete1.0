from fastapi import APIRouter,Depends,HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import User
from ..schemas import RegisterIn,LoginIn
from ..security import hash_password,verify_password,token
router=APIRouter()
@router.post("/register")
def register(x:RegisterIn,db:Session=Depends(get_db)):
    if db.scalar(select(User).where(User.email==x.email)): raise HTTPException(409,"Email already registered")
    u=User(name=x.name,email=x.email,password_hash=hash_password(x.password),department=x.department);db.add(u);db.commit();db.refresh(u)
    return {"access_token":token(u),"user":{"id":u.id,"name":u.name,"email":u.email,"role":u.role}}
@router.post("/login")
def login(x:LoginIn,db:Session=Depends(get_db)):
    u=db.scalar(select(User).where(User.email==x.email))
    if not u or not verify_password(x.password,u.password_hash): raise HTTPException(401,"Invalid email or password")
    return {"access_token":token(u),"user":{"id":u.id,"name":u.name,"email":u.email,"role":u.role}}
