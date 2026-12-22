# Exposure Stage 2

From this folder, build and start the standalone service:

```sh
docker build -t exposure-stage-2 .
docker run -d --name exposure-stage-2 -e PORT=8000 -p 8000:8000 exposure-stage-2
curl --fail http://localhost:8000/health
```

Set `PORT` and the port mapping together to use another port. To keep state across container
replacement, add `-v exposure-stage-2-data:/data` to `docker run`. Restarting the same
container retains its state without a volume.

Open `http://localhost:8000/dashboard` and enter the current ops token to view the summary
and the first 50 open exposures for the selected ecosystem.

The service uses the Python standard library and has no runtime network dependencies. For
local use with Python 3.12, run `python server.py` from this folder. Set `EXPOSURE_DB` to
choose a database outside the source tree. When unset, it uses `data/exposure.sqlite3`.
SQLite commits an eligible mutation and its replay response together before the service returns
the response. Restart rebuilds the in-memory fleet from the journal. The export document
contains the reset and this journal, with a format marker and an integrity checksum. Import
validates the document and replaces state in a transaction, retaining recorded plan decisions.
To migrate from Stage 1, fetch `GET /_test/export` from the Stage 1 service and send that
document as the body of `POST /_test/import` on Stage 2. Active packages become `plain`
and previously recorded replies keep their original status and body on retry.

The local HTTP and persistence tests run with `python -m unittest -v test_server`.
