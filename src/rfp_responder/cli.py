"""`rfp` command line interface."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import typer
from rich.console import Console
from rich.table import Table

from .evaluation import evaluate_run, load_gold, make_judge, report_markdown
from .knowledge import KnowledgeIndex
from .models import ComplianceStatus
from .parsing import parse_rfp
from .pipeline import respond as run_pipeline
from .providers import RecordingProvider, get_provider
from .trace import load_trace, render_mermaid, render_timeline

app = typer.Typer(
    add_completion=False,
    no_args_is_help=True,
    help="Multi-agent RFP responder (lead agent + research/writer helpers).",
)
console = Console()

_STYLE = {
    ComplianceStatus.COMPLY: "green",
    ComplianceStatus.PARTIAL: "yellow",
    ComplianceStatus.NON_COMPLY: "red",
    ComplianceStatus.NO_EVIDENCE: "magenta",
}


@app.command()
def parse(
    rfp: Path = typer.Argument(..., exists=True, help="RFP file (.md, .pdf, .docx)"),
    as_json: bool = typer.Option(False, "--json", help="Print JSON"),
) -> None:
    """Parse an RFP into sections and MUST/SHOULD requirements."""
    doc = parse_rfp(rfp)
    if as_json:
        print(json.dumps(doc.model_dump(mode="json"), indent=2))
        return
    table = Table(title=doc.title)
    for col in ("Section", "ID", "Priority", "Requirement"):
        table.add_column(col)
    for s in doc.answerable_sections:
        for r in s.requirements:
            table.add_row(s.title, r.id, r.priority.value.upper(), r.text)
    console.print(table)
    must = sum(r.priority.value == "must" for r in doc.requirements)
    console.print(f"{len(doc.requirements)} requirements ({must} MUST)")


@app.command()
def search(
    query: str, kb: Path = typer.Option(Path("knowledge"), help="Knowledge base folder"), k: int = 5
) -> None:
    """Search the knowledge base (BM25) the way a writer agent does."""
    index = KnowledgeIndex.from_dir(kb)
    for ev in index.search(query, k=k):
        console.print(f"[bold]{ev.chunk_id}[/bold] ({ev.source_type}, score {ev.score:.2f})")
        console.print(f"  {ev.text[:200]}")


@app.command()
def respond(
    rfp: Path = typer.Argument(..., exists=True, help="RFP file (.md, .pdf, .docx)"),
    kb: Path = typer.Option(Path("knowledge"), help="Knowledge base folder"),
    out: Path = typer.Option(None, help="Output folder (default: out/<rfp name>)"),
    provider: str = typer.Option(
        None,
        help="openai | mistral | anthropic | stub | replay (default: $LLM_PROVIDER, else openai)",
    ),
    model: str = typer.Option(None, help="Model name override"),
    max_concurrency: int = typer.Option(4, help="Writers running at once"),
    max_revisions: int = typer.Option(2, help="Critique/revise rounds before the lead gives up"),
    judge: str = typer.Option(
        None,
        help="Reviewer support check: lexical | llm "
        "(default: lexical for stub, llm for live providers)",
    ),
    record: Path = typer.Option(None, help="Record live LLM responses to this JSONL cassette"),
    stub_latency: float = typer.Option(1.0, help="Simulated stub latency scale (0 = instant)"),
    timeline: bool = typer.Option(True, help="Print the agent timeline"),
) -> None:
    """Run the full multi-agent flow and write response.md, the matrix CSV and a trace."""
    llm = get_provider(provider, model, stub_latency=stub_latency)
    if record:
        llm = RecordingProvider(llm, record)
    out = out or Path("out") / rfp.stem
    console.print(f"Provider: [bold]{llm.name}[/bold] ({llm.model})")
    art = asyncio.run(
        run_pipeline(
            rfp,
            kb,
            llm,
            out,
            max_concurrency=max_concurrency,
            max_revisions=max_revisions,
            judge=judge,
        )
    )
    resp = art.result.response

    table = Table(title="Compliance matrix")
    for col in ("ID", "Priority", "Status", "Evidence"):
        table.add_column(col)
    for row in resp.matrix:
        table.add_row(
            row.requirement_id,
            row.priority.value.upper(),
            f"[{_STYLE[row.status]}]{row.status.label}[/]",
            ", ".join(row.citations) or "-",
        )
    console.print(table)
    for r in resp.rounds:
        console.print(
            f"Review round {r.round}: issues {r.issues_by_kind or 'none'}; "
            f"sent back {r.sent_back or 'none'}"
        )
    if timeline:
        console.print(render_timeline(art.tracer.events), markup=False, highlight=False)
    for name, path in art.paths.items():
        console.print(f"{name:>9}: {path}")


@app.command()
def trace(
    path: Path = typer.Argument(..., exists=True, help="trace.jsonl from a run"),
    mermaid: bool = typer.Option(False, help="Print a Mermaid gantt chart instead"),
    width: int = 60,
) -> None:
    """Render a run trace as a timeline."""
    events = load_trace(path)
    print(render_mermaid(events) if mermaid else render_timeline(events, width=width))


@app.command("eval")
def eval_cmd(
    rfps: list[Path] = typer.Argument(None, help="RFP files (default: every file in rfps/)"),
    kb: Path = typer.Option(Path("knowledge"), help="Knowledge base folder"),
    gold: Path = typer.Option(Path("evals/gold"), help="Folder of hand-labelled statuses"),
    provider: str = typer.Option(None, help="Provider for the agents (default: $LLM_PROVIDER)"),
    model: str = typer.Option(None),
    judge: str = typer.Option("stub", help="Citation judge: stub (offline) | llm"),
    report: Path = typer.Option(Path("evals/results/latest.md"), help="Markdown report path"),
    min_coverage: float = typer.Option(0.85),
    min_must_coverage: float = typer.Option(0.9),
    min_precision: float = typer.Option(0.9),
    max_unsupported: float = typer.Option(0.05),
    max_false_compliance: int = typer.Option(0),
) -> None:
    """Run every sample RFP end to end and score the result. Exits 1 below thresholds."""
    files = rfps or sorted(
        p for p in Path("rfps").iterdir() if p.suffix.lower() in {".md", ".pdf", ".docx"}
    )
    llm = get_provider(provider, model, stub_latency=0.0)
    index = KnowledgeIndex.from_dir(kb)
    judge_fn = make_judge(judge, llm)

    async def run_all():
        rows = []
        for f in files:
            art = await run_pipeline(f, index, llm, Path("out") / f.stem)
            rows.append(
                (f.stem, await evaluate_run(art.result, index, judge_fn, load_gold(gold, f)))
            )
        return rows

    rows = asyncio.run(run_all())
    md = report_markdown(rows, llm.name, judge)
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(md, encoding="utf-8")
    report.with_suffix(".json").write_text(
        json.dumps({name: m.model_dump() for name, m in rows}, indent=2), encoding="utf-8"
    )
    print(md)

    failures = []
    for name, m in rows:
        if m.requirement_coverage < min_coverage:
            failures.append(f"{name}: coverage {m.requirement_coverage:.0%} < {min_coverage:.0%}")
        if m.must_coverage < min_must_coverage:
            failures.append(
                f"{name}: MUST coverage {m.must_coverage:.0%} < {min_must_coverage:.0%}"
            )
        if m.citation_precision < min_precision:
            failures.append(
                f"{name}: citation precision {m.citation_precision:.0%} < {min_precision:.0%}"
            )
        if m.unsupported_claim_rate > max_unsupported:
            failures.append(
                f"{name}: unsupported claims {m.unsupported_claim_rate:.0%} > {max_unsupported:.0%}"
            )
        if m.false_compliance is not None and m.false_compliance > max_false_compliance:
            failures.append(f"{name}: {m.false_compliance} false 'Comply' statuses")
    if failures:
        for f in failures:
            console.print(f"[red]FAIL[/red] {f}")
        raise typer.Exit(1)
    console.print(f"[green]PASS[/green] all thresholds met. Report: {report}")


if __name__ == "__main__":  # pragma: no cover
    app()
