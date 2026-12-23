"""Local-first SplitLab web app. Custom text is analyzed in memory only."""
from functools import lru_cache
import csv
import io
import os

from flask import Flask, Response, jsonify, request
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge

from engine import analyze, demo_rows, parse_csv

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 512 * 1024
ALLOW_UPLOADS = os.getenv("SPLITLAB_ALLOW_UPLOADS", "1") == "1"
MAX_SEED = 9999


def seed_value(value):
    if isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 4:
        value = int(value)
    if type(value) is not int or not 0 <= value <= MAX_SEED:
        raise ValueError(f"Seed must be a whole number from 0 to {MAX_SEED}.")
    return value


def fail(message, status=400):
    return jsonify(error=message), status


@app.after_request
def response_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; object-src 'none'; base-uri 'none'; "
        "frame-ancestors 'none'; form-action 'self'; img-src 'self' data:"
    )
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.errorhandler(RequestEntityTooLarge)
def oversized(_error):
    return fail("This request is too large. Use a UTF-8 CSV of at most 400 messages.", 413)


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.get("/healthz")
def health():
    return jsonify(status="ok")


@app.get("/api/config")
def config():
    return jsonify(allowUploads=ALLOW_UPLOADS, maxSeed=MAX_SEED)


@lru_cache(maxsize=12)
def sample_result(seed):
    return analyze(demo_rows(), seed=seed)


@app.get("/api/demo")
def demo():
    try:
        return jsonify(sample_result(seed_value(request.args.get("seed", "42"))))
    except ValueError as error:
        return fail(str(error))


@app.get("/api/demo.csv")
def demo_csv():
    buf = io.StringIO(newline="")
    writer = csv.DictWriter(buf, fieldnames=["text", "label"])
    writer.writeheader()
    writer.writerows(demo_rows())
    return Response(buf.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=splitlab-demo.csv"})


@app.post("/api/analyze")
def analyze_csv():
    if not ALLOW_UPLOADS:
        return fail("Custom CSVs are disabled on this hosted demo. Run SplitLab locally to audit one.", 403)
    if not request.is_json:
        return fail("Send a JSON object with csv and seed.", 415)
    try:
        body = request.get_json()
        if type(body) is not dict or set(body) - {"csv", "seed"} or type(body.get("csv")) is not str:
            return fail("Provide CSV text using the csv field and an optional seed.")
        seed = seed_value(body.get("seed", 42))
        return jsonify(analyze(parse_csv(body["csv"]), seed=seed))
    except BadRequest:
        return fail("Invalid JSON body.")
    except ValueError as error:
        return fail(str(error))


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "8000")), debug=False)
