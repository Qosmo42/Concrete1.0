p = r"app\css\focus.css"
s = open(p, encoding="utf-8").read()
start = s.index("/* 海底的水面是亮的：文字加深色描边")
end = s.index("/* ---------- 计时与按钮 ---------- */")
new = """/* 海底这一行正好压在亮水面上，白字读不清：改用深墨色 + 一点白色外晕，不加底衬 */
.focus-mode[data-scene="underwater"] .fm-empty-line {
  color: #0d3457;
  opacity: 0.9;
  text-shadow: 0 1px 14px rgba(255, 255, 255, 0.42), 0 0 26px rgba(255, 255, 255, 0.26);
}

"""
s = s[:start] + new + s[end:]
open(p, "w", encoding="utf-8").write(s)
print("patched")
