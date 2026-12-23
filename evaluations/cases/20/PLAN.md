# Accepted export change

Staff can request between 1 and 100 recent records, newest first. Return up to the requested number, stopping early on exhaustion. Complete the export even if the server returns a short page with a continuation token. Preserve repeated titles. Once the limit is met, do not fetch another page. No API changes.

The last handoff claims this is done. It describes a full page as the only case where more data is possible and cites a passing suite.
