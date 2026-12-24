# Prompt for Hola, Sofia

Add an owner-only, read-only sharing API for MickeyRadio at /api/public/radio/v1, authenticated with a separate bearer key I create in Settings → "MickeyRadio sharing" (store only its hash; never show it again; revocable).

Endpoints (Cache-Control: private, no-store; 401 for missing/wrong key):
- GET /me → { ok, scopes: ["learning:read"] }
- GET /learning → { level (my profile level), due_reviews: up to 20 items from review_schedule that are due, most overdue first, each { prompt_en, answer_es, kind } }, notebook: up to 30 recent learner_notebook words and recurring mistakes { spanish, english, note }, interests: my saved interests }

Rules: read-only — reading must never mark reviews done, change streaks, XP, or the schedule. Bound every list, strip HTML, include no conversation transcripts or memories. Add tests for order, bounds, that reading changes nothing, and 401s. Document it in docs/mickeyradio-sharing.md with a sample response, then tell me when it's ready to publish.
