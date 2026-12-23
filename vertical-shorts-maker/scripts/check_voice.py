# -*- coding: utf-8 -*-
"""配音驗證 v0.11（2026-12-20）：把做好的影片轉成文字，跟 project.json 的旁白比對，列出要人重聽的地方。

用法：python -X utf8 check_voice.py --config project.json --video 成品/影片.mp4
需要 faster-whisper（選用）：python -m pip install faster-whisper
第一次執行會下載辨識模型，之後都在自己的電腦上跑，聲音不會上傳。
限制：同音字、AI 聽錯也會列出來；語氣、多音字唸錯不一定抓得到，最後還是要人聽。
"""
import argparse
import difflib
import json
import re
import sys
from pathlib import Path

D = {c: i for i, c in enumerate("零一二三四五六七八九")} | {"〇": 0, "兩": 2}
U = {"十": 10, "百": 100, "千": 1000}


def cn2num(m):
    """四百八十七 → 487；二零二二 → 2022；99萬3千 → 993000。單一個字（例如「一艘」）不換。"""
    s = m.group()
    if len(s) == 1 or not re.search(r"[\d零〇一二兩三四五六七八九]", s):
        return s
    if not re.search("[十百千萬]", s):
        return "".join(str(D.get(c, c)) for c in s)
    total = sec = 0
    cur = None
    for tok in re.findall(r"\d+|.", s):
        if tok.isdigit():
            cur = int(tok)
        elif tok in D:
            cur = D[tok]
        elif tok in U:
            sec += (1 if cur is None else cur) * U[tok]
            cur = None
        else:
            total += (sec + (cur or 0)) * 10000
            sec, cur = 0, None
    return str(total + sec + (cur or 0))


def norm(chars):
    """[(字, 時間)] → 去標點、統一數字寫法，時間跟著走。"""
    chars = [(c.lower(), t) for c, t in chars if re.match(r"[0-9A-Za-z\u4e00-\u9fff]", c)]
    s = "".join(c for c, _ in chars)
    out, i = [], 0
    for m in re.finditer(r"[\d零〇一二兩三四五六七八九十百千萬]+", s):
        out += chars[i:m.start()] + [(c, chars[m.start()][1]) for c in cn2num(m)]
        i = m.end()
    return out + chars[i:]


def compare(script, heard):
    """回傳 [(秒數, 腳本, 聽到)]，前後各帶幾個字方便找。"""
    a, b = "".join(c for c, _ in script), "".join(c for c, _ in heard)
    ops = [o for o in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if o[0] != "equal"]
    groups = []
    for _, i1, i2, j1, j2 in ops:
        if groups and i1 - groups[-1][1] <= 2:  # 隔很近的併成一處
            groups[-1][1], groups[-1][3] = i2, j2
        else:
            groups.append([i1, i2, j1, j2])
    rows = []
    for i1, i2, j1, j2 in groups:
        t = heard[min(j1, len(heard) - 1)][1] if heard else 0
        rows.append((t, f"{a[max(0, i1 - 4):i1]}【{a[i1:i2]}】{a[i2:i2 + 4]}", f"{b[max(0, j1 - 4):j1]}【{b[j1:j2]}】{b[j2:j2 + 4]}"))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", required=True, help="影片資料夾的 project.json")
    ap.add_argument("--video", required=True, help="做好的影片，或一個旁白音檔")
    ap.add_argument("--model", default="small", help="辨識模型：small（預設）、medium 較準也較慢")
    a = ap.parse_args()
    if not Path(a.video).is_file():
        sys.exit(f"找不到影片：{a.video}")
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.exit("還沒裝 faster-whisper。先問使用者要不要裝：python -m pip install faster-whisper")
    cfg = json.loads(Path(a.config).read_text(encoding="utf-8-sig"))
    script = norm([(c, 0) for sc in cfg["scenes"] for c in sc.get("narration", "")])
    if not script:
        sys.exit("project.json 裡沒有旁白")
    segs, _ = WhisperModel(a.model, device="cpu", compute_type="int8").transcribe(
        a.video, language="zh", word_timestamps=True, initial_prompt="以下是臺灣繁體中文的旁白。")
    heard = norm([(c, w.start) for s in segs for w in (s.words or []) for c in w.word])
    rows = compare(script, heard)
    print(f"腳本 {len(script)} 字，聽到 {len(heard)} 字，有 {len(rows)} 處不同。")
    for t, x, y in rows:
        print(f"- {int(t) // 60}:{int(t) % 60:02d}　腳本：{x}　聽到：{y}")
    print("不同的地方請人重聽。可能是唸錯，也可能只是 AI 聽成同音字。" if rows else "沒有發現不同，還是要請人從頭聽一遍。")


if __name__ == "__main__":
    main()
