# Local chorus MVP

Replace the sample text card with one private, prepared song. The source is a
MIDI arrangement, not a studio recording. A local operator supplies an ignored
score, guide and backing. Do not put these assets in the static build or deploy them.

- Python: render the score with VOICEVOX on the original frame clock. Compare
  the first render with the private verifier. A second punchline must fit the
  same notes; check unchanged audio outside the replacement window.
- Convex: register the local fixture internally, dispatch one job at a time,
  and expose progress and audio. Reject a remote installation, ignore stale
  completions and allow retry after a failed render. The local Node action
  launches the CLI; a hosted worker will require a different dispatch path.
- SvelteKit: compare guide and Japanese mix at the same playhead, see timed
  lines and voice credit, switch the punchline, and download the MP3. Check
  both development and static builds. Keep a usable empty state without a fixture.

No arbitrary uploads, automatic translation, public sharing or voice cloning.
The existing alignment CLI remains independent. No production data migration.
