from datetime import datetime
from sqlalchemy import String,Integer,Float,Text,DateTime,ForeignKey,Boolean
from sqlalchemy.orm import Mapped,mapped_column,relationship
from .database import Base
class User(Base):
    __tablename__="users"; id:Mapped[int]=mapped_column(primary_key=True); name:Mapped[str]=mapped_column(String(120)); email:Mapped[str]=mapped_column(String(255),unique=True,index=True); password_hash:Mapped[str]=mapped_column(String(255)); role:Mapped[str]=mapped_column(String(30),default="learner"); department:Mapped[str]=mapped_column(String(160),default="Official Statistics"); created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
class Competency(Base):
    __tablename__="competencies"; id:Mapped[int]=mapped_column(primary_key=True); name:Mapped[str]=mapped_column(String(160),unique=True); description:Mapped[str]=mapped_column(Text,default=""); target_score:Mapped[float]=mapped_column(Float,default=80)
class UserCompetency(Base):
    __tablename__="user_competencies"; id:Mapped[int]=mapped_column(primary_key=True); user_id:Mapped[int]=mapped_column(ForeignKey("users.id")); competency_id:Mapped[int]=mapped_column(ForeignKey("competencies.id")); score:Mapped[float]=mapped_column(Float,default=0); competency:Mapped["Competency"]=relationship()
class Material(Base):
    __tablename__="materials"; id:Mapped[int]=mapped_column(primary_key=True); title:Mapped[str]=mapped_column(String(255)); filename:Mapped[str]=mapped_column(String(255)); extracted_text:Mapped[str]=mapped_column(Text,default=""); uploaded_by:Mapped[int]=mapped_column(ForeignKey("users.id")); created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
class Chunk(Base):
    __tablename__="chunks"; id:Mapped[int]=mapped_column(primary_key=True); material_id:Mapped[int]=mapped_column(ForeignKey("materials.id")); chunk_index:Mapped[int]=mapped_column(Integer); text:Mapped[str]=mapped_column(Text); embedding_json:Mapped[str]=mapped_column(Text,default="[]")
class Quiz(Base):
    __tablename__="quizzes"; id:Mapped[int]=mapped_column(primary_key=True); title:Mapped[str]=mapped_column(String(255)); competency:Mapped[str]=mapped_column(String(160),default="General"); material_id:Mapped[int|None]=mapped_column(ForeignKey("materials.id"),nullable=True); created_by:Mapped[int]=mapped_column(ForeignKey("users.id")); questions_json:Mapped[str]=mapped_column(Text,default="[]"); created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
class Attempt(Base):
    __tablename__="attempts"; id:Mapped[int]=mapped_column(primary_key=True); quiz_id:Mapped[int]=mapped_column(ForeignKey("quizzes.id")); user_id:Mapped[int]=mapped_column(ForeignKey("users.id")); score:Mapped[float]=mapped_column(Float,default=0); answers_json:Mapped[str]=mapped_column(Text,default="{}"); submitted_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
class AuditLog(Base):
    __tablename__="audit_logs"; id:Mapped[int]=mapped_column(primary_key=True); user_id:Mapped[int|None]=mapped_column(ForeignKey("users.id"),nullable=True); action:Mapped[str]=mapped_column(String(160)); details:Mapped[str]=mapped_column(Text,default=""); created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
