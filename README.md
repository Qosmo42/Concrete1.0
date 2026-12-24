# NCERT Doubt Solver + Diagnostic Quiz

A curriculum-grounded AI study co-pilot for Indian school students. A student picks a chapter and
asks a doubt in **English, Hinglish or Hindi**. The answer comes **only from the NCERT textbook
chapter**, with section and page citations. If the chapter doesn't cover the question, the app
politely refuses instead of guessing. The student then takes a 5-question quiz on that concept,
and the app tracks which NCERT sections they are weak in and which pages to re-read.

Built for CBSE Class 10 Science, *Life Processes*; more chapters can be added with one catalog
entry and one command.

**Author:** Kashish ([@kranaskt21-hash](https://github.com/kranaskt21-hash))

---

## Results

Measured with `python scripts/evaluate.py` on 28 labelled questions and 22 cache test pairs
(full report: [data/eval/results/latest.md](data/eval/results/latest.md)).

| Metric | Result |
|---|---|
| **Off-syllabus questions refused** | **10/10**, including 4/4 from *other biology chapters* (the hardest case) |
| Retrieval hit rate (right NCERT section in top 5) | 18/18, including 6/6 Hinglish/Hindi |
| Correct answer-or-refuse decisions | 28/28 |
| Answers citing the expected section | 18/18 |
| Answer latency | 4.8 s mean, 9.2 s p95 · refusals 0.7 s mean |
| Cost per answer | 2.3 API calls, ~2,600 tokens |
| Repeated question (re-typed) | served from cache in **11 ms with 0 API calls** (5/5) |
| Similar-question cache | 5/10 paraphrases reused, **0/12 near-misses wrongly reused** |
| Quiz generation | 6/6 complete quizzes (2 easy / 2 medium / 1 hard), ~10 s each |
| Answer checker on planted bad MCQs | 21/21 correct keep/reject decisions |
| Offline tests | 113 (no API key needed) |

## What a student sees

1. **Sidebar**: type a name (no password), pick Class → Subject → Chapter.
2. **Ask a Doubt**: *"photosynthesis kaise hota hai?"* gets an answer in Hinglish with
   `[1] Section 5.2.1 Autotrophic Nutrition, pp. 81-82` and the exact textbook passages used.
   *"What is Ohm's law?"* gets *"This isn't covered in this chapter (Life Processes)..."*
3. **Quiz**: 5 MCQs on that concept, then the score, correct answers with explanations, and
   *"Re-read Section 5.2.1 Autotrophic Nutrition (pp. 81-84): you got 2/5 right."*
4. **My Progress**: accuracy per NCERT section (with the 60% "weak" line), scores over time,
   one section's accuracy over time, and the full history as tables.

## Architecture

```mermaid
flowchart TB
    subgraph OFFLINE["Offline: scripts/ingest.py, once per chapter"]
        PDF["NCERT chapter PDF"] --> PARSE["PyMuPDF parser<br/>headers, page numbers,<br/>headings, drop caps"]
        PARSE --> CHUNK["Section-aware chunker<br/>5.1, 5.2.1 ... then 450-600 tokens"]
        CHUNK --> BM25I[("BM25 index")]
        CHUNK --> EMB["Gemini embeddings"] --> VEC[("FAISS vector index")]
    end

    subgraph ONLINE["Online: one doubt"]
        Q["Student question<br/>English / Hinglish / Hindi"] --> EXACT{"Exact cache hit?"}
        EXACT -- yes --> SHOW
        EXACT -- no --> LANG{"Hinglish or Hindi?"}
        LANG -- yes --> RW["Gemini rewrites it as an<br/>English search query"] --> HY
        LANG -- no --> HY["Hybrid search<br/>BM25 + vectors, fused with RRF"]
        BM25I -.-> HY
        VEC -.-> HY
        HY --> CONF{"Best cosine >= 0.61?"}
        CONF -- no --> REF1["Refusal, layer 1<br/>no LLM call"] --> SHOW
        CONF -- yes --> SIM{"Similar question cached?<br/>cosine >= 0.85 AND<br/>same rare terms"}
        SIM -- yes --> SHOW
        SIM -- no --> GEN["Gemini answers ONLY from<br/>numbered sources"]
        GEN --> L2{"Do the sources answer it?"}
        L2 -- no --> REF2["Refusal, layer 2"] --> SHOW
        L2 -- yes --> CITE["Citations rebuilt from chunk metadata<br/>section + page, never from model text"] --> SHOW["Answer + citations"]
    end

    subgraph QUIZ["Quiz and diagnosis"]
        SHOW --> MCQ["Gemini writes 8 MCQs from the same chunks"]
        MCQ --> VAL["pydantic validation<br/>4 distinct options, one answer,<br/>no giveaways"]
        VAL --> VER["Blind verifier: a second Gemini call<br/>marks every correct option"]
        VER --> PICK["Keep 2 easy / 2 medium / 1 hard,<br/>shuffle answer positions"]
        PICK --> GRADE["Grade against the key<br/>stored server-side"]
        GRADE --> DIAG["Accuracy per NCERT section<br/>below 60% = weak + pages to re-read"]
    end

    DB[("SQLite<br/>students, quizzes, answers,<br/>answer cache, request log")]
    SHOW -.-> DB
    GRADE -.-> DB
    DIAG -.-> DB
```

## Design decisions (and why)

**Retrieval**
- **Chunk by NCERT section first, then by size.** Every chunk belongs to exactly one section
  (e.g. 5.2.1), so citations and weak-topic diagnosis can name the section and pages to re-read.
  Long sections are split into 450-600 token pieces with a 60-token overlap.
- **Hybrid search (BM25 + vectors) fused with Reciprocal Rank Fusion.** BM25 nails exact terms
  ("nephron", "ATP"); embeddings catch paraphrases ("how do plants make food"). RRF combines the
  two *rankings*, so scores on different scales never have to be compared.
- **The refusal threshold was measured, not guessed.** `scripts/calibrate.py` runs labelled
  questions through retrieval: in-chapter questions scored 0.64-0.74 cosine, off-syllabus ones
  0.46-0.59, so the cut-off is 0.61. Cosine is used rather than the RRF score because it is
  absolute: RRF always ranks *something* first, even for "What is the capital of France?".
- **Hinglish/Hindi: rewrite the query, not the answer.** The NCERT text is English, so a Hinglish
  question is rewritten into an English search query by a fast model, and the answer is written
  back in the student's own style. English questions skip the rewrite and save about a second.

**Answering**
- **Two refusal layers.** Layer 1 (retrieval confidence) stops most off-topic questions without
  any LLM call (0.7 s). Layer 2 (the prompt rule "if the sources don't contain it, say so")
  catches anything that slips through. Each layer was tested on its own.
- **The model cites by number; the app writes the citation.** Gemini only returns `[1]`, `[2]`;
  section titles and page numbers come from chunk metadata, and invalid markers are dropped, so a
  citation can never point at a page that doesn't exist.
- **Fixed refusal text** in English, Hinglish and Hindi: free, and it can't leak an answer.
- **Model chosen by benchmark:** `gemini-3.5-flash-lite` answered as well as larger models on
  this grounded task, in 2-4 s instead of 11-18 s.

**Quiz**
- **Over-generate, validate, verify, select.** 8 questions are generated for 5 slots. pydantic
  rejects malformed ones: not 4 distinct options, "all of the above", the answer given away in
  the question, or the correct option much longer than the others. A *blind* verifier, which
  never sees the answer key, marks every option it finds correct, and a question survives only if
  that set is exactly the intended answer, which catches questions with two right answers.
- **Retries regenerate only what's missing**, with the rejection reasons as feedback (max 2).

**Diagnosis and storage**
- **The answer key stays on the server.** Quizzes are saved when generated and graded from
  SQLite, so a student can't submit their own "correct answers"; a double submit counts once.
- **Weak = below 60% on the last 10 answers in a section**, so a student who improves stops
  being labelled weak. Fewer than 3 answers are flagged "based on few questions so far".

**Caching and cost**
- **Exact cache** on the normalised question ("WHAT IS ATP??" = "What is ATP?"): 11 ms, no API call.
- **Similar-question cache with two checks.** On labelled pairs, paraphrases scored as low as
  0.82 cosine while near-misses ("Amoeba vs Paramoecium") reached 0.83, so no single threshold
  was safe. An answer is reused only if cosine >= 0.85 **and** both questions contain the same
  rare textbook terms (words found in at most 2 chunks: xylem, phloem, bile...). A wrong reused
  answer is worse than a miss: 0/12 near-misses reused, at the cost of reusing half the paraphrases.
- **Cache entries are tied to the index version and the answer model + prompts**, so re-indexing
  a chapter or editing a prompt can never serve a stale answer.
- **Every request is logged** (latency, API calls, tokens, cache status) in SQLite;
  `scripts/usage_report.py` reports mean/p50/p95 and the cache hit rate.

## Setup

Requires Python 3.11+ and a Google Gemini API key ([aistudio.google.com/apikey](https://aistudio.google.com/apikey)).

```bash
git clone https://github.com/kranaskt21-hash/ncert-doubt-solver.git
cd ncert-doubt-solver
python -m venv .venv
.venv\Scripts\activate            # Windows   (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env            # macOS/Linux: cp .env.example .env    then set GEMINI_API_KEY
```

The NCERT PDF is not included (copyright). Download *Science, Class 10, Chapter 5 Life Processes*
(`jesc105.pdf`) from <https://ncert.nic.in/textbook.php> and save it as
`data/pdfs/life_processes.pdf`.

```bash
python scripts/ingest.py --chapter cbse10_science_life_processes --dry-run   # check the sections
python scripts/ingest.py --chapter cbse10_science_life_processes             # build the indexes
streamlit run streamlit_app.py                                               # http://localhost:8501
```

### Command-line tools

```bash
python scripts/ask.py "photosynthesis kaise hota hai?"        # grounded answer + citations + cost
python scripts/search.py "What is Ohm's law?"                 # retrieval only, with confidence
python scripts/quiz.py "What does bile do?" --student Asha    # take a quiz in the terminal
python scripts/calibrate.py                                   # choose the refusal threshold from data
python scripts/evaluate.py                                    # all metrics above (~5 min)
python scripts/usage_report.py                                # latency, tokens, cache hit rate
python -m pytest -q                                           # 113 offline tests
```

### Adding a chapter

1. Put the PDF in `data/pdfs/` and add one entry to `data/catalog.json`
   (key, class, subject, chapter number and title, file name).
2. Run `python scripts/ingest.py --chapter <key> --dry-run` to check the section split, then
   again without `--dry-run` to build its indexes. It appears in the sidebar automatically.
3. Write a few labelled questions for it (same format as `data/eval/questions.json`) and run
   `scripts/calibrate.py --file <that file>` and `scripts/evaluate.py --questions <that file>`.

## Configuration

All settings live in `.env` (see [.env.example](.env.example)): model names (answer, rewrite,
verifier, embeddings), top-k, refusal threshold, rewrite mode (`auto` / `always` / `never`),
chunk sizes and cache settings. No API key or model name is hard-coded.

## Project structure

```
ncert-doubt-solver/
├── app/
│   ├── pdf_parser.py      PDF -> clean lines (headers, page numbers, overprinted headings)
│   ├── chunker.py         section detection + size-based chunking with metadata
│   ├── indexer.py         BM25 + FAISS indexes, saved atomically per chapter
│   ├── retriever.py       query rewrite, hybrid search, RRF, confidence
│   ├── answer.py          grounded answer, citations, two refusal layers
│   ├── quiz.py            MCQ generation, validation, blind verifier, selection
│   ├── diagnosis.py       grading, accuracy per section, weak topics, progress
│   ├── cache.py           exact + similar-question answer cache
│   ├── telemetry.py       request and LLM-call logging, summaries
│   ├── pipeline.py        ask() and quiz_for(): cache + logging around the above
│   ├── db.py              SQLite schema and queries
│   ├── llm.py             Gemini client: retries, timeouts, JSON output, usage
│   ├── prompts.py         every prompt in one place
│   ├── charts.py          progress charts (Altair)
│   └── schemas.py, config.py, catalog.py, language.py, text_utils.py
├── ui/                    Streamlit pages: ask.py, quiz.py, progress.py, common.py (sidebar)
├── scripts/               ingest, search, ask, quiz, calibrate, evaluate, usage_report
├── data/
│   ├── catalog.json       the chapters the app knows
│   ├── eval/              labelled questions, cache pairs, latest results
│   └── pdfs/, indexes/    local only (not in git)
├── tests/                 113 offline tests (synthetic NCERT-style PDF, fake embeddings)
├── streamlit_app.py       navigation + sidebar
└── requirements.txt, .env.example, pyproject.toml
```

## Testing

The test suite needs no API key. It builds a synthetic NCERT-style PDF that reproduces the
layout quirks found in the real book (page offsets, overprinted headings, drop caps, vertical
labels, question boxes), uses a hashed bag-of-words "embedding", and replaces Gemini with stubs.
So the tests check the system's own logic: parsing, retrieval, citation handling, both refusal
layers, MCQ validation and verifier rules, grading, the cache's safety rules, logging, and the
Streamlit pages (run headless).

## Limitations

- **One chapter so far**, and text only: diagrams, tables and figure captions are not understood.
- **Small evaluation set** (28 questions, 22 cache pairs). The closest off-syllabus question
  scored 0.59 against a 0.61 threshold, so the safety margin is thin; more labelled questions
  would make the threshold more reliable.
- **Hinglish detection** uses a word list; unusual phrasings can be treated as English (BM25 and
  embeddings often still work, and `QUERY_REWRITE=always` lets the model decide instead).
- **Answer faithfulness** is enforced by prompt rules and spot checks, not by an automatic check
  on every answer (the MCQ verifier idea could be reused for that).
- **The similar-question cache reuses only about half of paraphrases**, by design (precision first).
- **Name-only login**: fine for a demo, not for real student data.
- **Latency depends on Gemini** (answers 2-9 s). The embeddings API reports no token counts, so
  embedding calls are logged with latency only.

## Future scope

- **More chapters and subjects**: the catalog, per-chapter indexes and evaluation files already
  support this; next would be a cross-chapter mode that says *which* chapter covers a question.
- **Voice input**: speech-to-text for Hindi and English doubts, since typing Hinglish is slow for
  many students.
- **Teacher dashboard**: class-wide weak sections, the most-asked doubts (already logged), and
  refused questions, to spot gaps in teaching or in the content.
- **Adaptive difficulty**: choose the next quiz's difficulty mix and sections from the student's
  accuracy history (more easy questions on weak sections, harder ones on strong sections).
- **Spaced repetition** of weak sections, diagram understanding with a multimodal model, and an
  automatic faithfulness check on every answer.
- **Real accounts** (school login) before storing data about actual students.

## Author

**Kashish**: design, implementation and evaluation · GitHub [@kranaskt21-hash](https://github.com/kranaskt21-hash)

NCERT textbook content belongs to NCERT and is not included in this repository.
