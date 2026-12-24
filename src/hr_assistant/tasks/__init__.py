"""CrewAI task builders and Pydantic schemas exports."""

from hr_assistant.tasks.hr_tasks import (
    build_classification_task,
    build_coordination_task,
    build_data_analysis_task,
    build_policy_research_task,
    build_validation_task,
)
from hr_assistant.tasks.schemas import (
    AssistantResponse,
    ClassificationOutput,
    CoordinatedResponseOutput,
    DataAnalysisOutput,
    DatabaseSourceCitation,
    HandbookCitation,
    PolicyResearchOutput,
    ValidatedResponseOutput,
)

__all__ = [
    "AssistantResponse",
    "ClassificationOutput",
    "CoordinatedResponseOutput",
    "DataAnalysisOutput",
    "DatabaseSourceCitation",
    "HandbookCitation",
    "PolicyResearchOutput",
    "ValidatedResponseOutput",
    "build_classification_task",
    "build_coordination_task",
    "build_data_analysis_task",
    "build_policy_research_task",
    "build_validation_task",
]
