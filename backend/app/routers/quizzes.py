import json
from fastapi import APIRouter,Depends,HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import User,Material,Quiz,Attempt
from ..security import current_user
from ..schemas import QuizGenerate,QuizSubmit
from ..quizgen import generate
router=APIRouter()
@router.post("/generate")
def make(x:QuizGenerate,u=Depends(current_user),db:Session=Depends(get_db)):
    m=db.get(Material,x.material_id)
    if not m: raise HTTPException(404,"Material not found")
    qs=generate(m.extracted_text,x.count,x.difficulty,x.competency)
    q=Quiz(title=f"{m.title} • AI Assessment",competency=x.competency,material_id=m.id,created_by=u.id,questions_json=json.dumps(qs));db.add(q);db.commit();db.refresh(q)
    return {"id":q.id,"title":q.title,"questions":qs}
@router.get("")
def allq(u=Depends(current_user),db:Session=Depends(get_db)):
    return [{"id":q.id,"title":q.title,"competency":q.competency,"question_count":len(json.loads(q.questions_json))} for q in db.scalars(select(Quiz).order_by(Quiz.created_at.desc())).all()]
@router.get("/{id}")
def getq(id:int,u=Depends(current_user),db:Session=Depends(get_db)):
    q=db.get(Quiz,id)
    if not q: raise HTTPException(404,"Quiz not found")
    return {"id":q.id,"title":q.title,"competency":q.competency,"questions":[{k:v for k,v in x.items() if k not in ("answer","explanation")} for x in json.loads(q.questions_json)]}
@router.post("/{id}/submit")
def submit(id:int,x:QuizSubmit,u=Depends(current_user),db:Session=Depends(get_db)):
    q=db.get(Quiz,id)
    if not q: raise HTTPException(404,"Quiz not found")
    qs=json.loads(q.questions_json);correct=sum(str(x["answer"])==str(x["id"] and x["answer"] if False else x["answer"]) and False for x in qs)
    correct=sum(1 for z in qs if str(x.answers.get(z["id"]))==str(z["answer"]))
    score=round(correct/max(1,len(qs))*100,2);db.add(Attempt(quiz_id=id,user_id=u.id,score=score,answers_json=json.dumps(x.answers)));db.commit()
    return {"score":score,"correct":correct,"total":len(qs)}
