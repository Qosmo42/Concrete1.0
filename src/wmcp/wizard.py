"""The installer window: welcome -> choices -> install -> picture guide."""
import threading, queue
import tkinter as tk
from . import core
from .ui import BG, FG, DIM, LINE, ACC, FONT, FONT_L, MONO, Btn, label, asset

WARN = "#f0b24a"


class Wizard:
    def __init__(self, mode="install"):
        self.mode = mode
        self.root = tk.Tk()
        self.root.title("EZ Windows MCP")
        self.root.configure(bg=BG)
        self.root.geometry("720x640")
        self.root.resizable(False, False)
        try:
            self.root.iconbitmap(asset("star.ico"))
        except Exception:
            pass
        self.body = tk.Frame(self.root, bg=BG)
        self.body.pack(fill="both", expand=True, padx=36, pady=28)
        self.q = queue.Queue()
        self.vars = dict(claude=tk.BooleanVar(value=True), nod=tk.BooleanVar(value=True), auto=tk.StringVar(value="manual"))
        self.imgs = []
        self.installed = bool(core.load_settings())

    def run(self):
        {"install": self.welcome, "uninstall": self.uninstall, "info": self.guide}[self.mode]()
        self.root.mainloop()

    # --- helpers
    def clear(self):
        for w in self.body.winfo_children():
            w.destroy()

    def nav(self, nxt=None, nxt_text="next", back=None):
        row = tk.Frame(self.body, bg=BG)
        row.pack(side="bottom", fill="x")
        b = Btn(row, nxt_text, nxt, True) if nxt else None
        if b:
            b.pack(side="right")
        if back:
            Btn(row, "back", back).pack(side="right", padx=(0, 10))
        return b

    def check(self, text, var, sub=""):
        f = tk.Frame(self.body, bg=BG)
        f.pack(fill="x", pady=6)
        l = label(f, "", 11, FG, FONT_L)
        l.pack(fill="x")
        label(f, sub, 9).pack(fill="x", padx=24)

        def paint():
            l.config(text=("☑  " if var.get() else "☐  ") + text)
        paint()
        l.config(cursor="hand2")
        l.bind("<Button-1>", lambda e: (var.set(not var.get()), paint()))

    # --- screens
    def welcome(self):
        self.clear()
        hd = tk.Frame(self.body, bg=BG); hd.pack(fill="x")
        try:
            self.logo = tk.PhotoImage(file=asset("star.png")).subsample(4)  # 256 px -> 64 px
            tk.Label(hd, image=self.logo, bg=BG).pack(side="left", padx=(0, 14))
        except Exception:
            pass
        label(hd, "EZ Windows MCP", 16, FG).pack(side="left")
        label(self.body, "by mak1ShiMa  ·  sets up the open-source Windows-MCP (by CursorTouch)", 9).pack(fill="x", pady=(4, 0))
        label(self.body, "Lets an AI app (Nod or Claude Desktop) see and use this PC through Windows-MCP.\n"
                         "Everything stays on this PC.", 10).pack(fill="x", pady=(10, 14))
        for t in ("installs uv (a small tool) and downloads Windows-MCP",
                  "the server only listens on this PC (127.0.0.1), nothing is sent anywhere by this installer",
                  "the access token is random and encrypted with your Windows login (DPAPI)"):
            label(self.body, "•  " + t, 10, FG, FONT_L).pack(fill="x", pady=2)
        label(self.body, "⚠  Windows-MCP gets full control of this PC: it can click, type, run commands and change files. "
                         "Only connect AI apps you trust, and watch what they do.", 10, WARN, FONT_L, wraplength=640).pack(fill="x", pady=(18, 0))
        self.ok = tk.BooleanVar()
        self.check("I understand", self.ok)
        if self.installed:
            Btn(self.body, "uninstall", self.uninstall).pack(side="bottom", anchor="w")
        b = self.nav(lambda: self.choices() if self.ok.get() else None, "next")

    def choices(self):
        self.clear()
        label(self.body, "what do you want to connect?", 14, FG).pack(fill="x", pady=(0, 14))
        cl = core.claude_config_paths()
        self.check("Claude Desktop", self.vars["claude"],
                   (f"found: {cl[0]}" + ("  (+ Store version)" if len(cl) > 1 else "")) if cl else
                   "Claude Desktop folder not found, it will be skipped")
        self.check("Nod", self.vars["nod"], "starts a local server and creates a token to paste into Nod")
        label(self.body, "how should the Nod server start?", 12, FG, FONT_L).pack(fill="x", pady=(22, 6))
        for v, t, s in (("manual", "manually", "desktop shortcuts: EZ Windows MCP - Start / Stop"),
                        ("auto", "automatically when I log in to Windows", "also keeps the desktop shortcuts")):
            r = tk.Radiobutton(self.body, text=t, variable=self.vars["auto"], value=v, bg=BG, fg=FG, selectcolor=BG,
                               activebackground=BG, activeforeground=ACC, font=(FONT_L, 11), anchor="w")
            r.pack(fill="x")
            label(self.body, s, 9).pack(fill="x", padx=24)
        self.nav(self.install, "install", self.welcome)

    def install(self):
        if not (self.vars["claude"].get() or self.vars["nod"].get()):
            return
        self.clear()
        label(self.body, "installing…", 14, FG).pack(fill="x", pady=(0, 10))
        self.logbox = tk.Text(self.body, bg="#101114", fg=FG, relief="flat", font=(MONO, 9), height=22, wrap="word")
        self.logbox.pack(fill="both", expand=True)
        self.done = self.nav(None)
        threading.Thread(target=self.work, daemon=True).start()
        self.poll()

    def work(self):
        log = lambda m: self.q.put(("log", m))
        try:
            claude, nod, auto = self.vars["claude"].get(), self.vars["nod"].get(), self.vars["auto"].get() == "auto"
            uvx = core.ensure_uv(log)
            core.prefetch(uvx, log)
            if claude:
                paths = core.claude_config_paths()
                if not paths:
                    log("Claude Desktop not found: skipped.")
                for p in paths:
                    b = core.add_claude_entry(p, uvx)
                    log(f"added to {p}" + (f" (backup: {b.name})" if b else ""))
            if nod:
                core.stop_server()  # the running copy of the exe is locked and could not be replaced
                core.make_token()
                core.install_self()
                core.make_shortcuts(auto)
                log("token created (encrypted). desktop shortcuts created" + (", autostart on." if auto else "."))
                core.start_server_detached()
                for _ in range(40):
                    if core.port_open():
                        break
                    import time; time.sleep(1)
                log("server is running on " + core.URL if core.port_open() else
                    "server did not answer yet: use the Start shortcut, see " + str(core.LOG))
            core.save_settings(dict(claude=claude, nod=nod, auto=auto))
            self.q.put(("done", None))
        except Exception as e:
            log(f"ERROR: {e}")
            self.q.put(("fail", None))

    def poll(self):
        try:
            while True:
                k, m = self.q.get_nowait()
                if k == "log":
                    self.logbox.insert("end", m + "\n"); self.logbox.see("end")
                elif k == "done":
                    return self.guide()
                elif k == "fail":
                    Btn(self.body, "close", self.root.destroy, True).pack(side="bottom")
                    return
        except queue.Empty:
            pass
        self.root.after(200, self.poll)

    GUIDE = [("guide_1_open.png", "Nod"), ("guide_2_paste.png", "Nod"), ("guide_3_token.png", "Nod"), ("guide_4_connect.png", "Nod"),
             ("guide_5_connected.png", "Nod"), ("guide_6_prompt.png", "Nod"), ("guide_7_hands_off.png", "Nod")]

    def guide(self):
        s = core.load_settings()
        self.pages = [g for g in self.GUIDE] if s.get("nod", True) else []
        if s.get("claude"):
            self.pages.append(("guide_8_claude.png", "Claude"))
        self.i = 0
        self.show_page()

    def show_page(self):
        self.clear()
        self.imgs = []
        n = len(self.pages)
        if not n:
            return self.finish()
        f, who = self.pages[self.i]
        label(self.body, f"how to connect {who}  ·  {self.i + 1}/{n}", 10).pack(fill="x")
        img = tk.PhotoImage(file=asset(f))
        self.imgs.append(img)
        tk.Label(self.body, image=img, bg=BG).pack(pady=(8, 8))
        row = tk.Frame(self.body, bg=BG)
        if f == "guide_2_paste.png":
            row.pack(fill="x")
            Btn(row, "copy name", lambda: self.copy("Windows MCP")).pack(side="left")
            Btn(row, "copy URL", lambda: self.copy(core.URL)).pack(side="left", padx=10)
        elif f == "guide_4_connect.png":
            row.pack(fill="x")
            Btn(row, "copy token", lambda: self.copy(core.load_token() or "")).pack(side="left")
            label(row, "  (you can also use “Connection info” on the desktop later)", 9).pack(side="left")
        self.nav(self.next_page if self.i < n - 1 else self.finish, "next" if self.i < n - 1 else "finish",
                 self.prev_page if self.i else None)

    def copy(self, text):
        self.root.clipboard_clear(); self.root.clipboard_append(text); self.root.update()

    def next_page(self): self.i += 1; self.show_page()
    def prev_page(self): self.i -= 1; self.show_page()

    def finish(self):
        self.root.destroy()

    def uninstall(self):
        self.clear()
        label(self.body, "uninstall", 14, FG).pack(fill="x")
        label(self.body, "Stops the server, removes the Claude Desktop entry (a backup is kept), the shortcuts,\n"
                         "the encrypted token and settings.", 10).pack(fill="x", pady=(8, 10))
        box = tk.Text(self.body, bg="#101114", fg=FG, relief="flat", font=(MONO, 9), height=16)
        box.pack(fill="x")

        def go():
            core.uninstall(lambda m: (box.insert("end", m + "\n"), box.see("end")))
            self.body.after(100, lambda: Btn(self.body, "close", self.root.destroy, True).pack(side="bottom"))
        self.nav(go, "remove everything", self.welcome if self.mode == "install" else None)
