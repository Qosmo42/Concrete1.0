import sys

sys.dont_write_bytecode = True  # 不產生 __pycache__ 資料夾

import json  # noqa: E402
import os  # noqa: E402
import random  # noqa: E402
import re  # noqa: E402

from flask import Flask, abort, jsonify, render_template, request, send_from_directory  # noqa: E402

from judge import judge  # noqa: E402

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROBLEM_DIR = os.path.join(BASE_DIR, "problems")

CATEGORY_NAMES = {
    1: "基本程式設計", 2: "選擇敘述", 3: "迴圈敘述", 4: "進階控制流程",
    5: "函式", 6: "串列 (List)", 7: "數組、集合與詞典", 8: "字串處理", 9: "檔案與異常處理",
}

# 加油打氣的話：依結果隨機挑一句
CHEERS = {
    "home": [
        "今天也來寫幾題吧！每一題答對都是實力的累積 💪",
        "寫程式就像練肌肉，練越多越強壯！",
        "不怕錯，只怕不試。按下評分，看看自己進步了多少 🚀",
        "TQC+ 證照就在前方，一題一題慢慢來！",
        "Bug 是程式設計師最好的老師 🐛📚",
    ],
    "ac": [
        "太強了！全部通過 🎉",
        "完美全對！給自己一個掌聲 👏",
        "一次就過，你是天才嗎？✨",
        "漂亮！這題已經被你征服了 🏆",
        "穩穩的！繼續挑戰下一題吧 🚀",
    ],
    "almost": [
        "差一點點就全對了，再檢查一下邊界情況！",
        "已經過了大半，勝利就在眼前 💪",
        "很接近了！看看紅色那幾行哪裡不一樣 🔍",
    ],
    "wa": [
        "沒關係，錯誤是成功的前一步！看看紅色的地方哪裡不一樣 🔍",
        "別灰心，每個高手都是從錯誤開始的 💪",
        "深呼吸，對照一下標準答案的輸出，你一定可以的！",
        "Debug 也是一種修煉，加油！🔧",
        "失敗不可怕，放棄才可怕。再試一次吧！",
    ],
}


def cheer(kind):
    return random.choice(CHEERS[kind])


def cheer_for(passed, total):
    if passed == total:
        return cheer("ac")
    if passed * 2 >= total:
        return cheer("almost")
    return cheer("wa")


app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 上傳上限 5 MB


def read_text(path):
    with open(path, encoding="utf-8-sig") as f:
        return f.read()


HEADINGS = re.compile(r"^(輸入說明|輸出說明|範例輸入\d*|範例輸出\d*|輸入與輸出會交雜.*)\s*$")


def parse_description(doc):
    """把題目說明拆成：設計說明、輸入說明、輸出說明、範例（輸入/輸出成對）。"""
    info = {"design": "", "input": "", "output": "", "samples": [], "interleaved": []}
    m = re.search(r"2\. 設計說明：\s*\n(.*?)(?=\n3\. 輸入輸出：|\Z)", doc, re.S)
    if m:
        info["design"] = m.group(1).strip()
    io_part = doc.split("3. 輸入輸出：", 1)[-1]
    current, buf, blocks = None, [], []
    for line in io_part.split("\n"):
        if HEADINGS.match(line.strip()):
            if current:
                blocks.append((current, "\n".join(buf).strip("\n")))
            current, buf = line.strip(), []
        elif current:
            buf.append(line)
    if current:
        blocks.append((current, "\n".join(buf).strip("\n")))
    pairs = {}
    for head, body in blocks:
        if head == "輸入說明":
            info["input"] = body.strip()
        elif head == "輸出說明":
            info["output"] = body.strip()
        elif head.startswith("輸入與輸出會交雜"):
            if body.strip().startswith("下圖"):  # 原題範例只有圖片
                continue
            info["interleaved"].append(body)
        else:
            key = re.sub(r"\D", "", head) or "1"
            side = "input" if head.startswith("範例輸入") else "output"
            pairs.setdefault(key, {})[side] = body
    info["samples"] = [pairs[k] for k in sorted(pairs, key=int)]
    return info


def load_problems():
    """讀取 problems/ 底下每一題的 problem.json、標準答案與資料檔。"""
    problems = {}
    for num in sorted(os.listdir(PROBLEM_DIR)):
        folder = os.path.join(PROBLEM_DIR, num)
        meta = os.path.join(folder, "problem.json")
        if not os.path.isfile(meta):
            continue
        with open(meta, encoding="utf-8") as f:
            p = json.load(f)
        p["folder"] = folder
        p["info"] = parse_description(p["description"])
        data_dir = os.path.join(folder, "data")
        p["data_files"] = {}
        if os.path.isdir(data_dir):
            for name in sorted(os.listdir(data_dir)):
                p["data_files"][name] = read_text(os.path.join(data_dir, name))
        p["samples"] = [k for k in ("answer", "template")
                        if os.path.exists(os.path.join(folder, k + ".py"))]
        # 左側清單的小標籤：寫檔 / 讀檔 / I/O
        answer = read_text(os.path.join(folder, "answer.py"))
        if re.search(r"""open\([^)]*['"][wa]['"]""", answer):
            p["io_tag"] = "寫檔"
        elif "open(" in answer:
            p["io_tag"] = "讀檔"
        else:
            p["io_tag"] = "I/O"
        problems[num] = p
    return problems


