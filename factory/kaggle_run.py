"""Run a job on Kaggle's free GPU and report progress to the control room.

  python factory/kaggle_run.py push  FOLDER "Label"     push the kernel in FOLDER, then watch it
  python factory/kaggle_run.py watch KERNEL "Label"     watch an already pushed kernel (user/slug)
Output files land in out/<slug>/.
"""
import json, os, pathlib, subprocess, sys, time
from common import ROOT, Supabase, env, log
from jobs import Jobs

KAGGLE = str(ROOT / ".venv" / "bin" / "kaggle") if (ROOT / ".venv" / "bin" / "kaggle").exists() else "kaggle"
EXPECTED_RUN_S = 20 * 60          # first guess for a GPU run; replaced by real timings once we have them


def kg(*args):
    p = subprocess.run([KAGGLE, *args], capture_output=True, text=True)
    return (p.stdout + p.stderr).strip()


def status(kernel):
    """Only trust a real status line; network hiccups or rate limits return UNKNOWN and we simply check again."""
    for line in reversed(kg("kernels", "status", kernel).splitlines()):
        if "has status" in line:
            for k in ("QUEUED", "RUNNING", "COMPLETE", "ERROR", "CANCEL"):
                if k in line.upper():
                    return k
    return "UNKNOWN"


def watch(kernel, label, jobs, jid, max_wait_s=3 * 3600):
    t0, run_t0 = time.time(), None
    while time.time() - t0 < max_wait_s:
        st = status(kernel)
        waited = int((time.time() - t0) / 60)
        if st == "QUEUED":
            jobs.update(jid, stage=f"Waiting for a free GPU ({waited} min so far)", progress=min(18, 5 + waited / 4))
        elif st == "RUNNING":
            run_t0 = run_t0 or time.time()
            frac = (time.time() - run_t0) / EXPECTED_RUN_S
            jobs.update(jid, stage="Making the video on the GPU", progress=20 + 65 * min(0.98, frac))
        elif st == "COMPLETE":
            jobs.update(jid, stage="Downloading the result", progress=90)
            out = ROOT / "out" / kernel.split("/")[-1]
            out.mkdir(parents=True, exist_ok=True)
            kg("kernels", "output", kernel, "-p", str(out))
            jobs.done(jid, stage="Finished")
            log("done:", out)
            return out
        elif st in ("ERROR", "CANCEL"):
            out = ROOT / "out" / kernel.split("/")[-1]
            out.mkdir(parents=True, exist_ok=True)
            kg("kernels", "output", kernel, "-p", str(out))
            logs = sorted(out.glob("*.log"))
            tail = logs[0].read_text()[-600:] if logs else st
            jobs.fail(jid, f"Kaggle {st.lower()}: {tail}")
            raise SystemExit(f"kernel {st}")
        time.sleep(30)
    jobs.fail(jid, "Gave up waiting after 3 hours")
    raise SystemExit("timeout")


if __name__ == "__main__":
    mode, target, label = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "GPU job"
    jobs = Jobs(Supabase())
    if mode == "push":
        meta = json.loads((pathlib.Path(target) / "kernel-metadata.json").read_text())
        kernel = meta["id"]
        jid = jobs.start("gpu", label, "Sending the job to Kaggle", 3)
        msg = kg("kernels", "push", "-p", target, "--accelerator", "NvidiaTeslaT4")
        if "successfully" not in msg.lower():
            jobs.fail(jid, msg)
            raise SystemExit(msg)
    else:
        kernel = target
        jid = jobs.start("gpu", label, "Checking on Kaggle", 5)
    watch(kernel, label, jobs, jid)
