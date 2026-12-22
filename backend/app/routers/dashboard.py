from fastapi import APIRouter,Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import User,UserCompetency,Attempt
from ..security import current_user
router=APIRouter()
@router.get("")
def dash(u=Depends(current_user),db:Session=Depends(get_db)):
    cs=db.scalars(select(UserCompetency).where(UserCompetency.user_id==u.id)).all(); ats=db.scalars(select(Attempt).where(Attempt.user_id==u.id).order_by(Attempt.submitted_at.desc())).all()
    gaps=sorted([{"competency":c.competency.name,"score":c.score,"gap":max(0,c.competency.target_score-c.score)} for c in cs],key=lambda z:z["gap"],reverse=True)
    return {"learner":{"name":u.name,"department":u.department},"average_assessment_score":round(sum(a.score for a in ats)/len(ats),2) if ats else 0,"competencies":gaps,"recommendations":[{"competency":g["competency"],"priority":"High" if g["gap"]>=25 else "Medium","reason":f"Current score {g['score']:.0f}% is below target.","actions":["Review targeted material","Complete focused quiz","Reassess"]} for g in gaps[:3] if g["gap"]>0],"attempts":[{"quiz_id":a.quiz_id,"score":a.score,"date":a.submitted_at.isoformat()} for a in ats[:10]]}
