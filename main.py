import os

LINE = '★★★★★ The volume knob goes from "library" to "air raid," nothing in between. My neighbor now sets his 6:30 alarm by mine.'

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(LINE + "\n")
