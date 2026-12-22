"""Local web page for DotForge. Run: python app.py, then open http://127.0.0.1:5000"""
import threading
import uuid
from pathlib import Path

from flask import Flask, abort, jsonify, render_template, request, send_file

from dotforge import COLORS, SIZES, STYLES, render

WORK = Path(__file__).resolve().parent / "work"
WORK.mkdir(exist_ok=True)
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 500 * 1024 * 1024
jobs, one_at_a_time = {}, threading.Lock()


def run(job, src, dst, options):
    state = jobs[job]
    try:
        with one_at_a_time:
            render(str(src), str(dst), progress=lambda p: state.update(progress=p), **options)
        state["status"] = "done"
    except Exception as e:
        state.update(status="error", message=str(e))
    finally:
        src.unlink(missing_ok=True)


@app.get("/")
def home():
    return render_template("index.html", styles=STYLES, sizes=list(SIZES), colors=list(COLORS))


@app.post("/render")
def start():
    f = request.files.get("video")
    size, color, dot = request.form.get("size"), request.form.get("color"), request.form.get("dot", "")
    style = request.form.get("style", "dots")
    if style not in STYLES or not f or not f.filename or size not in SIZES or color not in COLORS or dot not in {"2", "3", "4", "5", "6"}:
        abort(400)
    job = uuid.uuid4().hex
    src, dst = WORK / f"{job}.in", WORK / f"{job}.mp4"
    f.save(src)
    jobs[job] = {"status": "working", "progress": 0}
    threading.Thread(target=run, args=(job, src, dst, {"size": size, "color": color, "dot": int(dot), "style": style}), daemon=True).start()
    return jsonify(job=job)


@app.get("/status/<job>")
def status(job):
    return jsonify(jobs.get(job) or abort(404))


@app.get("/result/<job>")
def result(job):
    if jobs.get(job, {}).get("status") != "done":
        abort(404)
    return send_file(WORK / f"{job}.mp4", mimetype="video/mp4", conditional=True,
                     as_attachment="download" in request.args, download_name="dotforge.mp4")


if __name__ == "__main__":
    print("Open http://127.0.0.1:5000")
    app.run(host="127.0.0.1", port=5000, threaded=True)
