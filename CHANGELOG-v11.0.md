# Ilmova v11.0 — SVT AI becomes a 5-subject BAC platform

Built on top of v10.3 (same code base, same database, same deployment). Nothing was removed.

## Brand
- New name **Ilmova** (ʿilm + nova), Arabic إلموفا, tagline « Le Bac, en pleine lumière. ».
- New logo, favicon, PWA icons (192/512/maskable/apple), manifest with shortcuts, inline splash screen,
  indigo/violet/saffron palette (dark and light), Space Grotesk titles. All "SVT AI" UI text replaced.
- Site settings still equal to the old v10 defaults are switched to the new ones by migration 24;
  anything an admin customised is kept.
- Kept on purpose: database file name `svt_ai.db`, `svtai.*` browser storage keys, the `X-SVT-Request`
  header, and the "App SVT AI" session label (changing it would log out installed apps).

## Subjects and branches
- 5 subjects: SVT, Mathématiques, Physique-Chimie, Anglais, Philosophie (`subject` table, editable by admins).
- 9 BAC branches (SM-A, SM-B, PC, SVT, Agronomiques, Éco, Gestion comptable, Lettres, Sciences humaines)
  with their subjects. **This mapping is a starting point: check it against the official frameworks.**
- Units, chapters, BAC papers, documents, videos, classes and discussion rooms carry a subject; chapters
  and videos can be limited to branches. Every v10 item became SVT.
- Students choose their branch (at sign-up, on « Mes matières », or via `PATCH /api/me/branch`).
- New pages: **Mes matières** (hub) and one **dashboard per subject** (chapters with progress, weak
  chapters, videos, BAC papers, teachers with « Écrire », subject discussion space).
- Subject switcher on Programme, Cours, QCM, Exercices, Flashcards, Révisions, Progression, Archive BAC,
  Académie vidéo and the tutor. Old clients that send no subject get exactly the v10 SVT behaviour.

## Content (AI-written, unverified)
- Library v5 adds Maths (12 chapters), PC (16), Anglais (9), Philo (12): lessons with LaTeX, 125 questions,
  17 exercises, 53 FR/AR terms. All marked `origin=ai_draft`, `verified=false`, with the AI-draft banner.
  **A teacher of each subject must review them.** No BAC paper or official correction was generated.

## AI tutor
- Subject-aware system prompt (method per subject), automatic subject detection, new modes:
  résolution pas à pas, dissertation, traduction, grammaire. Answers no longer cut short
  (`AI_MAX_TOKENS`, default 3500, editable in admin). Strict rules: never invent sources, facts or exam corrections.
- Maths and formulas rendered with KaTeX everywhere Markdown is shown (lessons, tutor, class posts).

## Teachers
- Professors can be assigned subjects (admin « Matières & filières »). Assigned professors can create
  chapters, lessons, documents, videos and classes **only in their subjects**; unassigned ones keep v10 rights.
- Teacher dashboard « Mes matières »: what I published per subject, AI drafts to review.
- Professors can now create chapters (directive: teachers manage their own courses).

## Whiteboards
- 🧰 Subject kits: function plotter (safe parser, no eval), axes, variation table, fractions/integrals,
  geometry; force vectors, inclined plane, RC and RLC circuits, charge curve, waves, formulas; cell, DNA,
  Punnett square, functional diagram, pedigree; concept map, argument structure, comparison table,
  dissertation plan; sentence structure, tense timeline, vocabulary grid, correction and essay templates.
  Kits are ordinary strokes/shapes/texts: they sync live, export to PNG/PDF and undo like any drawing.
- ⛶ Presentation mode (full screen, discreet toolbar).

## Video academy
- Filters by subject, professor, difficulty (bases / BAC / approfondi) and « ma filière »;
  professors set subject, difficulty and branches when adding a video.

## Mobile API
- Bearer tokens: `POST /api/auth/token`, `DELETE /api/auth/token`, `GET/DELETE /api/auth/tokens`
  (hashed, 60 days, revoked with the session version). Cookie login unchanged.
- Full reference: `ilmova-api/API.md` (in the project files).

## Database
- Migration 24 (additive only: new tables `subject`, `bac_branch`, `api_token`, new nullable/defaulted
  columns). A verified backup is written to `database/backups/` before it runs. No user or data is deleted.

## Tests
- 266 backend tests pass (258 from v10.3, adapted where the brand or the library changed, + 8 new).
- Frontend: oxlint 0 errors, Vite build OK. Screenshots of 20 screens (desktop + phone).
