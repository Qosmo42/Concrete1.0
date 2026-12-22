# norfix-python

Python SDK for the NORFIX licensing API (`/api/client/*`). Zero dependencies —
standard library only.

## Layout

- `norfix.py` — the SDK (`NorfixClient`, `NorfixError`, `machine_hwid`)
- `app.py` — Tkinter demo UI (runs on stock Python, no pip install)

## Run the demo

1. Edit `app.py`: set `BASE_URL`, `APP_NAME`, `OWNER_ID`, `SECRET` from your
   NORFIX dashboard (Apps -> your app).
2. `python app.py`
3. Click **Handshake** — you should see `[ok]` with the app flags.
4. **License login** with a key from the Licenses page, or **Register** +
   **User login** for account-based auth, then **Session check**.

## Use the SDK

```python
from norfix import NorfixClient, NorfixError

client = NorfixClient("https://ahanov.net", "MyApp", "OWNER_ID", "SECRET", "1.0")
client.handshake()
client.license_login("NRFX-XXXX-XXXX-XXXX")
client.session_check()   # renew as often as heartbeat_seconds says
```

Errors raise `NorfixError` with `.status` (HTTP code, 0 = connection problem)
and `.message` (server `detail`).