PROBLEMS = load_problems()


def by_category():
    groups = {}
    for p in PROBLEMS.values():
        groups.setdefault(p["category"], []).append(p)
    return [(c, CATEGORY_NAMES.get(c, ""), groups[c]) for c in sorted(groups)]


@app.context_processor
def sidebar():
    """每一頁的左側題目清單都需要題目分類資料。"""
    return {"sidebar_groups": by_category()}


def get_code(field):
    """優先使用上傳的 .py 檔，沒有的話使用文字框貼上的程式碼。"""
    upload = request.files.get(field + "_file")
    if upload and upload.filename:
        return upload.read().decode("utf-8-sig", errors="replace"), upload.filename
    return request.form.get(field, ""), "貼上的程式碼"


def split_blocks(raw):
    """多組輸入用一行 ===== 隔開。"""
    raw = raw.replace("\r\n", "\n")
    if not raw.strip():
        return []
    return [b.strip("\n") + "\n" for b in re.split(r"\n?=====\n?", raw) if b.strip()]


def testcases_for(problem, extra_stdin=""):
    cases = [dict(c) for c in problem["testcases"]] + [{"stdin": s} for s in split_blocks(extra_stdin)]
    for c in cases:
        # 測資有自己的資料檔就用自己的，否則用題目預設的資料檔
        c["files"] = {**problem["data_files"], **c.get("files", {})}
    return cases


def run_problem(problem, code, strict=False, extra_stdin=""):
    answer = read_text(os.path.join(problem["folder"], "answer.py"))
    return judge(answer, code, testcases_for(problem, extra_stdin), strict)


@app.route("/")
def index():
    return render_template("index.html", groups=by_category(), total=len(PROBLEMS),
                           cheer=cheer("home"))


@app.route("/problem/<num>")
def problem_page(num):
    if num not in PROBLEMS:
        abort(404)
    return render_template("problem.html", p=PROBLEMS[num],
                           cat_name=CATEGORY_NAMES.get(PROBLEMS[num]["category"], ""))


@app.route("/code/<num>/<kind>")
def sample_code(num, kind):
    """回傳程式碼：answer 標準答案、template 題目檔 PYDxxx.py。"""
    if num not in PROBLEMS:
        abort(404)
    if kind in ("answer", "template"):
        path = os.path.join(PROBLEMS[num]["folder"], kind + ".py")
    else:
        abort(404)
    if not os.path.exists(path):
        abort(404)
    return jsonify(code=read_text(path))


@app.route("/download/<num>/<name>")
def download_data(num, name):
    if num not in PROBLEMS:
        abort(404)
    if name == f"PYD{num}.py":
        return send_from_directory(PROBLEMS[num]["folder"], "template.py",
                                   as_attachment=True, download_name=name)
    return send_from_directory(os.path.join(PROBLEMS[num]["folder"], "data"), name, as_attachment=True)


@app.route("/judge/<num>", methods=["POST"])
def judge_problem(num):
    """單題模式：受測程式 vs 該題標準答案。"""
    if num not in PROBLEMS:
        abort(404)
    p = PROBLEMS[num]
    code, filename = get_code("code")
    if not code.strip():
        return render_template("problem.html", p=p, error="請先上傳或貼上要評分的程式碼。",
                               cat_name=CATEGORY_NAMES.get(p["category"], ""))
    strict = request.form.get("strict") == "on"
    results = run_problem(p, code, strict, request.form.get("extra_stdin", ""))
    return render_template("result.html", title=f"{num} {p['title']}", results=results,
                           filename=filename, code=code, strict=strict,
                           back=f"/problem/{num}", current=num,
                           cheer=cheer_for(sum(r.passed for r in results), len(results)))


@app.route("/batch", methods=["POST"])
def batch():
    """批次模式：一次上傳多支 PYA101.py、PYA902.py…，依檔名中的題號自動對應題目。"""
    strict = request.form.get("strict") == "on"
    rows, unknown = [], []
    for upload in request.files.getlist("files"):
        if not upload.filename:
            continue
        name = os.path.basename(upload.filename)
        m = re.search(r"(\d{3})", name)
        if not m or m.group(1) not in PROBLEMS:
            unknown.append(name)
            continue
        p = PROBLEMS[m.group(1)]
        code = upload.read().decode("utf-8-sig", errors="replace")
        results = run_problem(p, code, strict)
        rows.append({"p": p, "filename": name, "results": results,
                     "passed": sum(r.passed for r in results)})
    rows.sort(key=lambda r: r["p"]["number"])
    n_ac = sum(r["passed"] == len(r["results"]) for r in rows)
    return render_template("batch.html", rows=rows, unknown=unknown, strict=strict,
                           cheer=cheer_for(n_ac, len(rows)) if rows else "")


if __name__ == "__main__":
    app.run(debug=True, port=5000)
