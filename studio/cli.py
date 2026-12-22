#!/usr/bin/env python3
"""命令行自验：列预设 / 出提示词 / 后期处理。"""
import argparse, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import PRESETS, Brief, postprocess

p = argparse.ArgumentParser(prog="egeberkina")
sub = p.add_subparsers(dest="cmd", required=True)
sub.add_parser("presets")
q = sub.add_parser("prompt"); q.add_argument("preset")
r = sub.add_parser("post"); r.add_argument("src"); r.add_argument("dst")
s = sub.add_parser("custom"); s.add_argument("subject"); s.add_argument("scene")
s.add_argument("--distance", default="中近景"); s.add_argument("--gaze", default="正脸闭嘴")
s.add_argument("--mood", default="仪式")
a = p.parse_args()
if a.cmd == "presets":
    print("\n".join(PRESETS))
elif a.cmd == "prompt":
    b = PRESETS[a.preset]; print(b.prompt()); print("\n".join("□ " + x for x in b.checklist()))
elif a.cmd == "post":
    print(postprocess(a.src, a.dst))
elif a.cmd == "custom":
    print(Brief(a.subject, a.scene, a.distance, a.gaze, a.mood).prompt())
