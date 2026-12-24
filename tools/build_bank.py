"""把老師提供的 TQC_python 題庫轉成 PyJudge 的題目資料夾。

用法：
    python tools/build_bank.py <TQC_python-master 資料夾>

每一題的 NNN.py 開頭的說明字串 (docstring) 裡有題目說明、範例輸入與範例輸出，
後面接著標準答案。這支程式會：
  1. 取出題目標題與說明。
  2. 取出所有「範例輸入」當作測資；
     「輸入與輸出會交雜」的題目（輸入、輸出寫在一起），
     會一邊執行標準答案一邊對照範例，把 input() 讀到的那幾行挑出來當作輸入。
  3. 把 PYDNNN_read.txt 之類的資料檔改回程式用的檔名（read.txt），放進題目資料夾。
  4. 加上 tools/extra_tests.py 裡的補充測資。
  5. 產生 problems/NNN/problem.json、answer.py、template.py（PYD 題目檔）。
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from extra_tests import EXTRA  # noqa: E402  補充測資

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "problems")

# 範例只放在圖片裡、無法從文字取出的題目，手動補上測資
MANUAL = {
    "610": ["18\n20\n22\n25\n27\n24\n19\n21\n23\n30\n28\n26\n"],
}

# 交雜題用的執行器：攔截 input() 與 print()，依照範例逐行對照，
# 把「程式在等輸入時那一行剩下的文字」記錄成輸入。
HARNESS = r'''
import builtins, io, json, sys
lines = json.load(open(sys.argv[2], encoding="utf-8"))
state = {"row": 0, "col": ""}
taken = []
real = sys.stdout

class Tracker(io.TextIOBase):
    def write(self, s):
        for ch in s:
            if ch == "\n":
                state["row"] += 1
                state["col"] = ""
            else:
                state["col"] += ch
        return len(s)

sys.stdout = Tracker()

def fake_input(prompt=""):
    sys.stdout.write(str(prompt))
    if state["row"] >= len(lines):
        raise EOFError
    line = lines[state["row"]]
    shown = state["col"]
    if line.startswith(shown):
        value = line[len(shown):]
    elif line.rstrip().startswith(shown.rstrip()):
        value = line.rstrip()[len(shown.rstrip()):].lstrip()
    else:
        value = line
    taken.append(value.strip())
    state["row"] += 1
    state["col"] = ""
    return value.strip()

builtins.input = fake_input
try:
    exec(compile(open(sys.argv[1], encoding="utf-8").read(), "answer", "exec"), {"__name__": "__main__"})
finally:
    real.write(json.dumps(taken))
'''


def split_doc(source):
    m = re.match(r"\s*'''(.*?)'''\s*\n?(.*)", source, re.S)
    return m.group(1).strip("\n"), m.group(2)


def parse_title(doc, num):
    m = re.search(r"TQC\+\s*程式語言Python\s*(\d+)\s*(.+)", doc)
    return m.group(2).strip() if m else f"第 {num} 題"


def sample_inputs(doc):
    """回傳 (一般範例輸入清單, 交雜範例文字清單或 None)。"""
    io_part = doc.split("3. 輸入輸出：", 1)[-1]
    if "交雜" in io_part:
        # 可能有好幾段「輸入與輸出會交雜如下 1、2…」，每段各是一組範例
        chunks = re.split(r"[^\n]*交雜[^\n]*\n", io_part)[1:]
        return [], [c.strip("\n") for c in chunks if c.strip()]
    cases = []
    for m in re.finditer(r"範例輸入\d*\s*\n(.*?)(?=\n範例輸出|\Z)", io_part, re.S):
        text = m.group(1).strip("\n")
        if text.strip() == "無":
            text = ""
        cases.append(text + "\n" if text else "")
    return cases, None


def extract_interleaved(answer_path, transcript, data_files):
    with tempfile.TemporaryDirectory() as work:
        for name, src in data_files.items():
            shutil.copy(src, os.path.join(work, name))
        h = os.path.join(work, "_harness.py")
        t = os.path.join(work, "_lines.json")
        with open(h, "w", encoding="utf-8") as f:
            f.write(HARNESS)
        with open(t, "w", encoding="utf-8") as f:
            json.dump(transcript.split("\n"), f)
        p = subprocess.run([sys.executable, h, answer_path, t], cwd=work,
                           capture_output=True, text=True, encoding="utf-8", timeout=10)
        if p.returncode != 0:
            raise RuntimeError(p.stderr)
        return "\n".join(json.loads(p.stdout)) + "\n"


def main(src_root):
    os.makedirs(OUT, exist_ok=True)
    report = []
    for cat in range(1, 10):
        folder = os.path.join(src_root, str(cat))
        for name in sorted(os.listdir(folder)):
            m = re.fullmatch(r"(\d{3})\.py", name)
            if not m:
                continue
            num = m.group(1)
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                doc, answer = split_doc(f.read())

            dest = os.path.join(OUT, num)
            os.makedirs(dest, exist_ok=True)
            # 有些題目放了兩種解法（中間空三行），第一種當標準答案，第二種存成 alt.py
            parts = [p.strip() for p in answer.split("\n\n\n") if p.strip()]
            with open(os.path.join(dest, "answer.py"), "w", encoding="utf-8") as f:
                f.write(parts[0] + "\n")
            if len(parts) > 1:
                with open(os.path.join(dest, "alt.py"), "w", encoding="utf-8") as f:
                    f.write("\n\n".join(parts[1:]) + "\n")
            tpl = os.path.join(folder, f"PYD{num}.py")
            if os.path.exists(tpl):
                shutil.copy(tpl, os.path.join(dest, "template.py"))

            # 資料檔：PYD904_read.txt -> read.txt
            data_files = {}
            for other in os.listdir(folder):
                dm = re.fullmatch(rf"PYD{num}_(.+)", other)
                if dm:
                    data_files[dm.group(1)] = os.path.join(folder, other)
            data_dir = os.path.join(dest, "data")
            if data_files:
                os.makedirs(data_dir, exist_ok=True)
                for target, src in data_files.items():
                    shutil.copy(src, os.path.join(data_dir, target))

            cases, transcript = sample_inputs(doc)
            if transcript is not None:
                cases = []
                for t in transcript:
                    try:
                        cases.append(extract_interleaved(
                            os.path.join(dest, "answer.py"), t, data_files))
                    except Exception as e:  # noqa: BLE001
                        print(f"!! {num} 交雜範例解析失敗：{str(e).strip().splitlines()[-1]}")
            if num in MANUAL:
                cases = MANUAL[num]
            cases += EXTRA.get(num, [])

            if not cases:
                cases = [""]
            meta = {
                "number": num,
                "category": cat,
                "title": parse_title(doc, num),
                "description": doc,
                "testcases": [c if isinstance(c, dict) else {"stdin": c} for c in cases],
            }
            with open(os.path.join(dest, "problem.json"), "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            report.append(f"{num} {meta['title']}: {len(cases)} 組測資"
                          + (f"，資料檔 {', '.join(data_files)}" if data_files else ""))
    print("\n".join(report))
    print(f"共 {len(report)} 題")


if __name__ == "__main__":
    main(sys.argv[1])
