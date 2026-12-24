# WARZONE STUDIO Server

Zero-dependency Node.js (>=18) content server for WARZONE STUDIO maps and game config.

## Endpoints

Public (no auth):
- `GET /health` — service health, map counts
- `GET /api/content/manifest` — published maps manifest + config
- `GET /api/content/maps/:id` — one published map
- `GET /api/config` — game config
- `GET /api/assets` — asset catalogue

Admin (header `Authorization: Bearer <ADMIN_TOKEN>`):
- `POST /api/maps` — create map `{name, data}`
- `GET /api/maps/:id`, `PUT /api/maps/:id`, `DELETE /api/maps/:id`
- `POST /api/maps/:id/publish` — validates terrain (`data.heights` length >= 100), a `spawn_ghost` object and a `spawn_iron` object; returns 422 if invalid
- `PUT /api/config`

## Environment

- `PORT` — provided by Render (defaults to 8790 locally)
- `ADMIN_TOKEN` — required in production; never commit it

## Deploy on Render (Blueprint)

1. Open: https://render.com/deploy?repo=https://github.com/hobsbssm/warzone-studio-server
2. Sign in to Render with the Google account **mn73366471888@gmail.com** (the "888" account).
3. Review the Blueprint (`render.yaml`: web service `warzone-studio-server`, Node, free plan, Frankfurt, health check `/health`).
4. When prompted for `ADMIN_TOKEN` (marked `sync: false`, so Render asks for it), paste the value from the local file `~/workspace/warzone-studio/server/.admin-token` — do not commit that file.
5. Click **Apply / Create** and wait for the first deploy to go live.
6. Verify: `curl https://warzone-studio-server.onrender.com/health` should return `{"ok":true,...}`.

Note: the free plan sleeps when idle; the first request after idle can take ~30–60s. Map data is stored in `data.json` on the instance disk, which is ephemeral on Render free — a redeploy/restart may reset it. Move to a persistent disk/database before relying on it for production content.

## Run locally

```bash
ADMIN_TOKEN=<your-token> PORT=8790 node server.js
curl http://localhost:8790/health
```
