# Tax Desk

A desk that answers from EY Canada's public guide *Managing your personal taxes 2026-27: A Canadian perspective*, checks the guide's Budget 2026 pages, or declines.

Live: https://ey-tax-desk-demo.vercel.app

## The finding

The guide went to press on November 5, 2026, the day Budget 2026 was tabled. EY put the budget measures in a feature chapter (pages 8 to 12) and says they are not worked into the chapters. Each budget item points to a chapter, but none of the 216 pages after the feature mention Budget 2026 (checked by `pipeline/extract.py` over every page). So the chapter clause and the budget clause can both be right for different tax years. Example: the instalment threshold is $3,000 on page 202, and page 12 says Budget 2026 proposes $7,500 from 2028.

A search that pastes the top passages into a model misses this. With 3 passages pasted, the budget page reaches 2 of the 5 recorded questions (8 passages: 3 of 5). A budget check on the same 3 passages finds the matching budget item for all 5. The page computes these live; `tests/engine.test.ts` pins them.

## What is real and what is written for the page

- **Real:** every clause shown is EY's text and page image, unaltered, from the public PDF, with its page number. `pipeline/resolve.py` fails the build if any quoted clause is not in the guide word for word (36 quotes).
- **Real:** search (BM25 over 380 passages from 24 of the guide's 228 pages), the budget check (12 items matched by their own words) and the cite-or-decline bar run in the browser. No AI model and no server.
- **Written for this page:** the six questions and their short per-year answers, in `pipeline/desk.json`. They were not checked by a tax professional.
- **Limits:** word search misses synonyms, so it declines some fair questions. It reads 24 pages, not the whole guide and not EY Tax Alert 2026 No. 48. Budget items are proposals, not law. Footnotes are shown on the pages but not searched.

Not tax advice. Not affiliated with or endorsed by EY. The guide PDF is not in this repo; get it from EY: https://www.ey.com/content/dam/ey-unified-site/ey-com/en-ca/insights/tax/managing-your-personal-taxes/documents/ey-managing-your-personal-taxes-2026-27-canada.pdf

## Run it

```
npm install
python pipeline/extract.py path/to/ey-managing-your-personal-taxes-2026-27-canada.pdf   # needs PyMuPDF and Pillow
python pipeline/resolve.py
npm test
npm run dev
```

- `pipeline/extract.py`: passages, sentence boxes and page images for the pages the desk reads.
- `pipeline/desk.json`: the 12 budget items (quotes, start year, the chapter clause each changes) and the recorded questions.
- `src/engine.ts`: search, budget check, cite or decline, and the tax-year rule.
- `src/main.ts`: the page.
