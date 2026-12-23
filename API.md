# Ilmova API reference (web platform v13)

Generated on 2026-12-15 from the real Flask routes of the v12 build (`app.url_map`), with the
contract details written by hand. Base URL = the site origin (e.g. `https://<your-domain>`); every
path below starts with `/api`. JSON in, JSON out (UTF-8). Errors: HTTP status + `{"error": "<French message>"}`.

Brand, colours and the short version of this contract: `/mnt/project-files/BRAND.md`.

## 1. Authentication

### Bearer token (recommended for the Android app)
```
POST /api/auth/token
{"username": "...", "password": "...", "device_name": "Pixel 8 · Ilmova Android", "code": "123456"?}
→ 201 {"token": "ilm_…", "token_type": "Bearer", "expires_at": "2027-02-12T…Z",
       "authenticated": true, "user": {...}, "permissions": [...], "modules_off": [...]}
→ 401 {"error": ...}                      wrong credentials (same lockout rules as the web login)
→ 401 {"mfa_required": true, ...}         account has 2FA: send again with "code" (TOTP or recovery code)
→ 403 {"error": ...}                      blocked account
```
- Then send `Authorization: Bearer <token>` on every request (REST and SSE). No cookie, no
  `X-SVT-Request` header needed. Do not send an `Origin` header.
- Lifetime 60 days. At most 10 live tokens per account (the oldest is revoked). Stored hashed (SHA-256).
- Revoked automatically on password change, "log out everywhere", account block (session version bump).
- `DELETE /api/auth/token` revokes the token used for the call. `GET /api/auth/tokens` lists the
  account's tokens `{tokens:[{id, device_name, created_at, last_used_at, expires_at, current}]}`;
  `DELETE /api/auth/tokens/<id>` revokes one.
- A request with an invalid/expired Bearer token is treated as anonymous (it never falls back to a cookie):
  protected routes answer 401.

### Session cookie (unchanged, used by the website)
`POST /api/auth/login {"username","password","remember":true}` → sets the session cookie.
Every unsafe request (POST/PUT/PATCH/DELETE) must carry `X-SVT-Request: 1`. 2FA: `POST /api/auth/2fa/login {"code"}`.

### Who am I
`GET /api/auth/me` → `{"authenticated": true, "user": {id, username, full_name, role, branch, subjects, photo_url, …},
"permissions": [...], "modules_off": [...]}` or `{"authenticated": false}`.
Roles: `student` < `professor` < `admin` < `super_admin`. `modules_off` = tools the admin switched off for this role
(hide them; the server answers 403 on their routes anyway).

## 2. Subjects and BAC branches (new in v11)

| Method & path | Auth | Notes |
|---|---|---|
| `GET /api/subjects[?branch=]` | public | `{subjects:[{slug,name,name_ar,short,color,icon,tagline,position,active,branches:[slug],chapter_count,lesson_count,video_count,question_count,exercise_count,in_my_branch}], branch}` |
| `GET /api/branches` | public | `{branches:[{slug,name,name_ar,track,subjects:[slug],position,active}]}` |
| `GET /api/subjects/<slug>` | public | `{subject:{…counts}, branch}` |
| `GET /api/subjects/<slug>/dashboard[?branch=]` | public (more when logged in) | `{subject, branch, branch_has_subject, chapters:[{id,title,title_ar,unit_id,unit,lessons,lessons_done,first_lesson_id,mastery:{percent,answered,correct}|null}], progress:{lessons_done,lessons_total,percent,quiz_answers,quiz_percent}|null, weak_chapters, videos, bac_exams, teachers:[{id,name,username,school,bio,photo_url,subjects}], space:{room_id,members,joined}|null, logged_in}` |
| `PATCH /api/me/branch {branch}` | login | `""` clears it. 400 on an unknown slug. |
| `GET /api/subjects/<slug>/teachers` | login | `{teachers:[…]}` |
| `POST /api/subjects/<slug>/contact {teacher_id}` | login | opens/reuses a private conversation → `{room, teacher}` |
| `POST /api/subjects/<slug>/space` | login | joins the subject discussion room → `{room}` |
| `POST /api/subjects/<slug>/space/leave` | login | `{ok:true}` |
| `GET /api/teacher/subjects` | professor | `{subjects:[{…subject, my_lessons, my_exercises, my_questions, my_videos, my_classes, to_review}], restricted}` |

Subject slugs: `svt`, `math`, `pc`, `anglais`, `philo`.
Branch slugs (editable by the admin, verify against the official frameworks): `sm-a`, `sm-b`, `pc`, `svt`, `sa`, `eco`, `sgc`, `lettres`, `sh`.

### Common filters (v11)
- `subject=<slug>` and `branch=<slug>` on: `/api/programme`, `/api/quiz`, `/api/exercises`, `/api/flashcards`,
  `/api/progress`, `/api/revisions`, `/api/lessons`, `/api/terms`, `/api/documents` (subject only), `/api/bac-exams`, `/api/videos`.
- `branch` defaults to the logged-in student's branch. `branch=me` (videos) = the user's branch explicitly.
- **Backward compatibility:** `/api/programme` without `subject` returns SVT only, exactly like v10.
  `/api/quiz` without `subject` keeps the v10 behaviour (daily challenge, weighted BAC exam for SVT).
- `/api/videos` extra filters: `teacher_id`, `difficulty` (1 bases, 2 BAC, 3 approfondi), `chapter_id`, `lesson_id`,
  `language`, `q`, `scope=mine`. Response: `{videos:[{id,title,provider,thumb,duration,duration_label,author,language,level,
  status,lesson,chapter,subject,branches,difficulty,teacher_id,progress,…}], chapters, teachers:[{id,name}], can_add, …}`.

## 3. Learning content (main student routes)
- `GET /api/programme?subject=&branch=` → `{subject, branch, units:[{id,slug,title,position,chapters:[{id,title,title_ar,lessons:[{id,title,completed,verified,origin}],question_count,exercise_count,…}]}], other_chapters}`
- `GET /api/lessons/<id>` → `{lesson:{…, content (Markdown with LaTeX $…$/$$…$$)}, documents, terms, completed, external_documents}`;
  `POST /api/lessons/<id>/complete`.
