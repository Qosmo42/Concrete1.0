"""Base LLM Client interface."""

from abc import ABC, abstractmethod
from typing import Optional
from models import ModelCandidate, Scenario, RunRecord


class BaseLLMClient(ABC):
    """Abstract client interface for benchmark execution."""

    @abstractmethod
    def generate_response(
        self,
        model: ModelCandidate,
        scenario: Scenario,
        repetition_index: int,
        cache_mode: Optional[str] = None
    ) -> RunRecord:
        """
        Executes a single benchmark run for a model and scenario.
        
        Args:
            model: Approved model candidate
            scenario: Benchmark test fixture
            repetition_index: Repetition count (1, 2, or 3)
            cache_mode: 'cold', 'warm', or None for baseline
            
        Returns:
            RunRecord containing execution status, response text, metrics, and cost
        """
        pass

