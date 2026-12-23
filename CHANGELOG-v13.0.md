# Ilmova v13.0: administration centre, A4 exams, PDF library, philosophy AI

Everything is additive. No route, table, column, account, course, exercise, video, document or SVT tool was removed.
Database migration 26 adds new tables and defaulted columns. It runs only after an automatic, verified backup. Migrations 24–26
now add their columns first (`migrations.COLUMNS`), so a very old database (schema v3) upgrades cleanly; this was tested on a
copy of the real production backup.

## Roles and security
- 6 roles: Super administrateur, Administrateur, Enseignant, Élève, Éditeur de contenu, Modérateur. Each has an explicit list of
  permissions (`backend/permissions.py`). Per-user grants and revocations. Every admin route checks its permission on the server.
- Suspension (logs the user out at once and blocks login), CSV export of users (no hashes or tokens), activity per user.
- Publication approval: editors and teachers without `content.publish` send content for review.
- Security route inventory extended: every new public route is listed and tested (`tests/test_security.py`).

## Admin centre (new pages, all under /admin)
- **Vue d’ensemble**: real counts, top content, storage, health checks. **Statistiques**: date range, daily and monthly charts,
  top lessons / PDFs / videos / exercises, exam performance, subject popularity, CSV export per section. Only recorded events,
  never generated numbers. Views before v13 were not recorded, so history starts at the upgrade.
- **Signalements** (moderation queue), **Rôles & permissions** matrix.
- **Bibliothèque PDF**: multiple upload, covers generated from page 1, visibility (public / members / staff), language, replace with
  version history and restore, view and download counters. Max size and default visibility come from Paramètres.
- **Examens A4**: designer that renders a Moroccan-BAC-style paper (header table, parts, exercises, documents, points), with
  three outputs: sujet, corrigé détaillé, barème. AI draft generation, JSON import, revisions, duplicate, publish into Espace BAC.
- **Leçons longues (IA)**: plan first, then section-by-section generation, editing, a consistency check, and assembly into a lesson.
- **Centre IA**: feature switches, daily quotas per role, tutor personality, editable prompts, request log. Keys stay server-side.
- **Paramètres du site**: logo, favicon, home banner, featured content, footer, contact, social links, platform settings
  (default visibility, PDF download allowed, view statistics on/off, data retention, max PDF size).
- **Matières & filières** (levels, subjects, units, order), **Philosophie** admin, **Content Studio** (all content in one list
  with its real status and a link to the right editor).
- Curriculum: preview, A4 print, duplicate and move for lessons.

## Students
- **PDF reader** `/app/lecteur/:id`: page navigation, zoom, fit, fullscreen, search inside the PDF, bookmarks, resume where you
  stopped, swipe on mobile. Download only if the admin allows it.
- **Recherche** across lessons, PDFs, videos, exercises, exams and terms. **Ma bibliothèque**: saved items and reading progress.
- Save and Report buttons on lessons, videos and PDFs.
- **Examens** `/app/examens`: A4 papers with simulation timer; the correction unlocks after handing in.
  The Espace BAC exam room shows the A4 paper when an exam was designed in v13.
- Print views `/imprimer/examen/:id?mode=sujet|corrige|bareme` and `/imprimer/lecon/:id` (A4, browser "Save as PDF").

## Philosophy (2BAC, Arabic first)
- Detects the 7 question types (rule-based, no AI needed), with the method for each.
- Tutor, correction against a rubric (an estimate, clearly not an official grade), training, timed simulation,
  philosophers, comparison, dictionary, concept map, methods.
- Seed: 26 philosophers, 35 concepts, 7 methods, 1 rubric. Only well-established positions; no invented quotations.
  Every seeded entry is marked « à valider » until a teacher reviews it.

## Fixes found while testing
- Analytics crashed (400) as soon as one exam attempt existed. Fixed, with a regression test.
- **Math subscripts were rendered full size everywhere** (C6H12O6 instead of C₆H₁₂O₆): the KaTeX CSS (0.19) did not match the
  KaTeX used by rehype-katex (0.16). `package.json` now forces one KaTeX version (`overrides`).
- Printed A4 pages had dark margins in dark mode. Fixed in the print CSS.
- Unwired switches (AI translation/flashcards, several platform settings) were removed instead of being left as fake toggles.
