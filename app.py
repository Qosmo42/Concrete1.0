from fastapi import FastAPI
from src.config.config import settings


app=FastAPI(
    title=settings.app_name,
    description='Travel-planning assistant with a Supervisor, input Guardrails, and Human-In-The-Loop (HITL) approval flows',
    docs_url='/docs',
    redoc_url='/redocs',
    version="1.0.0"   
    )

