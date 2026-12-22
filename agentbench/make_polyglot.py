"""Build one suite per Aider Polyglot Python exercise.

usage: python3 make_polyglot.py PATH_TO_polyglot-benchmark [OUT=suites/polyglot]
The agent sees the stub, the tests and .docs; .meta (with reference solutions) is left out.
"""
import json, os, shutil, sys

src_root = os.path.join(sys.argv[1], "python/exercises/practice")
out = sys.argv[2] if len(sys.argv) > 2 else "suites/polyglot"
for ex in sorted(os.listdir(src_root)):
    src = os.path.join(src_root, ex)
    cfg = json.load(open(f"{src}/.meta/config.json"))["files"]
    dst = f"{out}/{ex}/base"
    os.makedirs(dst)
    for f in cfg["solution"] + cfg["test"]:
        shutil.copy(f"{src}/{f}", dst)
    shutil.copytree(f"{src}/.docs", f"{dst}/.docs")
    instr = "".join(open(f"{src}/.docs/{n}").read() + "\n" for n in ("introduction.md", "instructions.md", "instructions.append.md") if os.path.exists(f"{src}/.docs/{n}"))
    tests = " ".join(t[:-3] for t in cfg["test"])
    prompt = (instr + "\n####\n\nUse the above instructions to modify the supplied files: " + ", ".join(cfg["solution"]) +
              ". Don't change the names of existing functions or classes, as they may be referenced from other code like unit tests, etc. "
              "Only use standard Python libraries, don't install any packages. Do not modify the test file. "
              f"You can run the tests with `python -m unittest {tests}`.")
    json.dump([prompt], open(f"{out}/{ex}/tasks.json", "w"))
    json.dump({"tests": cfg["test"], "solution": cfg["solution"]}, open(f"{out}/{ex}/meta.json", "w"))
print(len(os.listdir(out)), "suites in", out)
