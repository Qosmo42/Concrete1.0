import os, sys
src = open(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_preview_ground_plain.py", encoding="utf-8").read()
src = src.replace('build(B, os.path.join(QA, "land-b12.png"), "seed", "t5", 340, lum_thr=150)',
                  'build(B, os.path.join(QA, "land-b13.png"), "seed", "t6", 380, lum_thr=150)')
exec(compile(src, "p", "exec"))
