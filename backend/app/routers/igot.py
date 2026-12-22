import httpx
from fastapi import APIRouter,Depends,HTTPException
from ..config import settings
from ..security import current_user
router=APIRouter()
@router.get("/status")
def status(u=Depends(current_user)): return {"configured":bool(settings.igot_base_url),"message":"Authorized iGOT connector configured." if settings.igot_base_url else "Connector not configured. Add authorized iGOT endpoint and credentials."}
@router.get("/courses")
async def courses(u=Depends(current_user)):
    if not settings.igot_base_url: return {"configured":False,"courses":[]}
    try:
        h={"Authorization":f"Bearer {settings.igot_api_key}"} if settings.igot_api_key else {}
        async with httpx.AsyncClient(timeout=15) as c:
            r=await c.get(settings.igot_base_url.rstrip("/")+"/courses",headers=h);r.raise_for_status();return {"configured":True,"courses":r.json()}
    except Exception as e: raise HTTPException(502,f"iGOT connector error: {e}")
