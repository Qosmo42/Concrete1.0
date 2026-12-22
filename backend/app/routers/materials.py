import os,uuid
from pathlib import Path
from fastapi import APIRouter,Depends,UploadFile,File,HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..config import settings
from ..database import get_db
from ..models import User,Material,Chunk
from ..security import current_user
from ..rag import split_chunks
router=APIRouter(); ALLOWED={".pdf",".docx",".pptx",".txt",".md"}
def extract(path):
    ext=Path(path).suffix.lower()
    try:
        if ext==".pdf":
            from pypdf import PdfReader
            return "\n".join((p.extract_text() or "") for p in PdfReader(path).pages)
        if ext==".docx":
            from docx import Document
            return "\n".join(p.text for p in Document(path).paragraphs)
        if ext==".pptx":
            from pptx import Presentation
            prs=Presentation(path); return "\n".join(s.text for sl in prs.slides for s in sl.shapes if hasattr(s,"text"))
        return Path(path).read_text(encoding="utf-8",errors="ignore")
    except Exception as e: return f"Extraction error: {e}"
@router.post("/upload")
async def upload(file:UploadFile=File(...),u=Depends(current_user),db:Session=Depends(get_db)):
    ext=Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED: raise HTTPException(400,"Supported: PDF, DOCX, PPTX, TXT, MD")
    data=await file.read()
    if len(data)>settings.max_upload_mb*1024*1024: raise HTTPException(413,"File too large")
    os.makedirs(settings.upload_dir,exist_ok=True); safe=uuid.uuid4().hex+ext; path=os.path.join(settings.upload_dir,safe)
    open(path,"wb").write(data); text=extract(path)
    m=Material(title=Path(file.filename or "Material").stem,filename=file.filename or safe,extracted_text=text,uploaded_by=u.id);db.add(m);db.flush()
    for i,c in enumerate(split_chunks(text)): db.add(Chunk(material_id=m.id,chunk_index=i,text=c))
    db.commit();db.refresh(m)
    return {"id":m.id,"title":m.title,"filename":m.filename,"characters":len(text),"chunks":len(split_chunks(text))}
@router.get("")
def materials(u=Depends(current_user),db:Session=Depends(get_db)):
    rows=db.scalars(select(Material).order_by(Material.created_at.desc())).all()
    return [{"id":m.id,"title":m.title,"filename":m.filename,"characters":len(m.extracted_text),"created_at":m.created_at.isoformat()} for m in rows]
