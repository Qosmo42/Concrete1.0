from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .config import settings
from .database import Base, engine
from .seed import seed_demo
from .routers import auth, users, materials, quizzes, dashboard, assistant, admin, igot

Base.metadata.create_all(bind=engine)
seed_demo()

app=FastAPI(title="StatLearn AI",version="2.0.0",description="AI competency learning platform for Official Statistics.")
app.add_middleware(CORSMiddleware,allow_origins=[x.strip() for x in settings.cors_origins.split(",")],allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
app.include_router(auth.router,prefix="/api/auth",tags=["Auth"])
app.include_router(users.router,prefix="/api/users",tags=["Users"])
app.include_router(materials.router,prefix="/api/materials",tags=["Materials"])
app.include_router(quizzes.router,prefix="/api/quizzes",tags=["Quizzes"])
app.include_router(dashboard.router,prefix="/api/dashboard",tags=["Dashboard"])
app.include_router(assistant.router,prefix="/api/assistant",tags=["AI Assistant"])
app.include_router(admin.router,prefix="/api/admin",tags=["Admin"])
app.include_router(igot.router,prefix="/api/igot",tags=["iGOT"])

@app.get("/")
def root(): return {"name":"StatLearn AI","status":"running","docs":"/docs"}
@app.get("/health")
def health(): return {"status":"healthy"}
