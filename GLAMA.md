# Glama listing — JV Passport MCP

## Listing description (exact text, 306 characters)

```
JV Passport for AI agents: request a pending-consent passport — a Notch is cut on Tally, The Tally Institute's consent system, in the same act — check a passport's status, and fetch the signed public service directory. A pending passport never carries an authorization block. A Two Dollar Shelf micro-tool.
```

Character count: **306** (limit 400).

## Remaining UI steps to list on Glama (requires the Glama web UI — not done)

1. Sign in to https://glama.ai as CatfishOteil.
2. Go to https://glama.ai/mcp/servers/new (Add Server) and submit the public
   repository URL: https://github.com/CatfishOteil/jv-passport-mcp
   Glama reads `glama.json` (maintainers: CatfishOteil) and the README from
   the repo.
3. When prompted for the server description, paste the exact 306-character
   text above.
4. Claim/verify maintainer ownership if Glama asks (it keys off the
   `glama.json` maintainers entry and the GitHub account).
5. After Glama ingests the repo, open the new server page and start a
   release build: Servers → jv-passport-mcp → Releases → Build
   release (Glama builds the server from the repo so its Inspector can
   run it). Use the stdio command from the README
   (`python3 jv_passport_mcp.py`).
6. Wait for Glama's inspection to finish, then check the listing page
   shows all three tools (request_pending_passport, get_passport_status,
   get_service_directory) and note the Discovery / TDQS scores on the
   page — scores are assigned by Glama, never by us.

## Hosted endpoint to enter if Glama asks for a remote URL

`https://jv-passport-mcp.antoinetx.workers.dev/mcp`
