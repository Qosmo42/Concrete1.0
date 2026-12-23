# Viva preparation

Give a short answer, then demonstrate the evidence. Use the [walkthrough](DEMO_WALKTHROUGH.md) for examples.

## Architecture

1. **What does the project do?** It evaluates explicit checks, identifies unusual patterns, separates records and preserves a run history.
2. **What does AI mean here?** The analysis uses transparent statistical and historical screening. There is no trained predictive model.
3. **Why four functions?** The API, coordinator, chunk worker and notifier have separate workloads, timeouts, privileges and retries.
4. **Why an HTTP API?** The handler can read the v2 method, rawPath, query and JSON body directly. Local HTTP produces equivalent events.
5. **Why upload directly?** Short-lived object links keep large request bodies outside API Gateway. Completion verifies metadata before queuing.
6. **Why choose S3?** Inspectable versioned objects meet the academic persistence constraint. Whole-file rewrites and limited query support restrict concurrency.
7. **How do you prevent lost updates?** A writer supplies the prior ETag or a create-only condition. On conflict the server rereads and retries within five attempts.
8. **What if an index update fails?** The catalog remains authoritative. Listing or editing datasets rebuilds the active-name projection.

## Identity and delivery

9. **Why use a salt?** Independent random salts make matching passwords produce different stored hashes. PBKDF2 increases the work per guess.
10. **How does identity reach the handler?** A signed HS256 token supplies a subject after strict signature, algorithm, time and user-status checks.
11. **Can someone use another account’s dataset ID?** The server derives the user prefix from the subject. A foreign resource does not resolve under it.
12. **What does logout do?** It clears the browser session token. A stolen valid copy remains a risk until expiry, deactivation or key rotation.
13. **Why distinguish email verification from login?** SES checks sending identities. App credentials authenticate a local account. Mailbox ownership during registration is a separate problem.
14. **How is sandbox mode known?** The live service reads ProductionAccessEnabled through SES v2 GetAccount. Local mode clearly labels the simulation.
15. **Can mail be duplicated?** Yes. A send could succeed immediately before a crash. A leased marker suppresses routine repeats but cannot settle ambiguous acceptance.
16. **What if email fails?** Delivery can become EMAIL_FAILED while validation remains completed.

## Processing and quality

17. **Where is the upload boundary?** One PUT through 10,000,000 bytes. The next byte selects multipart, up to 200,000,000 bytes.
18. **How are rows preserved?** A record-aware reader respects quoted line breaks. Part numbers and global offsets preserve order.
19. **Why reconcile a second time?** The last row may repeat an ID from the first chunk. Global uniqueness, moments and quantiles need whole-run evidence.
20. **How is aggregation gated?** Completed part numbers form a set. Each part needs a checksummed result. Missing pieces block publication.
21. **Why a DLQ?** Repeatedly unsuccessful messages need investigation without blocking ordinary work.
22. **What changes a schema?** Column names, inferred types, nullability, order and relevant parser settings can affect comparison. The reviewer inspects a diff.
23. **How do rules stay safe?** A registry validates structured parameters and bounded patterns. The editor does not execute supplied code.
24. **Why omit untested weights?** A check that never ran provides no quality evidence. Available dimensions share the denominator.
25. **How can a high score have failures?** A single repeated identifier among 50,001 rows can violate a zero-tolerance rule while the fraction compliant remains very high.
26. **What goes to quarantine?** Each record violating a row predicate appears once with all reasons. A file-wide failure alone identifies no individual record.
27. **Why escape formulas?** Spreadsheet software can interpret text as an expression. The export neutralizes hazardous prefixes while source bytes remain unchanged.
28. **What does the certificate certify?** It records the observed checks and configuration. It has no accreditation or guarantee of future accuracy.

## Experiment and deployment

29. **How do the numeric screens differ?** IQR uses quartiles. Z uses the mean and standard deviation. Modified Z uses the median and median absolute deviation.
30. **Why freeze PSI bins?** Refitting boundaries to the new file can mask changes. The engine uses prior cuts and adds half a count to avoid log zero.
31. **What did hybrid screening gain?** Forty extra injected errors were found, alongside 46 false positives. One synthetic fixture cannot establish general performance.
32. **Was split accuracy the same as hybrid accuracy?** The actual rule-based split reached 98%. Treating every alert as a rejection would yield 97.7%.
33. **Did 200 MB work?** One narrow padded CSV with 390,624 rows took 19.589 local worker seconds. The coordinator peaked at 644.96 MiB sampled RSS. Other shapes may exceed limits.
34. **Why a managed layer?** The service supplies the platform-specific numerical libraries, leaving small ZIPs. Expanded code and layer sizes share a quota.
35. **How does deployment avoid permanent GitHub keys?** A repository and branch-specific OIDC claim permits a short-lived role session. A different service role manages CloudFormation.
36. **What remains unproven?** Actual account permissions, native runtime compatibility, public hosting, live SES receipt, costs and operational recovery need a supervised Mumbai deployment.
37. **What does Rule Preview do?** It evaluates draft rules against an approved profiled source in memory, limited to 1 MB and 10,000 rows. It creates no saved rule version, run, history or notification.
38. **How does run comparison work?** The Dataset History UI reuses the run list and completed reports to show summary, rule, column, schema and null-rate differences. It adds no comparison endpoint or stored comparison.
39. **When does a dataset alert fire?** A score-below or quarantined-percentage-above threshold can alert the account email. Settings are snapshotted for the run; for alert-only runs, `NO_ALERT` means no configured threshold matched. Opted-in summary email is separate.
