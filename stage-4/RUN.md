# Exposure Stage 4

From this folder, build and start the standalone service:

```sh
docker build -t exposure-stage-4 .
docker run -d --name exposure-stage-4 -e PORT=8000 -p 8000:8000 exposure-stage-4
curl --fail http://localhost:8000/health
```

Set `PORT` and the port mapping together to use another port. To keep state across container
replacement, add `-v exposure-stage-4-data:/data` to `docker run`. Restarting the same
container retains its state without a volume.

Open `http://localhost:8000/dashboard` and enter the current ops token to view the summary
and the first 50 open exposures for the selected ecosystem.

The service uses the Python standard library and has no runtime network dependencies. For
local use with Python 3.12, run `python server.py` from this folder. Set `EXPOSURE_DB` to
choose a database outside the source tree. When unset, it uses `data/exposure.sqlite3`.
SQLite commits a mutation and its exact replay response together before returning it.
Restart rebuilds the fleet and both historical views in acceptance order. The export document
contains the reset and this journal, with a format marker and an integrity checksum. Import
validates the document and replaces state in a transaction, retaining recorded plan decisions.
To migrate, fetch `GET /_test/export` from a Stage 1, 2 or 3 service and send that document
as the body of `POST /_test/import` on Stage 4. Stage 1 packages enter the `plain` ecosystem.
Stage 2 and 3 packages keep their ecosystems, and Stage 3 releases keep their requirements.
Retries return recorded status codes and bodies in their original form.

Add `?as_of=N` to deployment, exposure and summary reads for the end of day N using all
accepted information. On exposure and summary reads, add `&known=M` to use the information
available before the service first accepted a request dated after M. A late scan can revise
the first view without changing an earlier `known` view.

Migration from Stage 2 sets the first `as_of` day to the latest accepted day in that export.
Migration from Stage 3 preserves any inherited `as_of` floor and sets the first `known` day
and earliest allowed scan day to the latest accepted day in the Stage 3 export. Restart and
re-export preserve both boundaries.

The local HTTP and persistence tests run with `python -m unittest -v test_server`.
