# Run Keyprint on your own server

A private, opt-in experiment by **Giorgi Inashvili**. Start with [the standalone server](#1-run-the-standalone-server). To put the experiment on a staging site, use [the FastAPI adapter](#3-add-the-trial-to-a-fastapi-site).

**What this tests.** A volunteer types a public test phrase in a dedicated field. The browser checks the text locally. Python builds a timing profile from eight submissions and scores later attempts. You can compare a second keyboard or a slower pace without changing the profile. Authentication, permissions and account recovery stay entirely with the host.

**What stays private.** Treat timings as sensitive. Use a test account, an approved environment and willing participants. This router has no password field, outbound analytics, database or automatic issue posting. The server still receives timing vectors, condition labels and ordinary HTTP metadata. Read the [data handling notes](../SECURITY.md#optional-server-trial) before inviting anyone.

## 1. Run the standalone server

Use Python 3.10 or newer with virtual environment support. Start in the extracted repository root, beside `dynamics.py`. The two runtime dependencies are optional for the offline app.

**Linux**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r pilot/requirements.txt
.venv/bin/python -m pilot
```

**Windows PowerShell**

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r pilot\requirements.txt
.\.venv\Scripts\python.exe -m pilot
```

Wait for Uvicorn to report that it is running. Open [http://127.0.0.1:8765/keyprint/](http://127.0.0.1:8765/keyprint/) in a current Chromium-based desktop browser on the same machine. Keep the terminal open. Use **Ctrl+C** to stop. Starting the server again only requires the final command.

### Check the setup without collecting anyone's data

In a second terminal, from the same folder, run `.venv/bin/python -m pilot.check` on Linux or `.\.venv\Scripts\python.exe -m pilot.check` on Windows. This exercises enrollment, an expected match, an expected review and deletion over HTTP with invented numbers. The expected output starts with `OK`. A successful check says the integration works. It tells you nothing about human accuracy.

### Connect to your own Linux server

Copy the extracted source to a private directory on the server and run the Linux commands there. Leave the service bound to the loopback address. From your **personal computer**, open another terminal with an OpenSSH client. Replace `user@your-server` with your usual SSH destination.

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 user@your-server
```

While that tunnel is open, use the same [local URL](http://127.0.0.1:8765/keyprint/) on your computer. The browser runs locally, and the remote server computes the comparisons. No public port or DNS change is needed. Each tester needs their own authorized connection or the authenticated setup below. The loopback trial has **no accounts**. Never put that entry point directly on the public internet.

## 2. Collect a useful result

1. Read the notice. Use only the printed test phrase, `orbitlane12`. Check the consent box and select **Start private trial**.
2. On the usual keyboard type the phrase eight times. Release all keys before Enter. Backspace clears an attempt. Paste, a wrong phrase or an incomplete release produces no comparison.
3. Select **Usual pace** and try five times. Record the number of matches. Count any unsubmitted attempts separately.
4. Switch to a second physical keyboard on the **same computer and tab**. Select **New keyboard**. The report panel shows the first three results in order in your tab. They stay out of the copied summary. Finish five attempts. Avoid cherry-picking the best one. The server compares against the original keyboard throughout.
5. Switch back and try the usual keyboard again. Optionally repeat at **Slower pace**. A deliberate slowdown cannot establish the effect of fatigue.
6. If a second person volunteers, use **Different typist** in an isolated test session only. Let them read the notice and consent independently. Never give another person control of an account with real access. Every match in this condition is a false match.
7. Select **Preview field report** to review and copy aggregate counts. Use **End & delete** before closing the tab.

Small sessions can reveal usability problems. They cannot establish an accuracy rate for all users. The browser checks the phrase and labels locally. Client-supplied times and conditions are untrusted. Never use a match or a review to grant, deny or change access.

## 3. Add the trial to a FastAPI site

The application must already authenticate users. Install the pilot requirements in the **staging** environment. Keep the layout of `pilot/`, `docs/assets/`, `fingerprint.py` and `dynamics.py` together in the Python import path. The project root can be on that path without being a public web root.

### If your site already uses Starlette AuthenticationMiddleware

The [included adapter](staging.py) requires an authenticated user with the `keyprint:trial` scope. Grant that scope to test volunteers only. The authentication backend must expose an opaque, stable string through `request.user.identity`. Install the router once in your existing app module, before any catch-all routes.

```python
from pilot.staging import install

# app is your existing FastAPI instance. Use your own exact browser origin.
install(app, origin="https://staging.example.org")
```

Add a regular link to the signed-in test dashboard.

```html
<a href="/keyprint/">Join the optional typing trial</a>
```

There is no script to inject into a login form. The route serves its own HTML, JS, CSS and fonts. Test with a non-volunteer first. They should get HTTP 403 even on the entry page.

### If your app uses another session system

Use this alternative in place of `install`. The example assumes your existing server middleware resolves a validated session and sets `request.state.pilot_subject` **only for eligible volunteers**. Supply an opaque study ID separate from usernames, session secrets or email addresses. Change the lookup to your existing dependency if necessary.

```python
from fastapi import HTTPException, Request
from pilot.routes import create_router


def require_participant(request: Request) -> str:
    participant = getattr(request.state, "pilot_subject", None)
    if not participant:
        raise HTTPException(status_code=403, detail="Private trial")
    return participant


app.include_router(
    create_router(origin="https://staging.example.org", participant=require_participant)
)
```

The router applies the dependency to every asset and API request. It rejects a missing or malformed identifier. Never take this value from a query, client header, form or JSON request. The normal browser flow needs a same-origin session available on each request. A site with only an API bearer token will need its own session integration.

### Deployment checklist

- Run one worker and one replica. Each process has its own memory. Restarts clear all active trials. Use a separate staging deployment if your primary app runs multiple workers.
- Set the exact external HTTPS origin, lower case, without a path, query, trailing slash or default port. Preserve the browser's Host and Origin headers through your proxy. Serve the page and API under `/keyprint/` on that same origin.
- Retain your host's authentication, session protection, request quotas and CSRF checks. Do not open cross-origin access. Configure body and connection limits. Suppress recording of bodies, cookies, participant IDs and trial headers in proxy logs, analytics, traces and error monitoring. Use an isolated site without session replay scripts.
- Sign in as a test volunteer. Verify that an outsider gets 403, a failed comparison has no effect on the site, and the account remains usable if the pilot stops. Provide a visible way to skip the trial.
- Remove the router and dashboard link to roll back, then stop that worker. No database migration or change to the normal login flow is involved.

## API for an existing frontend

The [working client](web/trial.js) and [field capture](../docs/assets/capture.js) are a reference. Prefer the included page. A custom UI must display the data notice, check consent and validate the fixed phrase in its dedicated field before sending. Never monitor a page globally.

All three API routes accept the POST method and a JSON object up to 2,048 bytes. The browser sends its origin, the normal session and the `X-Keyprint: pilot-v1` header. For the last two calls also send `X-Keyprint-Trial` with the random token returned by start. Keep it in memory and out of URLs, logs and reports.

| Path | JSON request | Response |
| --- | --- | --- |
| `/keyprint/start` | `{"consent":true}` | 201 with token, fixed phrase, lifetime in seconds, required count, step and empty counters |
| `/keyprint/sample` | `step`, `condition`, `gaps`, `holds` | 200 with next step, enrollment progress, comparisons remaining and counts. Only comparisons have an outcome of `match` or `review`. |
| `/keyprint/end` | `{}` | 200 with `{"deleted":true}` |

Use the last returned step exactly. Steps 0–7 use `baseline`. Subsequent steps use `usual`, `slower`, `keyboard` or `guest`. Send 10 keydown intervals and 11 hold times as numbers in milliseconds from 1 to 3,000. The pilot excludes sub-millisecond input. The browser sends no characters, key codes, password, local profile or client-calculated score. Submitted timings can still be sensitive.

| Status | Action |
| --- | --- |
| 400 / 413 / 415 | Check field names, array sizes, ranges, body size and JSON content type. |
| 403 | Check eligibility and exact host, origin and request headers. Use the documented IP instead of a hostname for loopback. |
| 404 | The trial expired, is deleted, belongs to another participant or was lost on restart. Start again with consent. |
| 409 | The step or condition is wrong, or the trial is complete. Never replay a sample after a timeout. |
| 429 | The study is at capacity. Wait before starting another trial. |

Each run allows eight enrollment samples and up to 60 comparisons in 30 minutes. A process accepts up to 16 starts per rolling minute and 64 live trials. These bounds complement host controls. They cannot protect an exposed public service. The step counter prevents an accidental double count at the same step. A modified client can still invent or reuse timings.

## Share a field report

If you ran this on your own server, **please leave a comment on a similar GitHub issue or choose Issues → New issue → Server field report**. What changed after the first few tries? What failed? Which part of setup took the most time? Unexpected results are particularly welcome.

Review the summary first. Share counts by condition, general keyboard type, browser and operating systems. Exclude credentials, exported profiles, raw timings, logs, hostnames, addresses, screenshots with identifying details and data from anyone who has not agreed. Sensitive security reports belong in a private channel. See [the reporting guidance](../SECURITY.md#reporting-a-problem).

[FastAPI routers](https://fastapi.tiangolo.com/tutorial/bigger-applications/) · [Starlette authentication](https://www.starlette.io/authentication/) · [Worker memory](https://fastapi.tiangolo.com/deployment/concepts/) · [OpenSSH forwarding](https://man.openbsd.org/ssh.1) · [OWASP request protection](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
