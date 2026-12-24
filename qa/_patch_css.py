import re
p = r"app\css\focus.css"
s = open(p, encoding="utf-8").read()
s = s.replace("rgba(4, 26, 52, 0.46) 0%,", "rgba(4, 26, 52, 0.56) 0%,")
s = s.replace("rgba(4, 26, 52, 0.22) 46%,", "rgba(4, 26, 52, 0.28) 46%,")
s = s.replace("  font-size: clamp(13px, 1.75vh, 16.5px);\n  line-height: 1.5;", "  font-size: clamp(13.5px, 1.8vh, 17px);\n  font-weight: 500;\n  line-height: 1.5;")
open(p, "w", encoding="utf-8").write(s)
print("ok")
