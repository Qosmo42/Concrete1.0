# A1 — Problem & Scope Spec

**Problem statement (plain language, no technology names):**
When someone asks a question that should be answered from a body of documents,
a naive "find similar text" lookup either misses the exact thing they meant or
pulls in text that only looks similar. Exact identifiers (error codes, part
numbers, names), rare terms, and questions phrased differently from the
source all defeat a single-similarity search. The result: wrong answers, or
answers with no way to check where they came from.

**Target user:**
A developer or analyst who must get answers grounded in a specific document
corpus (support runbooks, product docs, code, policy) and needs to trust the
answer enough to cite it. Today they either read everything themselves or get
an ungrounded answer from a chat model that may hallucinate.

**Reference scenario (one, start to finish):**
An operator ingests 200 pages of internal support runbooks. Later, a user asks:
"What does error code TS-999 mean during deployment?" The system retrieves the
chunk containing the literal "TS-999" (exact match the semantic search alone
would miss) plus semantically related deployment chunks, reorders them by true
relevance, and returns an answer that cites the specific runbook chunks it used.
The user can open the citations and verify.

**Success (one observable sentence):**
Given a corpus of ingested documents and a natural-language question, the
system returns an answer with inline citations to the retrieved chunks, where
the correct chunk appears in the top-5 for at least 90% of a frozen 40-query
golden set, at p95 latency under 4s and under $0.01 LLM cost per query on the
local backend.

**Non-goals (required):**
- This project does NOT build a chat UI, streaming, or a web frontend (API only).
- It does NOT build multi-agent orchestration or tool-calling loops (Project 2).
- It does NOT build the general evaluation/observability framework (Project 3);
  it builds a project-local eval harness that Project 3 later generalizes.
- It does NOT fine-tune any model.
- It does NOT support multi-tenant SaaS, horizontal sharding, or >1M-vector scale.
- It does NOT train or host the embedding model beyond running a pre-built one.

**Constraints:**
- Time budget: ~1 focused build cycle; design phase <= ~15% of it (this A1-A7).
- Money budget: $0 cloud spend for the default dev path (local llama.cpp +
  local vector store in Docker); cloud endpoints optional via `.env` for demos.
- Hardware: one laptop (CPU-only inference acceptable; GPU optional).
- Known skill gaps: owner is fast at theory, weaker at sustained implementation;
  mitigated by milestone-sized steps that each end green.
- Stack defaults (from owner profile): Python 3.12+, FastAPI, Pydantic v2,
  pytest, ruff, mypy strict, `make check` as the single verification command.
