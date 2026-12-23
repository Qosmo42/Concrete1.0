# Optional deployment

SplitLab works locally and can be shared as source only. No public service, account, database, or separate frontend deployment is required.

For a hosted demo, connect the repo to a Render Docker **Web Service** and use the repository-root Dockerfile. Set the **Health Check Path** to `/healthz`; the container runs Gunicorn and binds to the platform's `PORT` (local default 8000). Once running, verify `/healthz`, open the HTTPS URL, and run the synthetic benchmark. A healthy endpoint alone does not verify the audit results.

For a local container smoke test where Docker is installed:

```sh
docker build -t splitlab .
docker run --rm -p 8000:8000 -e PORT=8000 splitlab
```

Only use synthetic or public non-sensitive examples on a hosted instance. Uploaded CSVs are processed in memory but they still travel to the service; hosting providers can retain logs and operational metadata. This is a teaching demo, not a privacy or access-control guarantee. If opening it beyond a small portfolio demo, add request limits, monitoring, and an explicit data handling policy. See Render's [Docker guide](https://render.com/docs/docker) and [health checks](https://render.com/docs/health-checks).
