#!/usr/bin/env python3
"""Fold long test and build logs down to the lines that decide what to do next.

Kept as written: failure lines and the lines around them, file:line locations,
summary lines, the first 3 and last 10 lines. Passing-test lines are folded
wherever they appear. ANSI colour codes are stripped and
carriage-return redraws (progress bars) collapse to what the terminal would show.
Everything else becomes a marker that names the raw line range it replaced. The
raw log is saved before folding, so every fold can be reopened with a line-range
read of the saved file.

    some-test-command 2>&1 | python3 fold-log.py    # filter: stdin to stdout
    python3 fold-log.py --hook                       # Claude Code PostToolUse hook
    python3 fold-log.py --self-test                  # built-in checks

Reads stdin only and never runs commands. Python 3.8+, standard library only.
"""

import argparse
import getpass
import hashlib
import json
import os
import re
import stat
import sys
import tempfile
import time

HEADER = "[fold-log]"
HEAD, TAIL = 3, 10          # lines kept from the start and the end
BEFORE, AFTER = 2, 8        # context kept around each failure line
MAX_WIDTH = 1000            # longer kept lines are cut, with the cut length noted

ANSI_RE = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)")
PASS_RE = re.compile(r"^\s*(?:PASS\b|ok\s|✓|✔|√|\[\s*OK\s*\])|\sPASSED\b")
FAIL_RE = re.compile(
    r"\b(?:FAIL(?:ED|URES?|ING)?|ERRORS?|FATAL|PANIC)\b"
    r"|\b(?:[Ee]rror|[Ff]ailed|[Ff]ailure|[Ff]atal|panicked)\b"
    r"|\b\w+(?:Error|Exception)\b"
    r"|Traceback \(most recent call last\)"
    r"|^\s*E\s{2,}\S"                        # pytest assertion detail
    r"|^\s*(?:Expected|Received|Actual)\b"   # jest / vitest expectations
    r"|^_{3,} .+ _{3,}$"                     # pytest failing-test banner
    r"|[●✕✗✘×❌]"
    r"|^\s*not ok\b"                         # TAP
    r"|^\s*--- FAIL:"                        # go test
    r"|\berror\[E\d+\]"                      # rustc
    r"|\berror TS\d+"                        # tsc
    r"|^\s*\d+:\d+\s+error\b"                # eslint
    r"|npm ERR!"
    r"|make(?:\[\d+\])?: \*\*\*"
    r"|Segmentation fault|core dumped|\bKilled\b|out of memory"
    r"|\btimed out\b|Timeout of \d+"
)
LOC_RE = re.compile(
    r"[\w.~/\\-]+\.[A-Za-z]\w{0,7}(?::\d+(?::\d+)?|\(\d+(?:,\d+)?\))"
    r'|File "[^"]+", line \d+'
    r"|^\s+at .+:\d+:\d+\)?\s*$"
    r"|--> [^\s:]+:\d+:\d+"
)
FRAMEWORK_RE = re.compile(r"node_modules|site-packages|dist-packages|<frozen|/usr/lib/|\(node:|\binternal/")
SUMMARY_RE = re.compile(
    r"\b\d+ (?:passed|failed|failing|passing|errors?|skipped|pending|xfailed|xpassed"
    r"|warnings?|tests?|suites?|deselected|todo)\b"
    r"|^\s*(?:Tests?|Test Suites|Test Files|Snapshots|Time|Duration|Ran):?\s"
    r"|\btest result:"
    r"|^={3,}.*={3,}\s*$"
    r"|^\s*(?:OK|FAILED)(?:\s*\(.*\))?\s*$"
    r"|BUILD (?:SUCCESS(?:FUL)?|FAILED|FAILURE)"
    r"|\bexit(?:ed)? (?:code|status) \d+"
)
WARN_RE = re.compile(r"\b(?:[Ww]arning|WARNING|WARN)\b")

