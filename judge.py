"""PyJudge 的核心：執行兩支 .py，並比對螢幕輸出與寫入的檔案內容。

概念與 compare.bat 相同：
    python 標準答案.py < in.txt > ans.txt
    python 學生程式.py < in.txt > out.txt
    fc ans.txt out.txt
只是改用 Python 的 subprocess 與 difflib 來做，並把結果交給網頁顯示。
"""

import difflib
import os
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field

TIMEOUT = 5  # 每支程式最多執行幾秒


@dataclass
class RunResult:
    stdout: str = ""
    stderr: str = ""
    files: dict = field(default_factory=dict)  # 檔名 -> 內容（None 代表沒產生檔案）
    timeout: bool = False
    returncode: int = 0


@dataclass
class Compare:
    name: str  # 比對項目名稱，例如「螢幕輸出」或「write.txt」
    expected: str
    actual: str
    passed: bool
    diff: list  # [(類型, 標準答案那一行, 受測程式那一行, 行號)]


@dataclass
class CaseResult:
    index: int
    stdin: str
    input_files: dict
    expected_run: RunResult
    actual_run: RunResult
    compares: list
    passed: bool


def normalize(text, strict=False):
    """一般模式忽略每行行尾空白與檔案結尾多餘的空行（與多數 judge 相同）。"""
    if text is None:
        return None
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if strict:
        return text
    lines = [line.rstrip() for line in text.split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def run_program(code, stdin="", input_files=None):
    """在一個暫存資料夾裡執行程式，回傳螢幕輸出與資料夾裡所有檔案的內容。"""
    with tempfile.TemporaryDirectory(prefix="pyjudge_") as work:
        for name, content in (input_files or {}).items():
            with open(os.path.join(work, name), "w", encoding="utf-8", newline="") as f:
                f.write(content)
        src = os.path.join(work, "main.py")
        with open(src, "w", encoding="utf-8") as f:
            f.write(code)

        env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUTF8="1")
        result = RunResult()
        try:
            proc = subprocess.run(
                [sys.executable, "-I", src],
                input=stdin.encode("utf-8"),
                capture_output=True,
                cwd=work,
                env=env,
                timeout=TIMEOUT,
            )
            result.stdout = proc.stdout.decode("utf-8", errors="replace")
            result.stderr = proc.stderr.decode("utf-8", errors="replace")
            result.returncode = proc.returncode
        except subprocess.TimeoutExpired:
            result.timeout = True
            result.stderr = f"執行超過 {TIMEOUT} 秒，已強制停止（可能是無窮迴圈或在等待輸入）。"

        for name in sorted(os.listdir(work)):
            path = os.path.join(work, name)
            if name != "main.py" and os.path.isfile(path):
                with open(path, encoding="utf-8", errors="replace") as f:
                    result.files[name] = f.read()
        return result


def changed_files(input_files, *runs):
    """找出任一支程式新建立或修改過的檔案，這些就是要比對的輸出檔。"""
    names = set()
    for run in runs:
        for name, content in run.files.items():
            if input_files.get(name) != content:
                names.add(name)
    return sorted(names)


def line_diff(expected, actual):
    """逐行比較，回傳給網頁用的表格資料。"""
    exp_lines = expected.split("\n") if expected else []
    act_lines = actual.split("\n") if actual else []
    rows = []
    matcher = difflib.SequenceMatcher(a=exp_lines, b=act_lines, autojunk=False)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                rows.append(("same", exp_lines[i1 + k], act_lines[j1 + k], i1 + k + 1))
        else:
            span = max(i2 - i1, j2 - j1)
            for k in range(span):
                e = exp_lines[i1 + k] if i1 + k < i2 else None
                a = act_lines[j1 + k] if j1 + k < j2 else None
                rows.append(("diff", e, a, i1 + k + 1 if e is not None else ""))
    return rows


def compare_text(name, expected, actual, strict=False):
    if expected is None and actual is None:
        return Compare(name, "", "", True, [])
    exp_n = normalize(expected, strict)
    act_n = normalize(actual, strict)
    if actual is None:
        return Compare(name, exp_n, "(沒有產生這個檔案)", False,
                       line_diff(exp_n, ""))
    if expected is None:
        return Compare(name, "(標準答案沒有產生這個檔案)", act_n, False,
                       line_diff("", act_n))
    return Compare(name, exp_n, act_n, exp_n == act_n, line_diff(exp_n, act_n))


def judge(expected_code, actual_code, testcases, strict=False):
    """用同一組測資分別執行兩支程式，逐一比對螢幕輸出與寫出的檔案。"""
    results = []
    for i, case in enumerate(testcases, start=1):
        stdin = case.get("stdin", "")
        files = case.get("files", {})
        exp = run_program(expected_code, stdin, files)
        act = run_program(actual_code, stdin, files)

        compares = [compare_text("螢幕輸出", exp.stdout, act.stdout, strict)]
        for name in changed_files(files, exp, act):
            compares.append(compare_text(f"檔案 {name}", exp.files.get(name),
                                         act.files.get(name), strict))
        passed = (all(c.passed for c in compares)
                  and not act.timeout and act.returncode == 0)
        results.append(CaseResult(i, stdin, files, exp, act, compares, passed))
    return results
