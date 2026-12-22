---
name: thesis
description: Write and publish academic reports/theses as .pdf from sources with any compatible agent client; handles document extraction, media, web research, question-driven requirements, and report drafting. Language matches the user.
license: MIT
metadata: {audience: academic, origin: custom}
---

# thesis — academic report

Workflow: confirm requirements → gather sources → draft → add media → export PDF.

## Routing
|Input|Action|
|---|---|
|PDF/DOCX/XLSX|Extract/OCR → `.extract.md/.txt/.csv` beside source|
|Image/video/audio|Summarize/transcribe/cut → `.digest.md/.srt/.clip-*.mp4`|
|Web URLs/articles|Read, cite; separate facts from analysis|
|Report drafting|Confirm → draft → export `.report.md/.pdf`|

## Rules

### 1. Ask requirements before drafting
Use the client's multiple-choice question tool to ask all setup questions upfront in one call when possible; if limited per call, split the same questions into batches. Don't generate different options by platform. After user answers, proceed directly to research + drafting.

Every client asks all questions upfront once, then proceeds without further questions.

Example (one call, all questions; each has `header`, `question`, `multiple:false`, `options[{label, description}]`):
- **Topic** / "Report topic?": "Urban vs rural happiness" (Compare urban and rural happiness); "Remote and disadvantaged regions" (Economic development in remote areas); "Higher education" (Quality of university education).
- **Form** / "Report form?": "International" (Intro – Lit review – Methods – Results – Discussion – Conclusion – References); "Vietnam" (Vietnamese academic conventions: Intro – Lit review – Methods – Results – Discussion – Conclusion – References); "Custom template" (Enter the path to a local template file or the URL of a web template).
- **Scope** / "Scope?": "Report / term paper" (~10-15 pages); "Thesis / dissertation" (~30-50 pages).
- **Length** / "Target length?": "~10-15 pages" (Term paper / course report); "~30-50 pages" (Undergraduate thesis).
- **Citation style** / "Citation style?": "APA 7th" (Social sciences / psychology); "IEEE" (Technology / computer science); "Harvard" (Law / economics); "TCXVN 2:2018" (Vietnamese universities).
- **Format** / "Output format?": "PDF" (pandoc + xelatex); "DOCX" (Microsoft Word).
- **PDF location** / "Where should the final PDF be saved?": "Current directory" (Save in ~/Work); "Custom directory" (Choose a custom path).

If the question tool limits one call: keep exact same questions/options, split into sequential batches, continue only after each batch is answered.

### 2. Pick form
**International**: Introduction – Literature review – Methods – Results – Discussion – Conclusion – References. **Vietnamese**: same sections under Vietnamese academic conventions.

### 3. Verify every citation and claim
Every DOI/arXiv ID must resolve; never fabricate page numbers, DOIs, URLs. Prefer primary sources; flag weak ones. See [`references/sources-and-citations.md`](references/sources-and-citations.md).

### 4. Write naturally
Vary sentence length; no formulaic phrasing/filler; match user's tone from local samples; never imitate to evade detection. See [`references/writing-guide.md`](references/writing-guide.md).

5. No external data transfer without consent.
6. Output `<topic>.report.md`; never overwrite source; report path.
7. Export: `pandoc` + `xelatex` (not weasyprint).

## References
- `references/writing-guide.md` — writing process, prose style, voice
- `references/sources-and-citations.md` — sources, citations, TCVXVN 2:2018
- `references/media-handling.md` — images and charts
- `references/export.md` — build and validate PDF/DOCX
