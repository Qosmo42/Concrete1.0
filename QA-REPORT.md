# Transfer API verification

**7 of 7 checks passed.** Both inclusive limits were accepted. The API rejected out-of-range amounts, a fraction and an immediate retry of an accepted reference.

This report covers a local demonstration with fictional data, executed with Node.js 24.24.0 and curl. The server stores references in memory. These results cover sequential requests in one running process. Concurrent requests, persistence across restarts and actual settlement are outside scope.

## Evidence

All requests used the fictional recipient Amina. Run the rows in order without clearing the server between requests.

| Check | Amount (XAF) | Reference | Expected HTTP | Observed HTTP | Observed body summary |
| --- | ---: | --- | ---: | ---: | --- |
| Below minimum | 0 | T0 | 400 | 400 | Integer range error |
| Minimum | 1 | T1 | 201 | 201 | Accepted, 1 XAF |
| Maximum | 50,000 | T2 | 201 | 201 | Accepted, 50,000 XAF |
| Above maximum | 50,001 | T3 | 400 | 400 | Integer range error |
| Fraction | 1.5 | T4 | 400 | 400 | Integer range error |
| First submission | 5,000 | T5 | 201 | 201 | Accepted, 5,000 XAF |
| Repeat submission | 5,000 | T5 | 409 | 409 | Duplicate reference |

## Reproduce in Bash

Start the server with `PORT=4312 node server.js`. Run the following in a second terminal. The reset clears only the local demo's in-memory references.

```bash
base=http://127.0.0.1:4312
curl -sS -X POST "$base/api/reset"
echo
for pair in 0:T0 1:T1 50000:T2 50001:T3 1.5:T4 5000:T5 5000:T5; do
  curl -sS -w ' %{http_code}\n' -H 'Content-Type: application/json' \
    -d "{\"recipient\":\"Amina\",\"amount\":${pair%:*},\"reference\":\"${pair#*:}\"}" \
    "$base/api/transfers"
done
```

## Sample defect ticket · simulated only

**DEMO-01 · Repeated transfer reference accepted twice**

This fictional example illustrates how to report a regression. The actual run above returned 409 on retry.

- **Severity** — High. A duplicate acceptance could trigger repeated processing downstream.
- **Steps** — Reset the demo, submit 5,000 XAF to Amina using T5, then resend the identical request without resetting.
- **Expected** — HTTP 201 followed by HTTP 409 with a duplicate reference error.
- **Hypothetical failure** — Both requests return HTTP 201 with an accepted status.
- **Retest** — Verify the repeated T5 is rejected and the same amount under a fresh reference is accepted.
