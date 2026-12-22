# rfp-multi-agent-responder

[![CI](https://github.com/hansaleem1/rfp-multi-agent-responder/actions/workflows/ci.yml/badge.svg)](https://github.com/hansaleem1/rfp-multi-agent-responder/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.11%2B-blue)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

A multi-agent research and RFP responder for pre-sales and Solutions Architect work.
A **lead agent** parses an RFP into requirements, plans the response and hands each
section to **writer agents**. The writers research a local knowledge base and draft
answers in which every sentence cites a source chunk. The lead then **reviews** the drafts
for unsupported claims, missing requirements and contradictions, **sends weak sections
back**, and assembles the final response: an executive summary, the sections, a
compliance matrix with a status per requirement, and a source list.

It runs with OpenAI (default), Mistral or Anthropic, and also **fully offline with no
API key** through a deterministic stub provider that drives exactly the same multi-agent
flow. Tests and the eval run offline in CI.

> All content is fictional. **Nimbus Compute** (a GPU cloud and inference platform),
> **Harbourline Bank** and the **Department for Regional Services** were invented for
> this demo. No real company, customer or confidential material is used.

## The problem

Answering an RFP is mostly evidence work. A bid team has to find the right fact for each
of dozens of MUST/SHOULD requirements, phrase it, and be able to show where it came from.
The expensive failures are not bad prose but **claims the vendor cannot back up**:
a stale SLA copied from a two-year-old answer, a certification that is only "planned",
a requirement nobody answered. A single LLM call writes fluent text and makes exactly those
mistakes. This project splits the work the way a real bid team does (a bid manager who
owns the matrix, writers who own sections) and makes the bid manager check every claim
against its source before anything reaches the customer.

## Architecture

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Lead as Lead agent (orchestrator)
    participant W as Writer agents (one per section, N in parallel)
    participant KB as Knowledge index (BM25 over knowledge/)
    participant Rev as Checker (inside the lead)

    User->>Lead: rfp respond rfps/bank.md
    Lead->>Lead: Parse RFP into sections + MUST/SHOULD requirements
    Lead->>Lead: Plan: guidance + search queries per requirement (LLM)
    par bounded concurrency (asyncio.Semaphore)
        Lead->>W: SectionTask(requirements, queries, guidance)
        W->>KB: search(query) per requirement
        KB-->>W: Evidence chunks with IDs
        W->>W: Draft answers, one cited sentence per claim (LLM)
        W-->>Lead: SectionDraft(answers, stances, citations)
    end
    loop up to --max-revisions rounds
        Lead->>Rev: review every draft + cross-section consistency
        Rev-->>Lead: SectionReview(issues)
        alt section has issues
            Lead->>W: SectionTask(revision n, feedback, excluded stale chunks)
            W-->>Lead: revised SectionDraft
        end
    end
    Lead->>Lead: Drop claims that still fail, set status per requirement
    Lead->>Lead: Executive summary (LLM), re-checked against sources
    Lead-->>User: response.md, compliance_matrix.csv, response.json, trace.jsonl
```

### Roles

| Agent | Owns | Uses the LLM for | Deterministic parts |
|---|---|---|---|
| **Lead** ([`agents/lead.py`](src/rfp_responder/agents/lead.py)) | The plan, the matrix, the final document | Planning search queries and guidance; the executive summary | RFP parsing, dispatch, revision policy, status rules, assembly |
| **Writer** ([`agents/writer.py`](src/rfp_responder/agents/writer.py)) | One RFP section | Drafting answers with a stance and citations | Retrieval: runs the lead's queries against the index |
| **Checker** ([`agents/reviewer.py`](src/rfp_responder/agents/reviewer.py)) | Quality gate, run by the lead | Optional: judging paraphrased claims (live mode only) | Citation existence, lexical support, coverage, numeric consistency |

Writers never talk to each other. Every hand-off goes through the lead as a typed
[pydantic](src/rfp_responder/models.py) message: `Plan` → `SectionTask` → `SectionDraft` →
`SectionReview` → `FinalResponse`. That makes each step loggable, testable and replayable.

### The critique and revise loop

After the first drafts come back, the lead reviews every section. The checker raises
one issue per problem:

| Issue | Meaning |
|---|---|
| `uncited` | A sentence has no citation. |
| `unknown_citation` | A cited chunk ID does not exist (a hallucinated source). |
| `unsupported` | The cited chunk does not support the sentence (numbers must match exactly). |
| `uncovered` | The writer claims compliance but no statement is supported. |
| `missing_requirement` | A requirement in the section was not answered at all. |
| `inconsistent` | A figure (SLA %, RPO, RTO, notification hours, P1 response, retention) differs across the response. The statement citing the less authoritative source is flagged. |

Sections with issues go back to their writer with the issue list as feedback. For
`inconsistent` issues the lead also **excludes the offending chunk** from the writer's
next search, so a stale past response cannot come back. The loop stops when every section
passes or after `--max-revisions` rounds (default 2).

In the sample bank RFP the first drafts contain 10 issues across all five sections,
including a **99.9% availability figure copied from a 2024 past response** that
contradicts the current 99.95% SLA in the product docs. One revision round fixes all of
them.

### Failure handling

| Failure | What happens |
|---|---|
| Provider error, rate limit, network | Retried with exponential backoff (`retries=2`), every attempt in the trace. |
| Model returns invalid JSON or the wrong shape | Retried with the validation error appended to the prompt so the model can repair it. |
| Writer still fails, or exceeds `writer_timeout_s` | The section is marked failed; its requirements become **No evidence (SME review)** with the reason. Other sections continue. |
| A revision fails | The lead keeps the previous draft and handles its issues at assembly. |
| Planning fails | The lead falls back to searching with each requirement's own text. |
| Issues remain after the last round | The lead **drops** the failing sentences, downgrades the requirement's status if nothing supported is left, and lists every removal under *Open items for the bid team*. Unsupported text never reaches the customer silently. |
| Only a past response supports a "comply" | The status is capped at **Partial** with a note to confirm the fact is still current. |

### Retrieval

[`knowledge.py`](src/rfp_responder/knowledge.py) chunks each Markdown file in
`knowledge/` by `##` heading (IDs such as `sla-support#1`) and indexes them with BM25
(`rank-bm25`). Chunks carry an **authority**: product and security docs are 2, past
responses are 1 because they may be stale. BM25 needs no network and is deterministic,
which keeps the offline eval reproducible.

### Observability

Each run writes `trace.jsonl`: one event per dispatch, retrieval, LLM call (latency,
tokens), review, revision request and failure, with spans for timing. `rfp trace` turns
it into a timeline, here showing four writers in parallel (`--max-concurrency 4`), the
fifth section waiting for a free slot, then the revision round:

```text
span                       0 ms                                                    629 ms
lead: run                  |############################################################|
lead: plan                 |#############                                               |
writer:S2: draft S2        |              #############                                 |
writer:S3: draft S3        |              #############                                 |
writer:S4: draft S4        |              ###################                           |
writer:S5: draft S5        |              ##############                                |
writer:S6: draft S6        |                           #######                          |
lead: review               |                                  #                         |
writer:S2: draft S2 r1     |                                  ###########               |
writer:S3: draft S3 r1     |                                  ###############           |
writer:S4: draft S4 r1     |                                  ###################       |
writer:S5: draft S5 r1     |                                  ###############           |
writer:S6: draft S6 r1     |                                             ##########     |
lead: review               |                                                       #    |
lead: assemble             |                                                       #### |
```

(Research spans removed for brevity. `rfp trace --mermaid` prints the same data as a
Mermaid gantt chart, and each run also saves it as `timeline.md`.)

## Quickstart

```bash
git clone https://github.com/hansaleem1/rfp-multi-agent-responder.git
cd rfp-multi-agent-responder
python3.11 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
```

Offline (no key needed):

```bash
export LLM_PROVIDER=stub
rfp parse rfps/harbourline-bank-private-llm-rfp.md      # sections and requirements
rfp respond rfps/harbourline-bank-private-llm-rfp.md    # full multi-agent run -> out/
rfp trace out/harbourline-bank-private-llm-rfp/trace.jsonl
rfp eval                                                # score both sample RFPs
pytest -q
```

With a live model:

```bash
pip install -e ".[openai]"        # or .[mistral], .[anthropic], .[all]
export LLM_PROVIDER=openai        # openai | mistral | anthropic
export OPENAI_API_KEY=...         # see .env.example
rfp respond rfps/regional-services-data-platform-rfi.md --record cassettes/rfi.jsonl
rfp eval --judge llm
```

If the selected provider has no API key, the CLI says so and falls back to the stub
(set `RFP_STRICT_PROVIDER=1` to make that an error). `--record` saves live responses to a
cassette that `LLM_PROVIDER=replay RFP_REPLAY_FILE=...` replays offline. RFPs can be
Markdown, PDF or DOCX.

Useful options: `--max-concurrency`, `--max-revisions`, `--judge lexical|llm`,
`--model`, `--stub-latency 0`.

## Sample output

Full outputs for both sample RFPs are in [`examples/`](examples/). An excerpt of
[the bank response](examples/harbourline-bank-private-llm-rfp/response.md):

> **Executive summary.** Nimbus Compute responds to 23 requirements in "Harbourline Bank
> plc: Request for Proposal for a Private LLM Hosting Platform". We comply with 21,
> partially comply with 1, do not comply with 1, and 0 need confirmation from a
> subject-matter expert. 14 of 14 mandatory requirements are fully met.

| ID | Priority | Requirement | Status | Evidence |
|---|---|---|---|---|
| HB-DEP-01 | MUST | The supplier must provide dedicated, single-tenant GPU capacity that is not shared with o… | ✅ Comply | [1] |
| HB-DEP-04 | SHOULD | The supplier should offer an option to deploy the platform on-premises in the Bank's own … | ❌ Does not comply | [8] |
| HB-SEC-02 | MUST | The Bank must be able to manage its own encryption keys. | ✅ Comply | [12] |
| HB-SEC-05 | MUST | The platform must support single sign-on and role-based access control. | ✅ Comply | [15] [16] |
| HB-CMP-02 | MUST | Production inference endpoints must carry a monthly availability SLA of at least 99.9%. | ✅ Comply | [18] |
| HB-CMP-06 | SHOULD | The supplier should hold ISO/IEC 42001 certification for its AI management system. | 🟡 Partial | [22] |

> **HB-CMP-02 (MUST): ✅ Comply.** *Production inference endpoints must carry a monthly
> availability SLA of at least 99.9%.*
>
> Dedicated inference endpoints and dedicated GPU clusters carry a 99.95% monthly
> availability SLA. [18]
>
> **HB-CMP-06 (SHOULD): 🟡 Partial.** *The supplier should hold ISO/IEC 42001
> certification for its AI management system.*
>
> An ISO/IEC 42001 certification audit for the AI management system is planned for 2027. [22]
>
> 18. `sla-support#1`: Service levels and support, "Availability SLA" (`knowledge/product/sla-support.md`, product)

The response also contains *Open items for the bid team* (every gap, partial and removed
claim) and a *Review rounds* table:

| Round | Issues found | Sections sent back |
|---|---|---|
| 0 | inconsistent: 1, missing_requirement: 1, uncited: 5, uncovered: 1, unsupported: 2 | S2, S3, S4, S5, S6 |
| 1 | none | – |

## Evaluation

`rfp eval` runs every RFP in `rfps/` end to end and scores the final response
([`evaluation.py`](src/rfp_responder/evaluation.py)). It exits non-zero below the
thresholds, so CI fails if the pipeline regresses.

| Metric | Definition |
|---|---|
| Requirement coverage | Share of requirements with at least one statement the judge accepts as supported. |
| MUST coverage | The same, for MUST requirements only. |
| Citation precision | Share of (statement, cited chunk) pairs where the judge says the chunk supports the statement. |
| Unsupported-claim rate | Share of final statements (including summary highlights) with no supporting citation. |
| Status accuracy | Agreement of each requirement's status with a hand-labelled gold set in [`evals/gold/`](evals/gold/). |
| False compliance | Requirements marked **Comply** that the gold set says are partial, not met or unknown. The most expensive bid error; the CI threshold is 0. |
| First-draft unsupported | The unsupported-claim rate of the writers' first drafts, before the lead's review. Shows what the critique loop removes. |

The **judge** is separate from the checker used inside the run. Offline it is a strict
lexical entailment check (numbers must match, negations must agree, higher overlap
threshold than the checker). With `--judge llm` a live model judges each pair.

Results, offline (stub agents, stub judge), from [`evals/results/latest.md`](evals/results/latest.md):

| RFP | Reqs | Coverage | MUST coverage | Citation precision | Unsupported claims | Status accuracy | False compliance | First-draft unsupported | Revision rounds |
|---|---|---|---|---|---|---|---|---|---|
| harbourline-bank-private-llm-rfp | 23 | 100% | 100% | 100% | 0% | 100% | 0 | 20% | 1 |
| regional-services-data-platform-rfi | 13 | 100% | 100% | 100% | 0% | 92% | 0 | 33% | 1 |

The one disagreement is instructive: for **RS-COM-03** (social value commitments) the only
evidence is a past response saying an internship offer was *specific to another contract*.
The gold label is "no evidence"; the system says **Partial** because the lead caps
past-response-only answers at Partial and flags them for confirmation. It did not claim
compliance, which is the failure that matters.

**How to read these numbers.** Offline, both the writers and the judge are lexical, and
the stub writer copies evidence sentences verbatim, so citation precision is close to 100%
by construction. The offline eval is a **regression test of the orchestration** (does
every requirement get a status, does the loop remove injected errors, does the lead refuse
to claim compliance it cannot support), not a measure of writing quality. The numbers that
measure quality come from `rfp eval --judge llm` with a live provider, where writers
paraphrase and can hallucinate. I have not committed live-model results.

### What the offline stub does

[`providers/stub.py`](src/rfp_responder/providers/stub.py) reads the structured payload
each agent sends (requirements, evidence chunks, feedback) instead of the prompt. It picks
the evidence sentences that best cover each requirement, cites their chunks, and infers a
stance from phrases such as "does not currently offer" or "planned for". On first drafts
it **deliberately makes the mistakes real models make**: an uncited marketing sentence in
every section, a wrong citation in every second section, a skipped requirement in every
third, and it will echo a figure quoted in the requirement even from a stale past
response. Revisions do not inject flaws, so the loop converges. Everything is a pure
function of its input, so runs are reproducible.

## Project layout

```text
src/rfp_responder/
  agents/lead.py        orchestrator: plan, dispatch, review loop, assembly
  agents/writer.py      helper: retrieval + drafting for one section
  agents/reviewer.py    checker: citations, support, coverage, consistency
  agents/common.py      LLM call wrapper: retries, JSON repair, tracing
  providers/            openai, mistral, anthropic, stub, record/replay
  parsing.py            Markdown / PDF / DOCX -> sections + requirements
  knowledge.py          chunking + BM25 index
  models.py             typed messages between agents
  trace.py              JSONL trace, ASCII and Mermaid timelines
  render.py             response.md, compliance_matrix.csv, response.json
  evaluation.py         metrics and report
  cli.py                `rfp` command
knowledge/              fictional Nimbus Compute knowledge base
rfps/                   two sample RFPs (bank RFP, public-sector RFI)
evals/gold/             hand-labelled expected status per requirement
examples/               generated responses, matrices and traces
tests/                  offline pytest suite (45 tests)
```

## Limitations

- **Offline quality is not live quality.** The stub is extractive and lexical; see
  *How to read these numbers*. Live runs need a key and have not been benchmarked here.
- **Lexical support checking** misses paraphrases. Live runs escalate failed lexical
  checks to an LLM judge, which costs calls and inherits that model's errors.
- **Consistency checks** cover a fixed list of numeric facts (SLA, RPO, RTO, notification
  time, P1 response, retention). Contradictions in prose ("UK only" vs "EU regions") are
  not detected.
- **Rule-based parsing** expects headings and requirement IDs or MUST/SHOULD language.
  Tables in PDFs, scanned documents and requirements split across pages need more work.
- **BM25 only.** There is no embedding retriever; synonyms with no shared words (for
  example "BYOK" vs "customer-managed keys") can be missed.
- **Small, synthetic dataset.** Two RFPs and 36 labelled requirements are enough to show
  the method, not to make statistical claims.
- Retries are in-process; there is no persistent job queue or resumable run.

## Licence

[MIT](LICENSE)