- `GET /api/chapters/<id>`, `GET /api/chapters/<id>/fiche` (revision sheet).
- `GET /api/quiz?subject=&chapter_id=&count=&mode=` → `{questions:[{id,chapter_id,chapter,kind,prompt,choices,…}]}`;
  `POST /api/quiz/submit {"answers":[{"question_id":1,"chosen":[0,2]}]}` → corrected results + score.
- `GET /api/exercises?subject=&chapter_id=`, `GET /api/exercises/<id>`, `POST /api/exercises/<id>/done`.
- `GET /api/flashcards?subject=&chapter_id=&limit=`, `POST /api/flashcards/<term_id>/review {"known":true}`.
- `GET /api/bac-exams?subject=&branch=&year=&official=1&chapter_id=` → archive of BAC papers **added by staff with their source**.
  Ilmova never generates exam papers or official corrections.
- `GET /api/documents/<id>/file[?download=1]` → the PDF.

**Content status flags:** every lesson/question/exercise carries `origin` (`ai_draft` = written by AI) and `verified`.
Show a "rédigé par IA, non vérifié" badge when `origin == "ai_draft" && !verified`. All maths/PC/anglais/philo content
shipped with v11 is `ai_draft`, unverified.

## 4. AI tutor
`POST /api/chat` (SSE response, `text/event-stream`, one JSON object per `data:` line)
```
{"message": "...", "mode": "simple|bac|detaille|etapes|darija|resume|analyse|correction|dissertation|traduction|grammaire",
 "history": [{"role":"user|assistant","content":"..."}], "subject": "math"?, "lesson_id": 12?, "attachments": [ids]?}
```
Events: `{"type":"subject","subject":"math"|null}` (chosen or detected), `{"type":"sources","sources":[{label,title,page,excerpt,verified,origin}],"sufficient":bool}`,
`{"type":"model","model":"…"}`, `{"type":"notice","message":"…"}`, `{"type":"fallback"}`, `{"type":"delta","text":"…"}` (append),
`{"type":"error","message":"…"}`, `{"type":"done"}`. Answers are Markdown with LaTeX (`$…$`, `$$…$$`).
`GET /api/chat/status` → `{configured, free_model_count, subjects:[{slug,label}], …}`. Attachments: `POST /api/chat/attachments` (multipart `file`).
API keys never leave the server; models and keys are configured by the admin.

## 5. Messaging (real time)
- `GET /api/messages/rooms` → conversation list (title, members with online status, last message, unread count).
- `POST /api/messages/rooms {"kind":"direct","user_id":N}` or `{"kind":"group","title":"…","member_ids":[…]}`.
- `GET /api/messages/rooms/<id>/messages[?before=<message_id>]` → history (paged).
- `POST /api/messages/rooms/<id>/messages` — JSON `{"body":"…","reply_to_id":N?}` or multipart (`body`, `file`: image, audio,
  PDF, .docx, max 15 MB). Body max 4000 chars.
- `POST /api/messages/rooms/<id>/read`, `POST …/typing`, `GET /api/messages/unread`, `GET /api/messages/search?q=`,
  `GET /api/messages/contacts` (who you may write to: privacy rules are enforced server side).
- **Stream:** `GET /api/messages/stream` (SSE). Each event has `id: <room_event>.<notification>` (send it back as
  `Last-Event-ID` or `?after=` to resume) and `data: {"type":"message|edit|delete|react|read|typing|room|…","room_id",
  "user_id","message_id","message"?}` or `{"type":"notification","notification":{…},"unread":N}`. Comment lines `: ping` every 15 s.
  The connection closes after a window; reconnect with the last id.

## 6. Video academy
`GET /api/videos` (filters above), `GET /api/videos/<id>` (full: description, media/subtitles URLs, source, licence, `downloadable`),
`GET /api/videos/continue` (resume list), `POST /api/videos/<id>/progress {"position": seconds, …}`,
`GET /api/videos/<id>/media[?quality=sd]` (uploaded files, supports Range), `GET /api/videos/<id>/subtitles/<lang>.vtt`,
`GET /api/videos/<id>/download` (only when the licence allows). Professors: `POST /api/videos` with `subject`, `difficulty`,
`branches` (list), `lesson_id`… — they can only publish in their subjects; their videos wait for admin review.

## 7. Whiteboards
`GET/POST /api/boards`, `GET /api/boards/<id>` (pages + ops), `POST /api/boards/<id>/ops {"page_id", "ops":[{"cid","kind":"stroke|shape|text|erase|undo|clear|move","data":{…}}]}` (≤100 per call),
`GET /api/boards/<id>/stream` (SSE live sync), `POST /api/boards/<id>/cursor`. Board space is 1600×1000.
Subject kits (function plots, circuits, cells, concept maps, grammar frames) are made of ordinary ops, so any client replays them.

## 8. Notifications & push
`GET /api/notifications`, `GET /api/notifications/unread`, `POST /api/notifications/<id>/read`, `POST /api/notifications/read-all`,
`GET/PUT /api/notifications/prefs`. Web push only (`/api/notifications/push/*`, VAPID); there is **no FCM endpoint yet** —
the Android app should poll `/api/notifications/unread` or keep `/api/messages/stream` open while in foreground.

## 9. Conventions
- Dates: ISO 8601 UTC strings. IDs: integers. Text: French by default, Arabic fields end in `_ar`.
- Rate limits answer 429 with a French message. Retry later; do not hammer.
- Files: multipart field `file`. Images are re-encoded server side; uploads are sniffed (extension is not trusted).
- Every route below that is not listed as public needs a logged-in user; the server checks permissions on every call.

## 9b. What changed in v12 (all additive: no v11 route was removed or renamed)
| Area | New / changed |
|---|---|
| Exam room | `GET /api/bac-exams/<id>`, `POST /api/bac-exams/<id>/attempts`, `GET/PATCH /api/exam-attempts/<id>`, `POST …/submit`, `POST …/score`, `GET /api/exam-attempts` |
| Exam library | `GET /api/bac-exams` gains `exam_type`, `session` filters and `my_attempt`, `exam_types`, `sessions`; each exam gains `exam_type`, `region`, `duration_min`, `parts` |
| Dashboard | `GET /api/me/dashboard` (real data only) |
| Virtual classes | `GET /api/live-sessions` (every live class of every class I belong to) |
| Subject filters | `?subject=` on `/api/notes`, `/api/sci-items`, `/api/library/documents`, `/api/resource-map`; `POST /api/plan/generate` accepts `{"subjects":[…]}` |
| Professors | `POST/PATCH /api/admin/bac-exams` accept `subject`, `branch`, `exam_type`, `region`, `duration_min`, `parts` |