# Hook mode only folds output of commands that look like test, lint or build runners,
# so diffs, file dumps and other output Claude needs whole are never touched.
SEGMENT_RE = re.compile(r"&&|\|\||[;|\n]")
PREFIX_RE = re.compile(r"^(?:[\s(]|(?:time|env|nice|nohup|command)\s+|timeout\s+\S+\s+|[A-Za-z_]\w*=\S*\s+)*")
RUNNER_RE = re.compile(
    r"(?:npm|pnpm|yarn|bun)\s+(?:test|t|run|run-script|build|ci|install|i|exec)\b"
    r"|(?:npx|bunx|pnpx)\s+\S"
    r"|(?:uv|poetry|pipenv|hatch|pdm)\s+run\s+\S"
    r"|(?:python3?|py)\s+-m\s+(?:pytest|unittest|tox|nox|mypy|ruff|pylint)\b"
    r"|(?:pytest|tox|nox|mypy|ruff|pylint|jest|vitest|mocha|tsc|eslint|rspec|phpunit"
    r"|ctest|ninja|bazel|bazelisk|xcodebuild|playwright)\b"
    r"|(?:go|cargo|swift|dotnet|deno|dart|flutter|mix|zig)\s+(?:test|build|check|clippy|vet|run|nextest)\b"
    r"|(?:make|gmake|cmake)\b"
    r"|(?:\./)?(?:mvnw|gradlew|mvn|gradle)\b"
    r"|bundle\s+exec\s+\S"
)


def is_runner(command):
    for segment in SEGMENT_RE.split(command):
        if RUNNER_RE.match(PREFIX_RE.sub("", segment, count=1)):
            return True
    return False


def count_lines(data):
    return data.count(b"\n") + (0 if data.endswith(b"\n") else 1)


def clean(line):
    if "\r" in line:  # keep what a terminal shows after carriage-return redraws
        line = line.rstrip("\r").split("\r")[-1]
    return ANSI_RE.sub("", line)


