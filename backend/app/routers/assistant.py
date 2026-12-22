from fastapi import APIRouter,Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import User,Material,Chunk
from ..security import current_user
from ..schemas import AskIn
from ..rag import retrieve
from ..ai import llm_answer
router=APIRouter()
@router.post("/ask")
async def ask(x:AskIn,u=Depends(current_user),db:Session=Depends(get_db)):
    stmt=select(Chunk,Material).join(Material,Chunk.material_id==Material.id)
    if x.material_id: stmt=stmt.where(Chunk.material_id==x.material_id)
    rows=db.execute(stmt).all(); docs=[(m.title,c.text) for c,m in rows]
    contexts=retrieve(x.question,docs,4)
    return await llm_answer(x.question,contexts)
