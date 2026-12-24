"""Deccan Enterprise HR Assistant — CrewAI Edition."""

import os

# CrewAI's built-in usage telemetry is separate from AMP tracing and from this
# application's local tracer. Disable it before any submodule can import CrewAI.
os.environ["CREWAI_DISABLE_TELEMETRY"] = "true"

__version__ = "0.1.0"
