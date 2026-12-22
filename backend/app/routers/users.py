from fastapi import APIRouter,Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import User,UserCompetency
from ..security import current_user
router=APIRouter()
@router.get("/me")
def me(u=Depends(current_user)): return {"id":u.id,"name":u.name,"email":u.email,"role":u.role,"department":u.department}
@router.get("/competencies")
def comps(u=Depends(current_user),db:Session=Depends(get_db)):
    rows=db.scalars(select(UserCompetency).where(UserCompetency.user_id==u.id)).all()
    return [{"id":r.competency.id,"name":r.competency.name,"description":r.competency.description,"score":r.score,"target":r.competency.target_score,"gap":max(0,r.competency.target_score-r.score)} for r in rows]
