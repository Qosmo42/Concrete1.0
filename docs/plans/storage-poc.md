# Storage-backed workshop proof

Today the workshop stores MP3s in Convex but needs a particular Mac's score,
backing and vocal cache. Prove that one existing arrangement can survive an
empty worker directory. Use the local Twinkle demo only. Do not deploy, expose
the local studio, change DNS, or migrate private packs.

- Opt in at import. Store the exact score and backing as Convex files on the
  existing immutable edition. Keep its guide, history and selected take. Repeating
  the import must not duplicate records or retained files.
- The workshop gives the internal worker file IDs, not public source URLs.
  Stage inputs in a new temporary directory per job. The configured root still
  provides Python, VOICEVOX and code; this is not a hosted compute service.
- Store the MP3 and dry stem for new takes. Derive the previous readings from
  the parent run to splice edits without a warm disk. Do not mix voices or
  revisions. Reject stale completions and clean up files on ordinary failures.
- Verify with Convex tests and a real render, edit and playback. A missing
  stored source must not silently use a local pack or replace a good take.
  Unmigrated editions and legacy takes retain their old paths. The separate
  legacy two-version renderer is outside this proof. Keep the additive fields
  on rollback; the original packs and saved MP3s remain intact.

Open for production: worker authentication and dispatch, retention and cost of
stems, interruption cleanup, and release rights. A public deployment must use a
separate cleared library and frontend bundle, not this private catalogue.
