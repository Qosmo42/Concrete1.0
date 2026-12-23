#!/usr/bin/env python3
"""旁白產生工具 v0.9（2026-12-20）

照 project.json 的 narration，一個鏡頭產生一個 wav，並自動填進 audio 欄位。
做過而且沒改過的鏡頭會跳過；使用者自己的錄音不會被覆蓋。

  python -X utf8 make_voice.py --config project.json --engine gemini --only 第一鏡的id
  python -X utf8 make_voice.py --config project.json --engine gemini
  python -X utf8 make_voice.py --config project.json --engine breezyvoice --ref 參考音.wav --ref-text "參考音的逐字稿"
"""
import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

GEMINI_MODEL = "gemini-3.8-flash-tts"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
GEMINI_WAIT = 21  # 免費層每分鐘約 3 次


def gemini_key():
    key = os.environ.get("GEMINI_API_KEY", "")
    if not key and os.name == "nt":  # 剛設定好、程式還沒重開時，直接讀使用者環境變數
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
                key = winreg.QueryValueEx(k, "GEMINI_API_KEY")[0]
        except OSError:
            pass
    if not key:
        sys.exit("找不到環境變數 GEMINI_API_KEY，設定方法見 references/voice.md。")
    return key.strip()


def gemini_tts(text, voice, style, key):
    content = {"type": "text", "text": text}
    if style:
        content["annotations"] = [{"type": "speech_metadata", "style": style}]
    body = {"model": GEMINI_MODEL, "input": [{"type": "user_input", "content": [content]}],
            "response_format": {"type": "audio", "mime_type": "audio/wav"},
            "generation_config": {"speech_config": [{"voice": voice}]}, "store": False}
    req = urllib.request.Request(GEMINI_URL, json.dumps(body).encode(),
                                 {"Content-Type": "application/json", "x-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 429:
            sys.exit("Gemini 的次數用完了（每分鐘或每天的上限）。已完成的音檔有保留，晚點再執行會接著做。")
        sys.exit(f"Gemini 回傳錯誤 {e.code}：{e.read().decode(errors='replace').replace(key, '***')[:400]}")
    except urllib.error.URLError as e:
        sys.exit(f"連不到 Gemini：{e.reason}")
    audio = [p for s in data.get("steps", []) if s.get("type") == "model_output"
             for p in s.get("content", []) if p.get("type") == "audio"]
    wav = base64.b64decode(audio[0]["data"]) if audio else b""
    if wav[:4] != b"RIFF":
        sys.exit("Gemini 沒有回傳聲音，請再執行一次。")
    return wav


def run_breezy(jobs, args, out_dir):
    home = Path(args.breezy_dir or os.environ.get("BREEZYVOICE_DIR", r"C:\AI\BreezyVoice"))
    code = home / "code" if (home / "code").is_dir() else home
    py = next((p for p in (home / "venv/Scripts/python.exe", home / ".venv/Scripts/python.exe",
                           home / "venv/bin/python", home / ".venv/bin/python") if p.exists()), None)
    if not (code / "single_inference.py").exists() or py is None:
        sys.exit(f"在 {home} 找不到 BreezyVoice，安裝方法見 references/voice.md。裝在別的地方請加 --breezy-dir。")
    spec = out_dir / "_breezy_jobs.json"
    spec.write_text(json.dumps({
        "home": str(home.resolve()), "code": str(code.resolve()), "ref": str(Path(args.ref).resolve()), "ref_text": args.ref_text,
        "jobs": [{"text": t, "out": str(o)} for _, t, o in jobs]}, ensure_ascii=False), encoding="utf-8")
    try:
        r = subprocess.run([str(py), "-X", "utf8", str(Path(__file__).with_name("breezy_run.py")), str(spec)],
                           stdin=subprocess.DEVNULL)
    finally:
        spec.unlink(missing_ok=True)
    return r.returncode == 0


def main():
    ap = argparse.ArgumentParser(description="照 project.json 產生旁白")
    ap.add_argument("--config", default="project.json")
    ap.add_argument("--engine", required=True, choices=["gemini", "breezyvoice"])
    ap.add_argument("--only", nargs="+", help="只做這幾鏡（填 id），用來先試聽")
    ap.add_argument("--redo", action="store_true", help="重做，舊檔會先改名留著")
    ap.add_argument("--voice", default="Fola", help="Gemini 的聲音：Fola、Leda（女）、Schedar（男）等")
    ap.add_argument("--style", default="用臺灣口音的華語，自然、清楚。", help="Gemini 的語氣說明")
    ap.add_argument("--ref", help="BreezyVoice 的參考音")
    ap.add_argument("--ref-text", help="參考音的逐字稿")
    ap.add_argument("--breezy-dir", help="BreezyVoice 的資料夾")
    args = ap.parse_args()

    cfg_path = Path(args.config).resolve()
    cfg = json.loads(cfg_path.read_text(encoding="utf-8-sig"))
    scenes, say_map = cfg["scenes"], cfg.get("say_map", {})
    out_dir = cfg_path.parent / "語音"
    out_dir.mkdir(exist_ok=True)
    log_path = out_dir / "紀錄.json"
    log = json.loads(log_path.read_text(encoding="utf-8")) if log_path.exists() else {}

    ids = [str(sc.get("id", "")) for sc in scenes]
    if "" in ids or len(set(ids)) != len(ids) or any(re.search(r'[\\/:*?"<>|]', i) for i in ids):
        sys.exit("每個鏡頭都要有不重複的 id，而且不能有 \\ / : * ? \" < > |。")
    if args.only and set(args.only) - set(ids):
        sys.exit(f"找不到這些 id：{'、'.join(sorted(set(args.only) - set(ids)))}")
    if args.engine == "breezyvoice":
        if not args.ref or not args.ref_text:
            sys.exit("BreezyVoice 要有 --ref 參考音和 --ref-text 逐字稿。")
        if not Path(args.ref).exists():
            sys.exit(f"找不到參考音：{args.ref}")
        who = hashlib.md5(Path(args.ref).read_bytes()).hexdigest() + args.ref_text
    else:
        who = args.voice + args.style

    jobs, marks = [], {}
    for sc, sid in zip(scenes, ids):
        if args.only and sid not in args.only:
            continue
        rel = f"語音/{sid}.wav"
        if sc.get("audio") and sc["audio"] != rel:
            print(f"[跳過] {sid}：用的是自己的錄音")
            continue
        text = sc["narration"]
        for k, v in say_map.items():
            text = text.replace(k, v)
        mark = hashlib.md5(f"{args.engine}|{who}|{text}".encode()).hexdigest()
        out = out_dir / f"{sid}.wav"
        if out.exists() and sid not in log:
            print(f"[跳過] {sid}：{rel} 不是這個工具產生的，不覆蓋")
            continue
        if out.exists() and log.get(sid) == mark and not args.redo:
            print(f"[跳過] {sid}：已經做好")
            sc["audio"] = rel
            continue
        if args.engine == "breezyvoice" and re.search(r"[0-9A-Za-z]", re.sub(r"\[:[^\]]*\]", "", text)):
            print(f"[注意] {sid}：有數字或英文，BreezyVoice 可能唸錯。請在 say_map 改成國字：{text}")
        if out.exists():  # 舊版留著
            n = 1
            while (old := out_dir / f"{sid}_舊{n}.wav").exists():
                n += 1
            shutil.move(out, old)
        jobs.append((sid, text, out))
        marks[sid] = mark

    print(f"要產生 {len(jobs)} 個音檔")
    ok = True

    def save():
        for sc, sid in zip(scenes, ids):
            if sid in marks and (out_dir / f"{sid}.wav").exists():
                sc["audio"] = f"語音/{sid}.wav"
                log[sid] = marks[sid]
        log_path.write_text(json.dumps(log, ensure_ascii=False, indent=2), encoding="utf-8")
        cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    try:
        if jobs and args.engine == "gemini":
            key = gemini_key()
            for i, (sid, text, out) in enumerate(jobs):
                if i:
                    time.sleep(GEMINI_WAIT)
                out.write_bytes(gemini_tts(text, args.voice, args.style, key))
                print(f"[完成] {sid}（{i + 1}/{len(jobs)}）", flush=True)
        elif jobs:
            ok = run_breezy(jobs, args, out_dir)
    finally:
        save()
    if not ok:
        sys.exit("BreezyVoice 執行失敗，請看上面的訊息。已完成的音檔有保留。")
    print(f"音檔在：{out_dir}\n請先聽過再合成影片。")


if __name__ == "__main__":
    main()