def save_raw(data, save_dir):
    """Write the untouched log first so every fold stays reversible. Returns its path."""
    default = save_dir is None
    if default:
        try:
            user = getpass.getuser()
        except Exception:
            user = "user"
        save_dir = os.path.join(tempfile.gettempdir(), "fold-log-" + re.sub(r"[^\w.-]", "_", user))
    os.makedirs(save_dir, mode=0o700, exist_ok=True)
    if default and hasattr(os, "getuid"):
        st = os.lstat(save_dir)  # a shared temp dir must not hand our logs to another user
        if stat.S_ISLNK(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
            raise OSError("refusing unsafe log dir " + save_dir)
    # shortcut: raw logs are never pruned, rely on the OS temp cleaner; add pruning if disk use matters
    name = time.strftime("%Y%m%dT%H%M%S") + "-" + hashlib.sha1(data).hexdigest()[:10] + ".log"
    path = os.path.join(save_dir, name)
    if not os.path.exists(path):
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
    return path


def fold(data, max_lines, raw_ref):
    """Fold raw log bytes into text. Marker line numbers are 1-based lines of the raw log."""
    raw_lines = data.decode("utf-8", "replace").split("\n")
    if raw_lines and raw_lines[-1] == "":
        raw_lines.pop()
    lines = [clean(line) for line in raw_lines]
    n = len(lines)

    repeat = [False] * n  # runs of 3+ identical lines keep only their first line
    i = 0
    while i < n:
        j = i
        while j + 1 < n and lines[j + 1] == lines[i]:
            j += 1
        if j - i >= 2:
            for k in range(i + 1, j + 1):
                repeat[k] = True
        i = j + 1

    # passing-test lines are never worth keeping, not even as context
    passes = [bool(PASS_RE.search(line)) and not SUMMARY_RE.search(line) for line in lines]
    rank = [None] * n  # 0 always kept, then 1 (failures) beats 2, 3 and 4 under the line cap

    def mark(k, r):
        if 0 <= k < n and not repeat[k] and not passes[k] and (rank[k] is None or r < rank[k]):
            rank[k] = r

    fails, locs, summaries = [], 0, 0
    for k, line in enumerate(lines):
        if repeat[k] or passes[k] or not line.strip():
            continue
        if SUMMARY_RE.search(line):
            summaries += 1
            mark(k, 2)
        if not PASS_RE.search(line) and FAIL_RE.search(line):
            fails.append(k)
            mark(k, 1)
            for c in range(k - BEFORE, k + AFTER + 1):
                mark(c, 2)
        elif LOC_RE.search(line):
            locs += 1
            if FRAMEWORK_RE.search(line):
                mark(k, 4)
            else:
                mark(k, 2)
                mark(k + 1, 3)  # the code line printed under a stack frame
        elif WARN_RE.search(line):
            mark(k, 4)
    for k in range(min(HEAD, n)):
        mark(k, 3)
    for k in range(max(0, n - TAIL), n):
        mark(k, 0)
    last = next((k for k in range(n - 1, -1, -1) if lines[k].strip()), None)
    if last is not None and rank[last] is None and not repeat[last]:
        rank[last] = 0  # the final line is the verdict often enough to always show it

    must = [k for k in range(n) if rank[k] == 0]
    rest = sorted((k for k in range(n) if rank[k] not in (None, 0)), key=lambda k: (rank[k], k))
    keep = sorted(set(must) | set(rest[: max(0, max_lines - len(must))]))
    shown = sum(1 for k in fails if k in set(keep))

    out = []

    def gap(a, b, prev):
        size = b - a + 1
        if size == 1 and not lines[a].strip():
            out.append("")
        elif prev >= 0 and all(repeat[x] and lines[x] == lines[prev] for x in range(a, b + 1)):
            out.append(f"[... previous line repeated {size} more time{'s' * (size > 1)}: raw L{a + 1}-L{b + 1} ...]")
        else:
            out.append(f"[... {size} line{'s' * (size > 1)} folded: raw L{a + 1}-L{b + 1} ...]")

    prev = -1
    for k in keep:
        if k > prev + 1:
            gap(prev + 1, k - 1, prev)
        line = lines[k]
        if len(line) > MAX_WIDTH:
            line = line[:MAX_WIDTH] + f" [... +{len(line) - MAX_WIDTH} chars, raw L{k + 1}]"
        out.append(line)
        prev = k
    if prev < n - 1:
        gap(prev + 1, n - 1, prev)

    fail_note = f"failure-like {len(fails)}" + ("" if shown == len(fails) else f" ({shown} shown)")
    header = (f"{HEADER} {n} lines -> {len(keep)} kept | {fail_note}, locations {locs}, "
              f"summary {summaries} | raw: {raw_ref}")
    return "\n".join([header] + out)


def fold_bytes(data, opts):
    if opts.no_save:
        raw_ref = "not saved (--no-save)"
    else:
        try:
            raw_ref = save_raw(data, opts.save_dir)
        except OSError as exc:
            raw_ref = f"not saved ({exc})"
    return fold(data, opts.max_lines, raw_ref)


def run_filter(opts):
    data = sys.stdin.buffer.read()  # shortcut: whole log in memory; stream it if logs reach gigabytes
    if not data:
        return 0
    if count_lines(data) <= opts.min_lines or data.startswith(HEADER.encode()):
        sys.stdout.buffer.write(data)
    else:
        sys.stdout.write(fold_bytes(data, opts) + "\n")
    return 0


def run_hook(opts):
    """PostToolUse: replace long runner output with its fold; any problem leaves output untouched."""
    try:
        event = json.load(sys.stdin)
        command = (event.get("tool_input") or {}).get("command") or ""
        response = event.get("tool_response")
        if event.get("tool_name") != "Bash" or not isinstance(response, dict) or not is_runner(command):
            return 0
        updated, changed = dict(response), False
        for key in ("stdout", "stderr"):
            value = response.get(key)
            if isinstance(value, str) and not value.startswith(HEADER):
                data = value.encode("utf-8", "replace")
                if count_lines(data) > opts.min_lines:
                    updated[key], changed = fold_bytes(data, opts), True
        if changed:
            json.dump({"hookSpecificOutput": {"hookEventName": "PostToolUse", "updatedToolOutput": updated}},
                      sys.stdout)
    except Exception as exc:  # fail open: Claude sees the original output
        print(f"fold-log hook skipped: {exc}", file=sys.stderr)
    return 0


def self_test():
    import io
    import shutil

    opts = argparse.Namespace(max_lines=120, min_lines=60, save_dir=None, no_save=True)
    checks = 0

    def check(cond, what):
        nonlocal checks
        assert cond, what
        checks += 1

    passing = "".join(f"tests/test_api.py::test_case_{i} PASSED [{i // 4:3d}%]\n" for i in range(300))
    failure = (
        "=================================== FAILURES ===================================\n"
        "_____________________________ test_login_rejects _____________________________\n"
        "\n"
        "    def test_login_rejects():\n"
        ">       assert login('bob', 'bad') is None\n"
        "E       AssertionError: assert {'id': 7} is None\n"
        "\n"
        "tests/test_auth.py:42: AssertionError\n"
        "=========================== short test summary info ============================\n"
        "FAILED tests/test_auth.py::test_login_rejects - AssertionError: assert {'id': 7} is None\n"
        "========================= 1 failed, 300 passed in 4.21s =========================\n"
    )
    log = "platform linux -- Python 3.12.1, pytest-8.3.2\n" + passing + failure
    folded = fold_bytes(log.encode(), opts)
    lines = folded.split("\n")
    check(lines[0].startswith(HEADER + " 312 lines -> "), "header counts raw lines")
    for exact in ("E       AssertionError: assert {'id': 7} is None",
                  "tests/test_auth.py:42: AssertionError",
                  "FAILED tests/test_auth.py::test_login_rejects - AssertionError: assert {'id': 7} is None",
                  "========================= 1 failed, 300 passed in 4.21s ========================="):
        check(exact in lines, "kept byte-exact: " + exact)
    check(any(m.startswith("[... ") and "lines folded: raw L" in m for m in lines), "fold marker names raw lines")
    check(len(lines) < 60, "folded output is short")

    # markers account for every raw line exactly once
    accounted = 0
    for line in lines[1:]:
        m = re.match(r"\[\.\.\. (?:previous line repeated )?(\d+) (?:more times?|lines? folded)", line)
        accounted += int(m.group(1)) if m else 1
    check(accounted == 312, "kept lines plus folded lines equal the raw line count")

    short = b"one\ntwo\nthree\n"
    check(count_lines(short) <= opts.min_lines, "short input stays under the fold threshold")

    noisy = "\x1b[31mFAIL\x1b[0m src/a.test.ts\n" + "10%\r50%\r100%\n" + "same\n" * 200 + "Tests: 1 failed\n"
    out = fold_bytes(noisy.encode(), opts).split("\n")
    check("FAIL src/a.test.ts" in out, "ANSI colour codes stripped")
    check("100%" in out, "carriage-return redraws collapse to the final text")
    check(any("previous line repeated" in line for line in out), "repeated lines collapse into one marker")

    go = "".join(f"ok  \tgithub.com/acme/svc/mod{i}\t0.01{i % 10}s\n" for i in range(90))
    go += "--- FAIL: TestRefresh (0.00s)\n    token_test.go:57: got \"stale\", want \"fresh\"\n"
    go += "FAIL\nFAIL\tgithub.com/acme/svc/auth\t0.014s\n"
    out = fold_bytes(go.encode(), opts).split("\n")
    check(len(out) < 15, "passing package lines fold away")
    check('    token_test.go:57: got "stale", want "fresh"' in out and "FAIL\tgithub.com/acme/svc/auth\t0.014s" in out,
          "go failure and its location kept byte-exact")

    cap = fold_bytes(("FAILED x\n" * 1 + "".join(f"Error: case {i}\n" for i in range(400))).encode(), opts)
    check(len(cap.split("\n")) <= 120 + 40, "line cap holds with many failures")
    check("shown)" in cap.split("\n")[0], "header says how many failure lines were shown")

    check(is_runner("cd api && CI=1 npm test -- --watch=false"), "runner after cd and env assignment")
    check(is_runner("timeout 600 pytest -q tests/") and is_runner("python3 -m pytest"), "pytest forms")
    check(not is_runner("git diff HEAD~1") and not is_runner("cat build.log"), "non-runners are left alone")

    def hook(event):
        saved_in, saved_out = sys.stdin, sys.stdout
        sys.stdin, sys.stdout = io.StringIO(json.dumps(event)), io.StringIO()
        try:
            run_hook(opts)
            return sys.stdout.getvalue()
        finally:
            sys.stdin, sys.stdout = saved_in, saved_out

    response = {"stdout": log, "stderr": "", "interrupted": False, "isImage": False}
    result = hook({"tool_name": "Bash", "tool_input": {"command": "pytest -q"}, "tool_response": response})
    updated = json.loads(result)["hookSpecificOutput"]["updatedToolOutput"]
    check(updated["stdout"].startswith(HEADER) and updated["interrupted"] is False, "hook folds and keeps shape")
    check(set(updated) == set(response), "hook keeps every response field")
    check(hook({"tool_name": "Bash", "tool_input": {"command": "git diff"}, "tool_response": response}) == "",
          "hook leaves non-runner output alone")
    small = dict(response, stdout="2 passed\n")
    check(hook({"tool_name": "Bash", "tool_input": {"command": "pytest"}, "tool_response": small}) == "",
          "hook leaves short output alone")
    check(hook({"tool_name": "Bash"}) == "", "hook fails open on odd input")

    tmp = tempfile.mkdtemp()
    try:
        path = save_raw(log.encode(), os.path.join(tmp, "logs"))
        with open(path, "rb") as handle:
            check(handle.read() == log.encode(), "raw log saved byte-for-byte")
        check(stat.S_IMODE(os.stat(path).st_mode) & 0o077 == 0, "raw log readable by owner only")
    finally:
        shutil.rmtree(tmp)

    print(f"fold-log self-test: ok ({checks} checks)")
    return 0


def main(argv=None):
    def count(value):
        number = int(value)
        if number < 0:
            raise argparse.ArgumentTypeError("must be 0 or more")
        return number

    parser = argparse.ArgumentParser(
        description="Fold long test and build logs read from stdin; keeps failures, locations and summaries.",
        epilog="Example: npm test 2>&1 | python3 fold-log.py",
    )
    parser.add_argument("--hook", action="store_true",
                        help="read a Claude Code PostToolUse event on stdin and print updatedToolOutput JSON")
    parser.add_argument("--self-test", action="store_true", help="run built-in checks and exit")
    parser.add_argument("--max-lines", type=count, default=120, help="cap on kept lines (default 120)")
    parser.add_argument("--min-lines", type=count, default=60,
                        help="pass input of this many lines or fewer through unchanged (default 60)")
    parser.add_argument("--save-dir", help="folder for raw logs (default: a private folder in the temp dir)")
    parser.add_argument("--no-save", action="store_true", help="skip saving the raw log; folds become irreversible")
    opts = parser.parse_args(argv)
    if opts.self_test:
        return self_test()
    return run_hook(opts) if opts.hook else run_filter(opts)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except BrokenPipeError:
        sys.exit(0)