## 9c. What changed in v13 (all additive: no v12 route was removed or renamed)
All write routes still need the `X-SVT-Request: 1` header (or a Bearer token). Every `/api/admin/...` route checks a
permission on the server (see `GET /api/admin/permissions`); hiding a button in the UI is never the only protection.

**Roles.** `super_admin`, `admin`, `professor` (Teacher), `student`, `content_editor`, `moderator`. Per-user grants/revocations:
`PUT /api/admin/users/<id>/permissions {"grant":[...],"revoke":[...]}`. Suspension: `POST|DELETE /api/admin/users/<id>/suspend`
(a suspended user is logged out and cannot log in). `GET /api/admin/users/export.csv` never contains hashes or tokens.

**Reading, saving, reporting (students).**
- `GET /api/documents/<id>/info` (pages, language, `allow_download`), `GET /api/documents/<id>/cover`,
  `GET /api/documents/<id>/search?q=` (text search inside the PDF, page numbers), `PUT /api/documents/<id>/reading {"page":n,"bookmarks":[..]}`, `GET /api/me/reading`.
- `POST /api/content/view {"type":"lesson|document|video|exercise","id":n}` records a view (deduplicated 30 min). Public.
- `GET|POST /api/me/saved`, `DELETE /api/me/saved/<type>/<id>`; `GET /api/search?q=&type=&subject=` (lessons, PDFs, videos, exercises, exams, terms).
- `POST /api/reports {"type","id","category","message"}`, `GET /api/me/reports`.

**A4 exam papers.** `GET /api/exam-papers`, `GET /api/exam-papers/<id>` (the correction and marking scheme only once unlocked),
`POST /api/exam-papers/<id>/attempt`, `GET /api/bac-exams/<id>/paper`. Admin: CRUD on `/api/admin/exam-papers`, `/duplicate`, `/status`,
`/revisions` + restore, `/import` (JSON), `/generate` (AI draft), `/<id>/generate-correction`, `/<id>/to-bac` (publish into Espace BAC),
`GET|PUT /api/admin/exam-template` (header, colours, font size), `POST /api/admin/exam-images` → `GET /api/exam-images/<name>`.

**Philosophy (2BAC, Arabic first).** Public reads: `/api/philo/methods`, `/philosophers`, `/concepts`, `/map`, `/compare?a=&b=`, `/texts`, `/rubric`;
`POST /api/philo/detect {"text"}` (question type: rule-based, no AI). Signed-in, AI: `POST /api/philo/generate`, `/correct` (estimated mark
against the rubric, never an official grade), `/practice/intro`, `/texts/<id>/thesis`, `GET /api/philo/history`. Admin: `/api/admin/philo/...`
(overview, methods, philosophers, concepts, rubrics, texts). Seeded entries carry `reviewed:false` until a teacher validates them.

**Admin centre.** `GET /api/admin/overview`, `GET /api/admin/analytics/center?from=YYYY-MM-DD&to=YYYY-MM-DD`,
`GET /api/admin/analytics/export.csv?section=daily|monthly|top_lessons|...`; reports moderation `GET /api/admin/reports`, `PATCH /api/admin/reports/<id>`;
PDF versions `POST /api/admin/documents/<id>/replace`, `GET .../versions`, `POST .../versions/<vid>/restore`, `POST /api/admin/documents/covers`;
AI `GET|PUT /api/admin/ai/control` (feature switches, daily quotas per role, personality; no secret is ever returned), `GET /api/admin/ai/prompts`,
`PUT /api/admin/ai/prompts/<key>`, `GET /api/admin/ai/logs`; platform `GET|PUT /api/admin/platform-settings`; branding
`POST|DELETE /api/admin/site/assets/logo|favicon` → `GET /api/site/logo|favicon`; structure `/api/admin/levels`, `/subjects`, `/units`,
`/lessons/<id>/duplicate|move|preview`; unified list `GET /api/admin/studio/items?type=&subject=&status=&q=&mine=1`;
long lessons `GET|POST /api/admin/lesson-gen`, `/<job>/outline`, `/<job>/sections/<key>/generate`, `/<job>/check`, `/<job>/assemble`.

