# Ilmova v12.0 — complete platform audit (multi-subject everywhere, Espace BAC exam room)

Everything is additive. No route, table, column, account, course, exercise, video, SVT laboratory, 3D model or experiment
was removed. Old URLs keep working. Database migration 25 adds one table and four nullable/defaulted columns, and runs only
after an automatic, verified backup (`database/backups/<db>-before-v25-<time>.db`).

## Espace BAC
- Universal exam library: subject, branch (defaults to mine), year, session (normale / rattrapage), type (national,
  regional + academy, examen blanc, entraînement), chapter, official only. Grouped by year, with my last result on each card.
- **Exam room** `/app/bac/examen/:id`: instructions, hosted PDF viewer, countdown from the official duration (or a stopwatch),
  navigation between the parts of the paper with their points, answer editor per part, autosave every 15 s plus a warning
  before leaving, submit, correction unlocked only after submitting, self-marking with the official scale, and « Faire relire par le tuteur ».
- **Mes résultats** `/app/bac/resultats`: exams done, average, time spent, per subject, every attempt.
- Admin/professor archive form: subject, branch, type, region, official duration and the parts editor. Professors default
  to their own subject and cannot publish in another one.
- Existing SVT exams are untouched: they show up as « national », with no parts (one answer marked out of 20) until edited.

## Dashboard (real data only)
`/app` now shows, from `GET /api/me/dashboard`: progress per subject of my branch, lessons to continue, homework to hand in,
upcoming and live classes, teacher announcements, latest conversations and notifications, chapters to rework (from my QCM),
recent activity, new exams/videos/documents in my subjects, and the days left before the BAC. Every empty block says what is
missing and where to fix it. No demo numbers.

## Navigation and subject awareness
- SVT-only tools (Laboratoire SVT, 3D models, manipulations, protocols, raisonnement, analyse de documents, analyse guidée,
  Outils BAC) only appear when SVT is the current subject. They are also grouped in a new « Outils SVT » section on the SVT
  page. Nothing was deleted: opening one of their URLs from another subject still works and keeps its tab visible.
- Subject picker under the logo in the sidebar.
- Universal sections renamed: Vidéothèque, Bibliothèque, Examens BAC, plus new **Classes virtuelles** (`/app/classes-virtuelles`:
  every live class of all my classes, live / upcoming / past, filter by subject).
- Subject-aware pages: dictionary, bibliothèque (documents), notebook, bookmarks (sci-items), resource map, class progress
  (only the class subject's chapters), revision plan (only my branch's subjects), QCM links from Espace BAC (`?matiere=`).
- Daily challenge label made honest: questions from all subjects.

## Calls
No code change was needed: the existing WebRTC implementation was verified for real with two Chrome browsers (direct, and
relay-only through a real coturn server using the admin TURN settings). See the report.

## API
New: `GET /api/me/dashboard`, `GET /api/live-sessions`, `GET /api/bac-exams/<id>`, `POST /api/bac-exams/<id>/attempts`,
`GET /api/exam-attempts`, `GET/PATCH /api/exam-attempts/<id>`, `POST /api/exam-attempts/<id>/submit`, `POST /api/exam-attempts/<id>/score`.
New filters: `?subject=` on notes, sci-items, library documents, resource map; `exam_type` and `session` on `/api/bac-exams`.
Fix: revision plan generation on a database without the subject catalogue falls back to the whole programme (as before v11).

## Tests
271 backend tests pass (5 new in `tests/test_v12_platform.py`). oxlint: 0 errors. Vite build OK.
