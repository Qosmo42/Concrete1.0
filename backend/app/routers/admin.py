from fastapi import APIRouter,Depends
from sqlalchemy import select,func
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import User,Material,Quiz,Attempt,AuditLog
from ..security import require_admin
router=APIRouter()
@router.get("/overview")
def overview(u=Depends(require_admin),db:Session=Depends(get_db)):
    return {"users":db.scalar(select(func.count()).select_from(User)),"materials":db.scalar(select(func.count()).select_from(Material)),"quizzes":db.scalar(select(func.count()).select_from(Quiz)),"attempts":db.scalar(select(func.count()).select_from(Attempt)),"average_score":round(db.scalar(select(func.avg(Attempt.score))) or 0,2)}
@router.get("/users")
def users(u=Depends(require_admin),db:Session=Depends(get_db)):
    return [{"id":x.id,"name":x.name,"email":x.email,"role":x.role,"department":x.department} for x in db.scalars(select(User)).all()]
@router.get("/audit")
def audit(u=Depends(require_admin),db:Session=Depends(get_db)):
    return [{"id":x.id,"user_id":x.user_id,"action":x.action,"details":x.details,"created_at":x.created_at.isoformat()} for x in db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(100)).all()]
