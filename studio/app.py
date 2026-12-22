#!/usr/bin/env python3
"""Egeberkina Studio - Linux 桌面生图软件。
功能：按定稿配方构建提示词、约束清单、图片后期颗粒、可选 OpenAI 兼容接口生图。
API Key 只从环境变量 IMAGE_API_KEY 或界面临时输入读取，不落盘。"""
import os, sys, json, base64, urllib.request, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from core import Brief, PRESETS, DISTANCES, GAZES, MOODS, postprocess

BG, FG, ACC = "#10131f", "#e8e4da", "#ff7a2f"

class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Egeberkina Studio")
        self.geometry("980x720"); self.configure(bg=BG)
        s = ttk.Style(self); s.theme_use("clam")
        s.configure(".", background=BG, foreground=FG, font=("Sans", 11))
        s.configure("TButton", background="#1c2138", foreground=FG, padding=8)
        s.map("TButton", background=[("active", ACC)])
        s.configure("TCombobox", fieldbackground="#1c2138", foreground=FG)
        self._build(); self.load_preset(next(iter(PRESETS)))

    def _row(self, r, label, widget):
        ttk.Label(self, text=label).grid(row=r, column=0, sticky="w", padx=12, pady=6)
        widget.grid(row=r, column=1, sticky="ew", padx=12, pady=6)

    def _build(self):
        self.columnconfigure(1, weight=1)
        ttk.Label(self, text="Egeberkina Studio", font=("Sans", 20, "bold"),
                  foreground=ACC).grid(row=0, column=0, columnspan=2, padx=12, pady=12, sticky="w")
        self.preset = ttk.Combobox(self, values=list(PRESETS), state="readonly")
        self.preset.bind("<<ComboboxSelected>>", lambda e: self.load_preset(self.preset.get()))
        self._row(1, "预设", self.preset)
        self.subject = tk.Text(self, height=3, bg="#1c2138", fg=FG, insertbackground=FG)
        self._row(2, "主体", self.subject)
        self.scene = tk.Text(self, height=3, bg="#1c2138", fg=FG, insertbackground=FG)
        self._row(3, "场景", self.scene)
        self.distance = ttk.Combobox(self, values=list(DISTANCES), state="readonly")
        self._row(4, "距离", self.distance)
        self.gaze = ttk.Combobox(self, values=list(GAZES), state="readonly")
        self._row(5, "视线", self.gaze)
        self.mood = ttk.Combobox(self, values=list(MOODS), state="readonly")
        self._row(6, "氛围", self.mood)
        btns = ttk.Frame(self); btns.grid(row=7, column=0, columnspan=2, padx=12, pady=8, sticky="w")
        for t, fn in [("生成提示词", self.make_prompt), ("复制提示词", self.copy_prompt),
                      ("后期颗粒处理图片", self.do_post), ("接口生图", self.do_gen)]:
            ttk.Button(btns, text=t, command=fn).pack(side="left", padx=4)
        self.out = tk.Text(self, height=14, bg="#0a0c14", fg="#ffd9a8", insertbackground=FG, wrap="word")
        self.out.grid(row=8, column=0, columnspan=2, padx=12, pady=8, sticky="nsew")
        self.rowconfigure(8, weight=1)
        self.status = ttk.Label(self, text="就绪")
        self.status.grid(row=9, column=0, columnspan=2, padx=12, pady=6, sticky="w")

    def load_preset(self, name):
        b = PRESETS[name]; self.preset.set(name)
        for w, v in [(self.subject, b.subject), (self.scene, b.scene)]:
            w.delete("1.0", "end"); w.insert("1.0", v)
        self.distance.set(b.distance); self.gaze.set(b.gaze); self.mood.set(b.mood)
        self.make_prompt()

    def brief(self):
        return Brief(self.subject.get("1.0", "end").strip(), self.scene.get("1.0", "end").strip(),
                     self.distance.get(), self.gaze.get(), self.mood.get())

    def make_prompt(self):
        b = self.brief()
        txt = "PROMPT:\n" + b.prompt() + "\n\n交付前逐项核对:\n" + "\n".join("□ " + r for r in b.checklist())
        self.out.delete("1.0", "end"); self.out.insert("1.0", txt)
        self.status.config(text="提示词已生成")
        return b.prompt()

    def copy_prompt(self):
        self.clipboard_clear(); self.clipboard_append(self.brief().prompt())
        self.status.config(text="已复制")

    def do_post(self):
        src = filedialog.askopenfilename(filetypes=[("图片", "*.jpg *.jpeg *.png *.webp")])
        if not src: return
        dst = filedialog.asksaveasfilename(defaultextension=".jpg", filetypes=[("JPG", "*.jpg")])
        if not dst: return
        postprocess(src, dst); self.status.config(text=f"后期完成: {dst}")
        messagebox.showinfo("完成", dst)

    def do_gen(self):
        key = os.environ.get("IMAGE_API_KEY", "")
        if not key:
            messagebox.showwarning("缺 Key", "请先设置环境变量 IMAGE_API_KEY（OpenAI 兼容接口），Key 不落盘。")
            return
        self.status.config(text="生图中…")
        threading.Thread(target=self._gen, args=(key,), daemon=True).start()

    def _gen(self, key):
        try:
            base = os.environ.get("IMAGE_API_BASE", "https://api.openai.com/v1")
            model = os.environ.get("IMAGE_MODEL", "gpt-image-1")
            body = json.dumps({"model": model, "prompt": self.brief().prompt(),
                               "size": "1024x1536"}).encode()
            req = urllib.request.Request(base + "/images/generations", data=body,
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
            data = json.load(urllib.request.urlopen(req, timeout=300))
            raw = base64.b64decode(data["data"][0]["b64_json"])
            out = os.path.expanduser("~/egeberkina-output.jpg")
            tmp = out + ".tmp.png"; open(tmp, "wb").write(raw)
            postprocess(tmp, out); os.remove(tmp)
            self.after(0, lambda: self.status.config(text=f"生图完成: {out}"))
        except Exception as e:
            self.after(0, lambda: self.status.config(text=f"生图失败: {e}"))

if __name__ == "__main__":
    App().mainloop()
