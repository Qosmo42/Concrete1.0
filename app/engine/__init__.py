"""Fog Mode risk engine — pure, deterministic, clock-injected.

Public API (mirrors the TypeScript ``src/engine/index.ts`` surface):

- ``evaluate(snapshot, now, memory) -> Decision`` and ``advance_memory(...)``
- stats: ``normal_cdf`` / ``phi``, ``clamp``, ``clamp01``, ``round1`` ...
- time: ``parse_ist_iso``, ``ist_parts``, ``format_ist_clock`` ...
- platform: ``platform_change_minutes``, ``platform_walk``, ``p_platform_change`` ...
- fog: ``assess_fog``, ``assess_fog_at``, ``fog_risk_of``, ``band_prior`` ...
- risk: ``hysteresis``, ``probabilities``, ``sigma_stale_sec`` ...
- next service: ``rank_next_services``, ``candidate_departure`` ...
- explain: ``build_explain``, ``check_explain_numbers``, ``reach_by_time`` ...
- Pydantic v2 models: ``Decision``, ``DecisionParts``, ``Reason``, ``ExplainRecord``,
  ``Provenance``, ``ProvenanceSource``, ``NextServiceInfo``, ``Alternative``, and the
  input-side ``Snapshot``, ``TripLeg``, ``LegSnapshot``, ``StationParams``,
  ``FeedObservation``, ``FogObservation``, ``NextCandidate``, ``EvaluateMemory``,
  ``ScenarioStep`` ...

The engine never reads a wall clock: every call takes an explicit ``now``
(epoch seconds, UTC). Use ``app.fixtures`` for fixture loading.
"""

from . import evaluate as _evaluate
from . import explain as _explain
from . import fog as _fog
from . import next_service as _next_service
from . import platform as _platform
from . import risk as _risk
from . import stats as _stats
from . import time as _time
from . import types as _types
from .evaluate import *
from .explain import *
from .fog import *
from .next_service import *
from .platform import *
from .risk import *
from .stats import *
from .time import *
from .types import *

__all__ = [  # noqa: PLE0604 - composed from the submodule __all__ lists
    *_types.__all__,
    *_stats.__all__,
    *_time.__all__,
    *_platform.__all__,
    *_fog.__all__,
    *_risk.__all__,
    *_next_service.__all__,
    *_explain.__all__,
    *_evaluate.__all__,
]
