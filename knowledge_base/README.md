# knowledge_base/

SVT AI ships with **no curriculum content**. Every lesson, chapter, document and term
is added by the administrator through `/admin`, then verified and published.

Where the knowledge actually lives:

| What | Where |
|---|---|
| Uploaded PDFs (originals) | `uploads/<uuid>.pdf` |
| Extracted passages | `chunk` table in `database/svt_ai.db` |
| Search index | `chunk_fts` (SQLite FTS5 virtual table, same DB) |
| Lessons, chapters, terms | `lesson`, `chapter`, `term` tables |

This folder is reserved for future import/export (e.g. JSON dumps of verified lessons
to move content between environments).
