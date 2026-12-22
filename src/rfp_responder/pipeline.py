"""One-call entry point used by the CLI, the eval and the tests."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from pathlib import Path

from .agents import LeadAgent
from .knowledge import KnowledgeIndex
from .models import RunResult
from .parsing import parse_rfp
from .providers import Provider
from .render import write_outputs
from .trace import Tracer, render_mermaid


@dataclass
class RunArtifacts:
    result: RunResult
    tracer: Tracer
    paths: dict[str, Path]


async def respond(
    rfp_path: str | Path,
    kb: KnowledgeIndex | str | Path,
    provider: Provider,
    out_dir: str | Path | None = None,
    *,
    max_concurrency: int = 4,
    max_revisions: int = 2,
    judge: str | None = None,
    retries: int = 2,
    backoff_s: float = 0.5,
) -> RunArtifacts:
    index = kb if isinstance(kb, KnowledgeIndex) else KnowledgeIndex.from_dir(kb)
    rfp = parse_rfp(rfp_path)
    run_id = uuid.uuid4().hex[:12]
    trace_path = Path(out_dir) / "trace.jsonl" if out_dir else None
    tracer = Tracer(run_id, trace_path)
    tracer.event(
        "lead",
        "rfp_parsed",
        path=str(rfp_path),
        sections=len(rfp.sections),
        requirements=len(rfp.requirements),
        must=sum(r.priority.value == "must" for r in rfp.requirements),
    )
    lead = LeadAgent(
        provider,
        index,
        tracer,
        max_concurrency=max_concurrency,
        max_revisions=max_revisions,
        judge=judge,
        retries=retries,
        backoff_s=backoff_s,
    )
    result = await lead.run(rfp)
    paths: dict[str, Path] = {}
    if out_dir:
        paths = write_outputs(result.response, out_dir)
        paths["trace"] = trace_path  # type: ignore[assignment]
        timeline = Path(out_dir) / "timeline.md"
        timeline.write_text(f"```mermaid\n{render_mermaid(tracer.events)}\n```\n", encoding="utf-8")
        paths["timeline"] = timeline
    return RunArtifacts(result=result, tracer=tracer, paths=paths)
