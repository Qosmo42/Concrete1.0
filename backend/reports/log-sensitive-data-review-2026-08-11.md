# Runtime log sensitive-data review (2026-08-11)

Scope: `backend-server.stderr.log`, `backend-server.stdout.log`,
`worker.stderr.log`, and `worker.stdout.log`.

## Conclusion

- `worker.stderr.log` contains three occurrences of non-redacted signed-URL
  credential material. Across those occurrences, the scan identified six signed
  query parameters and three overlapping cloud access-key identifiers. No
  credential value is reproduced in this report.
- No transcript body or knowledge body value was detected in the four reviewed
  logs. Route names, model names, and transcript-related operational terms were
  not treated as body disclosure.
- No non-redacted credential candidate was detected in the other three logs.

## Follow-up

The affected signed URLs/credentials should be invalidated or rotated. Removing
the files from the current Git index prevents future commits, but does not erase
objects already present in repository history. If this repository was shared,
history remediation should be performed as a separately coordinated destructive
operation after credential rotation.
