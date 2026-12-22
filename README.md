# 🧭 Pathwise

**Every path, before you take it.**

**Live demo: https://pathwise-puce.vercel.app**

Pathwise helps Indian students after Class 10 and 12 choose a career with the full picture: how many years it takes,
what it costs, which entrance exams stand in the way, what it pays, and what the Plan B is if an exam doesn't work out.

## What it does
- **2-minute quiz:** stream, 12 interest cards (the RIASEC career-interest model), budget, study length, government vs
  private, location, and how you feel about tough exams.
- **Explainable matches:** every recommendation shows its score breakdown (interest, budget, exams, time, job type, location).
- **The whole road:** for each of 46 careers, the cheapest or fastest route from your stream, drawn as a metro line.
- **Plan B:** "If NEET doesn't work out" lists the closest careers still open to you.
- **Compare:** any two careers side by side; the better value in each row is highlighted.
- **What if…?** change budget, years, exams or job type on the results page and watch matches move (▲▼).
- **👍 / 👎 learning:** rate a few matches and the ranking adapts to you, learned on your own device.
- **Share:** a link for parents, a WhatsApp-ready image of your top 3, or a printable one-page **report for parents** (save as PDF).
- **English · हिंदी · ਪੰਜਾਬੀ** interface.
- **Works offline and installs like an app** (PWA): after one visit it opens with no internet.
- **🌌 Career Galaxy:** all 46 careers on one star-map; similar careers sit together, colours are career families found by k-means.
- **📈 Salary growth:** years 0–10 for every career, with the range shown as a band.
- **✨ Describe yourself (free, on-device AI):** write about yourself in English, Hinglish, Hindi or Punjabi. A small language model running *in your browser* plus a 4-language keyword engine turn it into a profile; Pathwise's own recommender ranks careers. Nothing you write leaves your phone.
- **💬 Ask Pathwise (free):** ask about fees, salary, exams, years or Plan B in any of those languages; answers are built only from Pathwise's checked data, and it says so when a question (colleges, cut-offs) isn't covered.
- If a Claude API key with credit is configured, both features upgrade to Claude automatically and fall back to the free engine if it's unavailable.

## How it works (the technical part)
| Concept | Where | What it does |
|---|---|---|
| Weighted directed graph | `js/graph.js` | Streams → courses/exams → careers, 46 careers and 65 steps |
| Dijkstra's shortest path | `shortestPath()` | Cheapest (₹) or fastest (years) route to any career |
| Breadth-first search | `reachableCareers()` | Plan B (search again with an exam blocked) and "keeps doors open" |
| Vector similarity | `js/recommend.js` | Student and careers as 6-D RIASEC vectors, compared with centred cosine similarity |
| Hybrid, explainable recommender | `scoreCareer()` | Interest similarity + constraint fits from the graph, with a per-factor breakdown |
| TF-IDF + feature engineering | `js/ml.js`, `js/galaxy.js` | Each career → 121 numbers: interests, word weights from its description, money and time |
| PCA (power iteration) | `pca()` | Projects 121 dimensions onto a 2-D map for the Career Galaxy |
| k-means++ + silhouette score | `kmeans()`, `silhouette()` | Finds career families; the number of families is chosen by silhouette score |
| Growth model | `js/salary.js` | Fits a yearly growth rate to two sourced points (start, ~5 years), projects to year 10 with slowing growth |
| On-device sentence embeddings | `js/local-ai.js` | all-MiniLM-L6-v2 (23 MB, quantised) via Transformers.js in the browser; cosine similarity between the student's clauses and example sentences per interest |
| Rule-based NLU (4 languages) | `js/understand.js` | Clause splitting, negation scope, keyword lexicons in English/Hinglish/Hindi/Punjabi, slot filling (stream, budget, exams…) |
| Intent detection + templated answers | `js/answer.js` | Alias + TF-IDF retrieval, intent rules, answers filled from the graph and data (no hallucination possible) |
| Rocchio relevance feedback | `js/feedback.js` | 👍/👎 moves the student's interest vector towards/away from rated careers |
| Online LMS (Widrow–Hoff) | `lmsStep()` | Learns the student's factor weights from their ratings, normalised to sum to 1 |
| Precomputation | `scripts/build-galaxy.js` | PCA + k-means run once at build time (~200 ms → 0 ms in the browser); a test fails if the saved file goes stale |
| Service worker (PWA) | `sw.js` | Network-first with cache fallback, so it's fresh online and works offline |
| LLM structured output | `api/ask.js` | Claude turns free text (any language) into the quiz profile via a JSON schema; ranking stays in our code |
| Retrieval-augmented generation | `api/ask.js` | Retrieves the most relevant career fact sheets, and Claude answers only from them |

## Run locally
No build step and no dependencies.

```bash
python3 -m http.server 5174
```
(The on-device model is fetched from a CDN the first time "Describe yourself" is used.)

Then open http://localhost:5174.

## Tests
```bash
npm install
npm test
```
The AI tests use a fake API client, so they run without a key and cost nothing.

After changing `js/data.js`, rebuild the Galaxy: `npm run build:galaxy`.

## AI features
Free by default: both AI features run on the visitor's device. Optionally, Claude can be switched on for richer answers: see [docs/AI-SETUP.md](docs/AI-SETUP.md).

## Data
`js/data.js` holds every career, course and exam. Costs and salaries are **ranges** compiled from public sources
(official exam bodies, NIRF institute reports, government pay scales and salary aggregators), listed on each career
page. Figures are indicative; always confirm fees and eligibility on the official website.

## Roadmap
- ~~Phase 2: Career Galaxy, salary-growth curves, AI "describe yourself", Ask Pathwise chat~~ ✅
- ~~Phase 3a: on-device AI, 👍/👎 learning, what-if, share image, parent report, Hindi/Punjabi, offline PWA~~ ✅
- **Next:** anonymous usage insights and a real-user launch.

## Deploy
Import the GitHub repo in Vercel (framework preset "Other", no build command). The pages are static; `api/ask.js` runs as a serverless function. Every push deploys.
