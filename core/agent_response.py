from dataclasses import dataclass
from typing import Optional


@dataclass
class AgentResponse:
    agent_name: str
    success: bool
    message: str
    error: Optional[str] = None