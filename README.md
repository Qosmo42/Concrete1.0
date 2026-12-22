# TNPSC Master

A free, offline study app for **TNPSC Group 1 / 2 / 4**, built from Tamil Nadu Samacheer Kalvi textbooks (Classes 6–12). It runs on phones and laptops as an installable web app (PWA).

* No login, no server, no paid service, no usage limits.
* All study data (progress, answers, bookmarks, revision deck, your imports and fixes) stays in the browser's IndexedDB.
* Hosting is a folder of static files: GitHub Pages, Cloudflare Pages, Vercel Hobby, or your own laptop.

## What's inside

| | |
|---|---|
| Lessons | 736 chapters from 47 textbooks, split into short study cards |
| Blocks | concept cards, amber "Do you know?" / நூல் வெளி boxes, sortable tables, bilingual glossaries, history timelines, aptitude formula sheet |
| Questions | book-back MCQs, fill-in, true/false, match and short-answer prompts, plus questions built from lesson sentences (answer = that sentence) and unlimited calculated aptitude questions |
| Tagging | TNPSC unit (General Tamil A/B/C, General English, Units 1–10), class, term, subject, exam level (G1/G2/G4), priority (core / extra / omit) using your syllabus sheets |

Answer sources are always labelled: **Textbook key** (printed in Class 11–12 History), **From lesson text**, **Calculated**, **Likely answer** (supported by the lesson; confirm once and it is saved), **No key** (tap the right option to save your own).

## Screens

1. **Home** – time-of-day greeting in English and Tamil, streak and daily-goal ring, search launcher, continue card, 3D section tiles (Library, Quiz, Mock test, Revise, Table Hub, Aptitude, Formula sheet, Current events, Import, Settings), study-by-paper tiles with progress rings, today's plan.
2. **Library** – Paper → Unit (folding sections with progress) → Class → lesson, with Part A/B/C, class, block-type and priority filters.
3. **Lesson Player** – opens with a "Chapter at a glance" card; swipe up for the next card (3D flip up), swipe down for the previous one (3D flip down), or use Back/Next (3D page turn). Each card has a **Simple** view (one-line gist, numbered points, highlighted key words, words to know with Tamil meaning, things to remember) and a **Book** view with the exact textbook words. Quick-check MCQs every few cards; bookmark; ✎ Edit to fix any card.
4. **Table Hub** – every table, searchable and sortable; "Quiz me from this table" (match-the-following, flashcards).
5. **Quiz Arena** – mock tests in the 100 / 75 / 25 split (20–200 questions, timed), unit practice, chapter quizzes, aptitude drill, retry missed.
6. **Import & Train Studio** – paste/upload `.md .txt .csv .json .html`, preview the separated blocks, edit, save to your library.
7. **Revise** – spaced repetition of missed questions, bookmarked cards and tables.
8. **Settings & Backup** – light / dark / auto theme, your name, lesson style, daily goal, exam level, language paper, EN / தமிழ் / side-by-side interface, download all books for offline, back up / restore, reset.

## Folder structure

```
tnpsc-master/
├── index.html
├── vite.config.ts            PWA manifest + service worker (offline)
├── public/
│   ├── icons/
│   └── data/
│       ├── catalog.json      all chapter metadata (loaded at start)
│       ├── tables.json       index for Table Hub
│       └── books/<id>.json   one file per textbook (loaded on demand, cached)
├── src/
│   ├── lib/
│   │   ├── types.ts          content + user-state schema
│   │   ├── db.ts             IndexedDB stores, backup/restore
│   │   ├── data.ts           catalog/book loading, edits, answer status
│   │   ├── quiz.ts           pools, mock-test builder, table quizzes
│   │   ├── aptitude.ts       calculated aptitude questions
│   │   ├── srs.ts            spaced repetition
│   │   ├── search.ts         launcher ranking
│   │   └── parser/           Import Studio parser + Tamil repair (+ tests)
│   ├── components/           cards, table view, question card, layout
│   ├── screens/              Home, Library, Lesson, Tables, Quiz, Revise, Studio, More
│   └── seed/starter.ts       formula sheet, Current Events page, notebook links
└── pipeline/                 Python: PDFs -> public/data (+ tests)
```

