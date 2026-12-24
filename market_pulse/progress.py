"""Measured analysis progress shared by the UI, pipeline, and CLI."""
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from time import perf_counter


@dataclass(frozen=True)
class ProgressUpdate:
    agent: str
    description: str
    percent: int
    batch: int = 0
    batches: int = 0
    completed_batches: int = 0
    retry: int = 0


AGENTS = {
    "data_preparation": "وكيل تجهيز البيانات",
    "market_analysis": "وكيل تحليل السوق",
    "marketing_strategy": "وكيل الاستراتيجية التسويقية",
    "verification": "وكيل التحقق",
}

# Progress describes completed workflow work, reserving the tail for
# targeted re-analysis rather than guessing the duration of a model reply.
PHASES = {
    "preparation": ("data_preparation", 2, 15),
    "market": ("market_analysis", 15, 44),
    "classification_review": ("verification", 44, 65),
    "strategy": ("marketing_strategy", 65, 82),
    "strategy_review": ("verification", 82, 90),
}
RETRY_PHASES = {
    "market": ("market_analysis", 90, 94),
    "classification_review": ("verification", 94, 96),
    "strategy": ("marketing_strategy", 96, 98),
    "strategy_review": ("verification", 98, 99),
}


class AnalysisProgress:
    def __init__(self, text: Callable[[str], None], notify: Callable[[ProgressUpdate], None] | None):
        self.text = text
        self.notify = notify
        self.started = perf_counter()
        self.agent_seconds = defaultdict(float)
        self.agent_key = None
        self.phase_started = self.started
        self.phase_bounds = (0, 2)
        self.retry = 0

    def _emit(self, update: ProgressUpdate):
        if self.notify:
            self.notify(update)

    def _close_phase(self):
        if self.agent_key:
            self.agent_seconds[self.agent_key] += perf_counter() - self.phase_started
            self.agent_key = None

    def connecting(self, cloud: bool = False):
        message = "فحص اتصال النموذج السحابي" if cloud else "فحص اتصال النموذج المحلي"
        self.text(message)
        self._emit(ProgressUpdate("جاري التحضير", message, 0))

    def begin(self, phase: str, description: str, *, retry: int = 0):
        self._close_phase()
        self.agent_key, low, high = (RETRY_PHASES if retry else PHASES)[phase]
        self.phase_bounds = (low, high)
        self.phase_started = perf_counter()
        self.retry = retry
        self.text(description)
        self._emit(ProgressUpdate(AGENTS[self.agent_key], description, low, retry=retry))

    def batch(self, message: str, index: int, total: int, finished: bool):
        completed = index if finished else index - 1
        low, high = self.phase_bounds
        percent = round(low + (high - low) * completed / total)
        if not finished:
            self.text(message)
        self._emit(ProgressUpdate(AGENTS[self.agent_key], message, percent, index, total,
                                  completed, self.retry))

    def finish(self):
        self._close_phase()
        self._emit(ProgressUpdate("اكتمل التحليل", "اكتمل التحقق من النتائج والشواهد", 100))
        return perf_counter() - self.started, dict(self.agent_seconds)
