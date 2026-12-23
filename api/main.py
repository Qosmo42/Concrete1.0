
from fastapi import FastAPI
from pydantic import BaseModel, Field
from typing import Optional

from agents.manager_agent import manager_agent


app = FastAPI(
    title="Retail Multi-Agent API",
    description="API for the retail AI employee system",
    version="1.0.0",
)


class CustomerRequest(BaseModel):
    message: str = Field(
        ...,
        min_length=1,
        description="Customer request",
    )

    order_id: Optional[int] = None
    customer_phone: Optional[str] = None
    category: Optional[str] = None


class AgentAPIResponse(BaseModel):
    agent_name: str
    success: bool
    message: str
    error: Optional[str] = None


@app.get("/")
def root():
    return {
        "message": "Retail Multi-Agent API is running.",
        "status": "online",
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
    }


@app.post(
    "/chat",
    response_model=AgentAPIResponse,
)
def chat(request: CustomerRequest):

    result = manager_agent(
        user_message=request.message,
        order_id=request.order_id,
        customer_phone=request.customer_phone,
        category=request.category,
    )

    return AgentAPIResponse(
        agent_name=result.agent_name,
        success=result.success,
        message=result.message,
        error=result.error,
    )