## 12. Espace BAC: exam library and exam room (v12)
**Library.** `GET /api/bac-exams?subject=math&branch=me&year=2024&session=normale&exam_type=national&chapter_id=&official=1`
(`branch=me` = the logged-in student's branch; every filter is optional; anonymous users see the library too).
```json
{"exams":[{"id":1,"year":2024,"session":"normale","title":"…","subject_slug":"math","branch":"","official":false,
  "exam_type":"national","region":"","duration_min":180,"parts":[{"title":"Partie 1","points":8}],
  "subject":{"id":4,"title":"…","page_count":3},"correction":null,"source_url":"https://…",
  "my_attempt":{"attempt_id":7,"status":"submitted","score":14,"max_score":20}}],
 "years":[2024,2023],"exam_types":["national","regional","blanc","entrainement"],"sessions":["normale","rattrapage"]}
```
`subject` / `correction` are the hosted PDFs (`null` when not hosted). PDF bytes: `GET /api/documents/<id>/file` (add `?download=1`).
Ilmova never invents exam papers or corrections: an empty list means nobody has uploaded one yet.

**Exam room** (login required; attempts are private to their owner: anyone else gets 404).
| Call | Body | Answer / errors |
|---|---|---|
| `GET /api/bac-exams/<id>` | – | `{"exam":{…},"attempts":[…mine…]}` · 404 unpublished |
| `POST /api/bac-exams/<id>/attempts` | – | starts, or resumes the open attempt. 201 new / 200 resumed: `{"attempt":{…}}` · 400 if the subject PDF is not hosted |
| `GET /api/exam-attempts/<id>` | – | `{"attempt":{…,"answers":{"0":"…"}},"exam":{…}}`; `exam.correction` is `null` until submitted |
| `PATCH /api/exam-attempts/<id>` | `{"answers":{"0":"text","1":"…"},"duration_s":1234}` | autosave (keys = part index, ≤20 000 chars each) · 400 once submitted |
| `POST /api/exam-attempts/<id>/submit` | `{"answers":…,"duration_s":…}` (optional final save) | status → `submitted`, correction unlocked |
| `POST /api/exam-attempts/<id>/score` | `{"score":14.5}` | self-marking with the correction, `0 ≤ score ≤ max_score` · 400 before submit |
| `GET /api/exam-attempts[?subject=math]` | – | `{"attempts":[…],"stats":{"submitted":3,"scored":2,"average_percent":64,"total_minutes":410,"by_subject":{"math":{…}}}}` |

Attempt object: `id, exam_id, status (in_progress|submitted), started_at, submitted_at, duration_s, score, max_score, percent, exam{id,title,year,session,subject_slug}`.
`max_score` = the sum of the part points, or 20 when the exam has no parts. The web client autosaves every 15 s; do the same on Android
(and on `onPause`).

## 13. Student dashboard (v12)
`GET /api/me/dashboard` (login). Every value is computed from the database; empty lists mean "nothing yet".
```json
{"user":{"id":3,"name":"Salma","role":"student"},
 "branch":{"slug":"pc","name":"Sciences Physiques","subjects":"math,pc,svt,anglais,philo"},
 "subjects":[{"slug":"math","name":"Mathématiques","color":"#2563EB","lessons_total":10,"lessons_done":2,"percent":20,
              "quiz_answers":14,"quiz_percent":71}],
 "recent_lessons":[{"lesson_id":36,"title":"…","chapter":"…","subject":"math","at":"…"}],
 "next_lessons":[{"subject":"pc","lesson_id":51,"title":"…","chapter":"…"}],
 "weak_chapters":[{"subject":"svt","chapter_id":4,"title":"…","percent":40}],
 "assignments":[{"id":9,"title":"…","kind":"qcm","class_id":1,"class_name":"…","subject":"math","due_at":"…"}],
 "announcements":[{"id":2,"class_id":1,"class_name":"…","title":"…","body":"…","author":"…","at":"…"}],
 "live_sessions":[{"id":1,"class_id":1,"class_name":"…","title":"…","status":"scheduled","scheduled_at":"…","subject":"math"}],
 "conversations":[{"id":1,"kind":"direct","title":"…","unread":0,"last_message":{…},"last_message_at":"…","presence":"online","other_username":"…"}],
 "unread_notifications":3,
 "plan":{"today":[{"id":1,"day":"2026-12-15","kind":"revision","title":"…","chapter":"…","done":false}],"overdue":0,"bac_days_left":170},
 "stats":{"study_actions_7d":12,"quizzes_30d":4,"quiz_percent_30d":68,"lessons_done":9},
 "resources":{"videos":[…],"documents":[…],"exams":[…]}}
```
Weak chapters need at least 3 answered questions in the chapter and < 60 % correct.

## 14. Calls (WebRTC) — the full contract (unchanged in v12, now tested with real browsers)
Peer-to-peer mesh (max `CALL_MAX_PARTICIPANTS`, default 8; live classes `LIVE_MAX_PARTICIPANTS`, default 16). The server only
relays signaling; media never goes through it (except through your TURN relay, if configured).

1. **Who is in a conversation's call:** `GET /api/calls/rooms/<room_id>` → `{"call":null}` or `{"call":{"id","kind","participants":[{"user_id","name"}]}}`.
2. **Start or join:** `POST /api/calls/rooms/<room_id>/join {"kind":"video"|"audio"}` →
   `{"call":{"id","kind","started_by","participants":[…others…]},"me":3,"cursor":120,"ice_servers":[…],"max_participants":8,"live":null|{…},"ringing":[{"user_id","name"}]}`.
   The first joiner creates the call; the other members of a direct or small group conversation get a ringing invite and a push.
   Errors: 403 not a member / live-class waiting room (`live_waiting: true`), 400 call full, 429 too many tries.
3. **Offer rule:** the one who joins sends an `offer` to **every participant listed in the join answer**; the others answer.
   On a `failed` connection, the side with the smaller user id rebuilds it.
4. **Send signaling:** `POST /api/calls/<call_id>/signal {"to":<user_id>,"kind":"offer|answer|candidate|state|board","payload":{…}}`.
   `payload` = `RTCSessionDescription` JSON for offer/answer, `RTCIceCandidate` JSON for candidate, `{"cam":bool,"mic":bool}` for state.
   404 if the target left; 400 if the payload is over the size limit.
5. **Receive:** `GET /api/calls/<call_id>/stream?after=<cursor>` (SSE; keeping it open is what keeps you "present"; reconnect with
   `Last-Event-ID`). Events: `{"type":"participants","participants":[…]}`, `{"type":"signal","from":5,"kind":"offer|answer|candidate|state|board|bye|decline|control","payload":{…}}`,
   `{"type":"ended","reason":"ended|left"}` (`left` = your presence expired after 90 s without the stream: join again).
6. **Leave:** `POST /api/calls/<call_id>/leave` (the others get `bye`). The call ends when the last person leaves.
7. **Incoming calls:** `GET /api/calls/incoming` → `{"calls":[{"call_id","room_id","kind","caller":{"id","name","photo_url"},"room_title","is_group","started_at","ring_seconds":45}]}`.
   Answer = `join` on that room; refuse = `POST /api/calls/<call_id>/decline` (the caller gets `decline`). Unanswered rings become "missed" + a notification.
8. **History:** `GET /api/calls/history[?filter=missed]` → `{"calls":[{"id","room_id","kind","direction","status":"answered|no_answer|missed|declined|ongoing|ringing","duration","participants","title","started_at","is_group"}],"missed":N}`.

**ICE servers.** `ice_servers` always comes from the server, never hard-code it:
- default: public STUN (`stun.l.google.com:19302`, `stun1…`), enough on the same network and on most home connections;
- `CALL_ICE_SERVERS` (env, JSON list) replaces the defaults;
- **TURN with a shared secret (coturn `use-auth-secret`)**: set `TURN_URLS` (e.g. `turn:turn.example.org:3478,turns:turn.example.org:5349`) and
  `TURN_SECRET`, either in the environment or in **Admin → Intégrations & API → Appels — relais TURN** (changing the secret asks for the admin password).
  For each join the server adds `{"urls":[…],"username":"<expiry>:<user_id>","credential":base64(HMAC-SHA1(secret, username))}`, valid
  `TURN_TTL_SECONDS` (default 6 h). The secret never leaves the server. Mobile networks (4G) often need TURN.

**Live classes** use the same call (the class's conversation room): `GET/POST /api/classes/<id>/live-sessions`, `GET/PATCH /api/live-sessions/<id>`,
`POST …/start | cancel | end | request | admit` (+ hands, chat, attendance routes in the index). New in v12: `GET /api/live-sessions` →
`{"sessions":[…],"live":[…],"upcoming":[…],"past":[…]}`, each with `class_id, class_name, subject, title, status (scheduled|live|ended), scheduled_at, duration_min, teacher, role (teacher|student), me{status,hand}`.
Students wait in the waiting room until admitted when the teacher turned it on (join answers 403 with `live_waiting`).

## 15. Professor functions (summary)
Permission `content.manage_own` (professors) / `content.manage_all` (admins). A professor with declared subjects can only create or
edit content in those subjects (403 `Vous ne pouvez publier que dans vos matières.`); their content may need admin review before it is public.
- Documents: `POST /api/admin/documents` (multipart `file`, `title`, `kind`=cours|examen|exercice|autre, `subject`, `lesson_id`), `PATCH /api/admin/documents/<id>` (`verified`, `published` — must be verified first), `DELETE`.
- BAC archive: `GET/POST /api/admin/bac-exams`, `PATCH/DELETE /api/admin/bac-exams/<id>` with `year, session, title, source_url, subject, branch, exam_type, region, duration_min (0–600), parts [{title, points}] (≤20), subject_document_id, correction_document_id, chapter_ids, published`. Only admins may set `official` (https source on an official domain).
- Videos: `POST /api/videos`, `PATCH /api/videos/<id>` (see §6). Classes: `POST /api/classes`, assignments, live sessions (see index). Teacher dashboard: `GET /api/teacher/subjects`, `GET /api/teacher/dashboard`.

## 16. Errors and permissions
| Status | Meaning |
|---|---|
| 400 | invalid input (French message in `error`) |
| 401 | not logged in / token expired or revoked → log in again |
| 403 | logged in but not allowed (role, subject, class membership, CSRF header missing for cookie sessions) |
| 404 | not found **or not yours** (private resources such as attempts and notes answer 404 to others) |
| 409 | conflict (version mismatch on edits) |
| 413 | file too large · 429 rate limit (retry later) · 503 optional service not configured (e.g. AI key) |
Roles: `student < professor < admin < super_admin`. Cookie sessions must send `X-SVT-Request: 1` on writes; Bearer tokens do not need it.

## 10. Route index (generated)
Public, student and professor routes:
```
DELETE             /api/assignments/<int:assignment_id>
GET                /api/assignments/<int:assignment_id>
PATCH              /api/assignments/<int:assignment_id>
POST               /api/assignments/<int:assignment_id>/duplicate
POST               /api/assignments/<int:assignment_id>/remind
POST               /api/assignments/<int:assignment_id>/start
POST               /api/assignments/<int:assignment_id>/submit
GET                /api/assignments/mine
GET                /api/atelier
GET                /api/atelier/<doc_id>
POST               /api/atelier/<doc_id>/correct
POST               /api/atelier/<doc_id>/reveal
POST               /api/auth/2fa/disable
POST               /api/auth/2fa/enable
POST               /api/auth/2fa/login
POST               /api/auth/2fa/recovery-codes
POST               /api/auth/2fa/setup
GET                /api/auth/config
POST               /api/auth/forgot
POST               /api/auth/login
POST               /api/auth/logout
POST               /api/auth/logout-all
GET                /api/auth/me
POST               /api/auth/password
PATCH              /api/auth/profile
POST               /api/auth/register
POST               /api/auth/reset
GET                /api/auth/sessions
DELETE             /api/auth/sessions/<int:session_id>
DELETE             /api/auth/token
POST               /api/auth/token
GET                /api/auth/tokens
DELETE             /api/auth/tokens/<int:token_id>
POST               /api/auth/verify-email
POST               /api/auth/verify-email/resend
GET                /api/bac-exams
GET                /api/bac-exams/<int:exam_id>
POST               /api/bac-exams/<int:exam_id>/attempts
GET                /api/bac-exams/<int:exam_id>/paper
GET                /api/boards
POST               /api/boards
DELETE             /api/boards/<int:board_id>
GET                /api/boards/<int:board_id>
PATCH              /api/boards/<int:board_id>
POST               /api/boards/<int:board_id>/cursor
POST               /api/boards/<int:board_id>/duplicate
POST               /api/boards/<int:board_id>/import
POST               /api/boards/<int:board_id>/ops
POST               /api/boards/<int:board_id>/pages
DELETE             /api/boards/<int:board_id>/pages/<int:page_id>
PATCH              /api/boards/<int:board_id>/pages/<int:page_id>
GET                /api/boards/<int:board_id>/pages/<int:page_id>/bg
GET                /api/boards/<int:board_id>/stream
GET                /api/boards/room/<int:room_id>
GET                /api/branches
POST               /api/calls/<int:call_id>/decline
POST               /api/calls/<int:call_id>/leave
POST               /api/calls/<int:call_id>/signal
GET                /api/calls/<int:call_id>/stream
GET                /api/calls/history
GET                /api/calls/incoming
GET                /api/calls/rooms/<int:room_id>
POST               /api/calls/rooms/<int:room_id>/join
GET                /api/certificates
POST               /api/certificates
GET                /api/certificates/verify/<code>
GET                /api/chapters/<int:chapter_id>
GET                /api/chapters/<int:chapter_id>/fiche
POST               /api/chat
POST               /api/chat/attachments
GET                /api/chat/status
DELETE             /api/class-posts/<int:post_id>
GET                /api/class-posts/<int:post_id>/file
GET                /api/classes
POST               /api/classes
GET                /api/classes/<int:class_id>
PATCH              /api/classes/<int:class_id>
POST               /api/classes/<int:class_id>/assignments
GET                /api/classes/<int:class_id>/attendance
GET                /api/classes/<int:class_id>/export
POST               /api/classes/<int:class_id>/live-quiz
GET                /api/classes/<int:class_id>/live-quiz/active
GET                /api/classes/<int:class_id>/live-sessions
POST               /api/classes/<int:class_id>/live-sessions
DELETE             /api/classes/<int:class_id>/members/<int:user_id>
PATCH              /api/classes/<int:class_id>/members/<int:user_id>
POST               /api/classes/<int:class_id>/members/add
GET                /api/classes/<int:class_id>/missed
POST               /api/classes/<int:class_id>/posts
GET                /api/classes/<int:class_id>/progress
GET                /api/classes/<int:class_id>/report
GET                /api/classes/<int:class_id>/requests
POST               /api/classes/<int:class_id>/requests/<int:request_id>/<action>
POST               /api/classes/join
POST               /api/content/view
POST               /api/controle/generate
GET                /api/curriculum
GET                /api/documents
GET                /api/documents/<int:doc_id>/cover
DELETE             /api/documents/<int:doc_id>/favorite
POST               /api/documents/<int:doc_id>/favorite
GET                /api/documents/<int:doc_id>/file
GET                /api/documents/<int:doc_id>/info
PUT                /api/documents/<int:doc_id>/reading
GET                /api/documents/<int:doc_id>/search
GET                /api/exam-attempts
GET                /api/exam-attempts/<int:attempt_id>
PATCH              /api/exam-attempts/<int:attempt_id>
POST               /api/exam-attempts/<int:attempt_id>/score
POST               /api/exam-attempts/<int:attempt_id>/submit
GET                /api/exam-images/<name>
GET                /api/exam-papers
GET                /api/exam-papers/<int:paper_id>
POST               /api/exam-papers/<int:paper_id>/attempt
GET                /api/exercises
GET                /api/exercises/<int:exercise_id>
POST               /api/exercises/<int:exercise_id>/done
GET                /api/flashcards
POST               /api/flashcards/<int:term_id>/review
GET                /api/health
GET                /api/lessons
GET                /api/lessons/<int:lesson_id>
POST               /api/lessons/<int:lesson_id>/complete
GET                /api/library/documents
GET                /api/live-quiz/<int:quiz_id>
POST               /api/live-quiz/<int:quiz_id>/answer
POST               /api/live-quiz/<int:quiz_id>/control
GET                /api/live-quiz/<int:quiz_id>/stream
GET                /api/live-sessions
GET                /api/live-sessions/<int:session_id>
PATCH              /api/live-sessions/<int:session_id>
POST               /api/live-sessions/<int:session_id>/admit
POST               /api/live-sessions/<int:session_id>/cancel
POST               /api/live-sessions/<int:session_id>/end
POST               /api/live-sessions/<int:session_id>/hand
POST               /api/live-sessions/<int:session_id>/messages
PATCH              /api/live-sessions/<int:session_id>/messages/<int:message_id>
POST               /api/live-sessions/<int:session_id>/mute
POST               /api/live-sessions/<int:session_id>/remove
GET                /api/live-sessions/<int:session_id>/report
POST               /api/live-sessions/<int:session_id>/request
POST               /api/live-sessions/<int:session_id>/start
GET                /api/live-sessions/<int:session_id>/stream
PATCH              /api/me/branch
GET                /api/me/dashboard
GET                /api/me/export
GET                /api/me/reading
GET                /api/me/reports
GET                /api/me/saved
POST               /api/me/saved
DELETE             /api/me/saved/<item_type>/<int:item_id>
PUT                /api/me/selfcheck/<int:chapter_id>
GET                /api/me/weekly
DELETE             /api/messages/<int:message_id>
PATCH              /api/messages/<int:message_id>
GET                /api/messages/<int:message_id>/file
POST               /api/messages/<int:message_id>/forward
POST               /api/messages/<int:message_id>/react
GET                /api/messages/contacts
GET                /api/messages/rooms
POST               /api/messages/rooms
GET                /api/messages/rooms/<int:room_id>
PATCH              /api/messages/rooms/<int:room_id>
POST               /api/messages/rooms/<int:room_id>/members
DELETE             /api/messages/rooms/<int:room_id>/members/<int:user_id>
GET                /api/messages/rooms/<int:room_id>/messages
POST               /api/messages/rooms/<int:room_id>/messages
PATCH              /api/messages/rooms/<int:room_id>/prefs
POST               /api/messages/rooms/<int:room_id>/read
POST               /api/messages/rooms/<int:room_id>/typing
GET                /api/messages/search
GET                /api/messages/settings
PUT                /api/messages/settings
GET                /api/messages/stream
GET                /api/messages/unread
DELETE             /api/messages/wallpaper
GET                /api/messages/wallpaper
POST               /api/messages/wallpaper
GET                /api/my-files
POST               /api/my-files
DELETE             /api/my-files/<int:file_id>
POST               /api/my-files/<int:file_id>/ask
GET                /api/my-files/<int:file_id>/file
GET                /api/my-files/<int:file_id>/page/<int:page>
GET                /api/my-files/<int:file_id>/text
GET                /api/notes
POST               /api/notes
DELETE             /api/notes/<int:note_id>
PATCH              /api/notes/<int:note_id>
DELETE             /api/notifications
GET                /api/notifications
DELETE             /api/notifications/<int:nid>
POST               /api/notifications/<int:nid>/read
GET                /api/notifications/broadcast
POST               /api/notifications/broadcast
GET                /api/notifications/prefs
PUT                /api/notifications/prefs
GET                /api/notifications/push/config
GET                /api/notifications/push/devices
DELETE             /api/notifications/push/devices/<int:sub_id>
POST               /api/notifications/push/subscribe
POST               /api/notifications/push/test
POST               /api/notifications/push/unsubscribe
POST               /api/notifications/read-all
GET                /api/notifications/recipients
GET                /api/notifications/scheduled
DELETE             /api/notifications/scheduled/<int:sid>
POST               /api/notifications/send
GET                /api/notifications/unread
GET                /api/philo/compare
GET                /api/philo/concepts
POST               /api/philo/correct
POST               /api/philo/detect
POST               /api/philo/generate
GET                /api/philo/history
GET                /api/philo/map
GET                /api/philo/methods
GET                /api/philo/philosophers
POST               /api/philo/practice/intro
GET                /api/philo/rubric
GET                /api/philo/texts
POST               /api/philo/texts/<int:text_id>/thesis
GET                /api/plan
POST               /api/plan/generate
POST               /api/plan/items
DELETE             /api/plan/items/<int:item_id>
PATCH              /api/plan/items/<int:item_id>
PUT                /api/plan/settings
GET                /api/points/leaderboard
GET                /api/points/me
GET                /api/points/rewards
POST               /api/points/rewards
POST               /api/points/settings
GET                /api/profile/catalog
DELETE             /api/profile/cover
POST               /api/profile/cover
PATCH              /api/profile/customization
GET                /api/profile/me
DELETE             /api/profile/photo
POST               /api/profile/photo
GET                /api/profiles/<username>
GET                /api/programme
GET                /api/progress
GET                /api/quiz
POST               /api/quiz/submit
GET                /api/reasoning
POST               /api/reasoning/<int:item_id>/check
POST               /api/reports
GET                /api/resource-map
GET                /api/revisions
GET                /api/sci-items
POST               /api/sci-items
DELETE             /api/sci-items/<int:item_id>
GET                /api/sci-items/<int:item_id>
PATCH              /api/sci-items/<int:item_id>
GET                /api/sciences/config
GET                /api/sciences/images
POST               /api/sciences/images
DELETE             /api/sciences/images/<int:image_id>
GET                /api/sciences/images/<int:image_id>/file
GET                /api/sciences/pdb/<pdb_id>
GET                /api/sciences/seismes
GET                /api/sciences/wiki
GET                /api/sciences/wiki/thumb
GET                /api/search
GET                /api/site
GET                /api/site/<kind>
GET                /api/stats
GET                /api/subjects
GET                /api/subjects/<slug>
POST               /api/subjects/<slug>/contact
GET                /api/subjects/<slug>/dashboard
POST               /api/subjects/<slug>/space
POST               /api/subjects/<slug>/space/leave
GET                /api/subjects/<slug>/teachers
GET                /api/submissions/<int:submission_id>/file
POST               /api/submissions/<int:submission_id>/grade
GET                /api/support/faq
GET                /api/support/tickets
POST               /api/support/tickets
GET                /api/support/tickets/<int:ticket_id>
POST               /api/support/tickets/<int:ticket_id>/reply
POST               /api/support/tickets/<int:ticket_id>/status
GET                /api/teacher/dashboard
GET                /api/teacher/inbox
GET                /api/teacher/subjects
GET                /api/terms
GET                /api/today
GET                /api/users/<int:user_id>/cover
GET                /api/users/<int:user_id>/photo
GET                /api/video-sources
POST               /api/video-sources
DELETE             /api/video-sources/<int:source_id>
PATCH              /api/video-sources/<int:source_id>
GET                /api/videos
POST               /api/videos
DELETE             /api/videos/<int:video_id>
GET                /api/videos/<int:video_id>
PATCH              /api/videos/<int:video_id>
GET                /api/videos/<int:video_id>/download
POST               /api/videos/<int:video_id>/file
GET                /api/videos/<int:video_id>/media
POST               /api/videos/<int:video_id>/progress
POST               /api/videos/<int:video_id>/review
POST               /api/videos/<int:video_id>/subtitles
DELETE             /api/videos/<int:video_id>/subtitles/<lang>
GET                /api/videos/<int:video_id>/subtitles/<lang>.vtt
GET                /api/videos/<int:video_id>/thumb
POST               /api/videos/<int:video_id>/thumbnail
GET                /api/videos/continue
GET                /api/videos/meta
```

Administration routes (`/api/admin/...`, need staff permissions):
```
GET                /api/admin/ai
PUT                /api/admin/ai
GET                /api/admin/ai/control
PUT                /api/admin/ai/control
GET                /api/admin/ai/logs
GET                /api/admin/ai/prompts
PUT                /api/admin/ai/prompts/<key>
GET                /api/admin/analytics
GET                /api/admin/analytics/center
GET                /api/admin/analytics/export.csv
GET                /api/admin/audit
GET                /api/admin/bac-exams
POST               /api/admin/bac-exams
DELETE             /api/admin/bac-exams/<int:exam_id>
PATCH              /api/admin/bac-exams/<int:exam_id>
GET                /api/admin/backups
POST               /api/admin/backups
DELETE             /api/admin/backups/<name>
GET                /api/admin/backups/<name>/download
POST               /api/admin/backups/<name>/restore
POST               /api/admin/backups/<name>/verify
PUT                /api/admin/backups/settings
POST               /api/admin/backups/upload
POST               /api/admin/branches
PATCH              /api/admin/branches/<slug>
POST               /api/admin/certificates/<code>/revoke
GET                /api/admin/chapters
POST               /api/admin/chapters
DELETE             /api/admin/chapters/<int:chapter_id>
PATCH              /api/admin/chapters/<int:chapter_id>
PATCH              /api/admin/chunks/<int:chunk_id>
GET                /api/admin/dashboard
GET                /api/admin/documents
POST               /api/admin/documents
DELETE             /api/admin/documents/<int:doc_id>
GET                /api/admin/documents/<int:doc_id>
PATCH              /api/admin/documents/<int:doc_id>
GET                /api/admin/documents/<int:doc_id>/file
POST               /api/admin/documents/<int:doc_id>/reextract
POST               /api/admin/documents/<int:doc_id>/replace
GET                /api/admin/documents/<int:doc_id>/versions
GET                /api/admin/documents/<int:doc_id>/versions/<int:vid>/file
POST               /api/admin/documents/<int:doc_id>/versions/<int:vid>/restore
POST               /api/admin/documents/bulk
POST               /api/admin/documents/covers
POST               /api/admin/exam-images
GET                /api/admin/exam-papers
POST               /api/admin/exam-papers
DELETE             /api/admin/exam-papers/<int:paper_id>
GET                /api/admin/exam-papers/<int:paper_id>
PUT                /api/admin/exam-papers/<int:paper_id>
POST               /api/admin/exam-papers/<int:paper_id>/duplicate
POST               /api/admin/exam-papers/<int:paper_id>/generate-correction
GET                /api/admin/exam-papers/<int:paper_id>/revisions
POST               /api/admin/exam-papers/<int:paper_id>/revisions/<int:rev_id>/restore
POST               /api/admin/exam-papers/<int:paper_id>/status
POST               /api/admin/exam-papers/<int:paper_id>/to-bac
POST               /api/admin/exam-papers/generate
POST               /api/admin/exam-papers/import
GET                /api/admin/exam-template
PUT                /api/admin/exam-template
GET                /api/admin/exercises
POST               /api/admin/exercises
DELETE             /api/admin/exercises/<int:exercise_id>
PATCH              /api/admin/exercises/<int:exercise_id>
GET                /api/admin/export
POST               /api/admin/import
GET                /api/admin/import/example
POST               /api/admin/import/generate
POST               /api/admin/import/preview
GET                /api/admin/integrations
PUT                /api/admin/integrations
POST               /api/admin/integrations/test
GET                /api/admin/lesson-gen
POST               /api/admin/lesson-gen
DELETE             /api/admin/lesson-gen/<int:job_id>
GET                /api/admin/lesson-gen/<int:job_id>
POST               /api/admin/lesson-gen/<int:job_id>/assemble
POST               /api/admin/lesson-gen/<int:job_id>/check
PUT                /api/admin/lesson-gen/<int:job_id>/outline
PUT                /api/admin/lesson-gen/<int:job_id>/sections/<key>
POST               /api/admin/lesson-gen/<int:job_id>/sections/<key>/generate
POST               /api/admin/lessons
DELETE             /api/admin/lessons/<int:lesson_id>
GET                /api/admin/lessons/<int:lesson_id>
PATCH              /api/admin/lessons/<int:lesson_id>
POST               /api/admin/lessons/<int:lesson_id>/duplicate
POST               /api/admin/lessons/<int:lesson_id>/move
GET                /api/admin/lessons/<int:lesson_id>/preview
GET                /api/admin/lessons/<int:lesson_id>/revisions
GET                /api/admin/lessons/<int:lesson_id>/revisions/<int:rev_id>
POST               /api/admin/lessons/<int:lesson_id>/revisions/<int:rev_id>/restore
GET                /api/admin/levels
PUT                /api/admin/levels
GET                /api/admin/library
POST               /api/admin/library/import
PUT                /api/admin/maintenance
GET                /api/admin/modules
PUT                /api/admin/modules
GET                /api/admin/overview
GET                /api/admin/permissions
POST               /api/admin/philo/concepts
DELETE             /api/admin/philo/concepts/<int:cid>
PUT                /api/admin/philo/concepts/<int:cid>
PUT                /api/admin/philo/methods/<int:mid>
GET                /api/admin/philo/overview
POST               /api/admin/philo/philosophers
DELETE             /api/admin/philo/philosophers/<int:pid>
PUT                /api/admin/philo/philosophers/<int:pid>
POST               /api/admin/philo/rubrics
DELETE             /api/admin/philo/rubrics/<int:rid>
PUT                /api/admin/philo/rubrics/<int:rid>
POST               /api/admin/philo/texts
DELETE             /api/admin/philo/texts/<int:tid>
PUT                /api/admin/philo/texts/<int:tid>
GET                /api/admin/platform-settings
PUT                /api/admin/platform-settings
GET                /api/admin/points
POST               /api/admin/points/adjust
POST               /api/admin/publication-requests
GET                /api/admin/questions
POST               /api/admin/questions
DELETE             /api/admin/questions/<int:question_id>
PATCH              /api/admin/questions/<int:question_id>
GET                /api/admin/report
GET                /api/admin/reports
PATCH              /api/admin/reports/<int:report_id>
GET                /api/admin/security/events
POST               /api/admin/security/events/<int:event_id>/resolve
POST               /api/admin/security/events/resolve-all
GET                /api/admin/security/overview
GET                /api/admin/security/routes
POST               /api/admin/security/users/<int:user_id>/unlock
PUT                /api/admin/site
DELETE             /api/admin/site/assets/<kind>
POST               /api/admin/site/assets/<kind>
POST               /api/admin/site/reset
GET                /api/admin/studio/items
POST               /api/admin/subjects
DELETE             /api/admin/subjects/<slug>
PATCH              /api/admin/subjects/<slug>
PATCH              /api/admin/subjects/<slug>/details
GET                /api/admin/subjects/<slug>/usage
PUT                /api/admin/subjects/order
PUT                /api/admin/support/faq
GET                /api/admin/support/tickets
GET                /api/admin/system
POST               /api/admin/system/cleanup
GET                /api/admin/terms
POST               /api/admin/terms
DELETE             /api/admin/terms/<int:term_id>
PATCH              /api/admin/terms/<int:term_id>
GET                /api/admin/units
POST               /api/admin/units
DELETE             /api/admin/units/<int:unit_id>
PATCH              /api/admin/units/<int:unit_id>
GET                /api/admin/usage
GET                /api/admin/users
POST               /api/admin/users
DELETE             /api/admin/users/<int:user_id>
GET                /api/admin/users/<int:user_id>
PATCH              /api/admin/users/<int:user_id>
GET                /api/admin/users/<int:user_id>/activity
POST               /api/admin/users/<int:user_id>/logout-everywhere
PUT                /api/admin/users/<int:user_id>/permissions
POST               /api/admin/users/<int:user_id>/photo
POST               /api/admin/users/<int:user_id>/reset-link
PUT                /api/admin/users/<int:user_id>/subjects
DELETE             /api/admin/users/<int:user_id>/suspend
POST               /api/admin/users/<int:user_id>/suspend
POST               /api/admin/users/bulk
GET                /api/admin/users/export.csv
POST               /api/admin/users/import
GET                /api/admin/users/meta
```

## 11. What is tested and what is not
- Backend test suite (v13): **295 tests pass**, incl. RBAC, suspension, PDF library/versions, analytics, AI switches/quotas, exam papers, philosophy, studio, security route inventory.
- Backend test suite (v12): **271 tests pass** (v12 adds the exam library filters, the full exam room flow incl. privacy and
  autosave rules, professor subject defaults, the dashboard per branch, virtual classes list, notes/bookmarks/resource map per subject).
- **Calls, tested for real on 2026-12-15** with two separate headless Chrome browsers (fake camera + microphone), through the web UI:
  the professor pressed « Appel vidéo », the student's incoming-call card rang and « Répondre en vidéo » was pressed; both
  `RTCPeerConnection`s reached `connected` and `getStats()` showed audio **and** video bytes received on both sides; mute, hang-up
  (`bye` closes the other side), call history (`answered`, duration) and refuse (ringing cleared) worked; no console errors.
  The same call was repeated with `iceTransportPolicy: "relay"` against a real **coturn** configured with `use-auth-secret`, with the TURN
  URL and secret set through the admin Intégrations API: both sides connected through `relay` candidates, so the HMAC credentials work.
- Not tested: calls across two different real networks / 4G (needs a public TURN server), group calls with more than 2 browsers,
  the Android client (built in its own thread), FCM push (not implemented: needs your Firebase project).