### Content schema (TypeScript, `src/lib/types.ts`)

```ts
ChapterMeta { id, bookId, class, term, subject, area, tnpsc: 'GT'|'GE'|'U1'…'U10',
              part: 'A'|'B'|'C'|null, priority: 'core'|'extra'|'low', levels: ('G1'|'G2'|'G4')[],
              title, num, genre, unitTitle, pages, counts, heads, terms, kw, sourceRef? }
Block = concept {heading,text} | box {kind,heading,text} | table {heading,columns,rows}
      | glossary {pairs:{en,ta}[]} | timeline {events:{y,label,text}[]} | formula {items:{name,tex}[]}
Question { id, kind: 'mcq'|'fill'|'tf'|'qa'|'match', q, options?, answer?, answerSource?,
           suggested?, evidence?, source: 'book'|'generated'|'user'|'aptitude' }
```

## Run it on your laptop

Needs [Node.js 18+](https://nodejs.org) (free).

```bash
npm install
npm run dev        # http://localhost:5173  (live development)
npm test           # parser + aptitude tests
npm run build      # production files in dist/
npx vite preview   # serve dist/ at http://localhost:4173
```

## Put it online for free (works on your phone)

**GitHub Pages (recommended)**
1. Create a free GitHub account and a new repository, e.g. `tnpsc-master`.
2. Upload this folder (or `git push`). The included workflow `.github/workflows/deploy.yml` builds it.
3. Repository → Settings → Pages → Source: **GitHub Actions**.
4. After about two minutes your app is at `https://<username>.github.io/tnpsc-master/`.

**Cloudflare Pages / Vercel Hobby** – import the repository; build command `npm run build`, output folder `dist`.

**No account at all** – run `npm run build`, then copy `dist/` anywhere and serve it with `npx serve dist` (on the same Wi-Fi your phone can open `http://<laptop-ip>:3000`).

## Install on phone and laptop

* **Android (Chrome):** open the site → ⋮ menu → *Install app* / *Add to Home screen*.
* **iPhone (Safari):** open the site → Share → *Add to Home Screen*.
* **Laptop (Chrome / Edge):** click the install icon in the address bar.
* Then open **Settings → Download all books** once (about 20 MB) to study fully offline.

**Moving progress between devices:** Settings → *Back up now* → send the file to the other device (WhatsApp to yourself, Drive, Bluetooth, USB) → *Restore*. The QR button opens the app link on your phone.

## Rebuilding the content from PDFs (optional)

Only needed if you add new textbooks. Requires Python 3.10+, `pip install pymupdf`, and `tesseract` (for scanned books).

```bash
cd pipeline
export TNPSC_PDFS=/path/to/textbook/pdfs TNPSC_WORK=work
python manifest.py                 # list + de-duplicate books
./ocr.sh <book-id> <file.pdf>      # only for scanned (image-only) books
python extract.py                  # column-aware text extraction
python tables.py                   # ruled tables (slow: ~0.3 s/page)
python segment.py                  # chapters -> blocks, questions, tags
python build_data.py               # writes ../public/data
python -m unittest discover -s tests
```

## Known limits

* Text is extracted automatically. Some Tamil words in Classes 9–12 keep stray spaces or doubled letters, and the two scanned Geography books (Class 11 and 12) come from OCR. Fix any card with ✎ Edit; fixes are kept on your device and in backups.
* The textbooks print answer keys only in Class 11–12 History, so many book-back MCQs show a *likely* answer or none.
* Unit 2 (Current Events) is not in any textbook — add monthly notes through Import Studio.
* The interface switches between English and Tamil; lesson text is shown in the language the book was printed in.
