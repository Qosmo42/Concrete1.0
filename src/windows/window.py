"""The window of the experimental Windows zip: nbt-wireless-window.bat opens it with the Python that is in the zip. install.py does all the work; this only shows
buttons for its commands, its questions and what it says. The NBT's password is in the window's memory only: never in a file or a log.

First "Connect": it tries SSH, looks at what is installed in the NBT and offers what fits, "Fresh" or "Only the patch". Before that no other button works.

"Fresh" installs the main program first, nbt-aacp by valinet: its official package is downloaded from its GitHub release, checked against a fixed
SHA-256 and installed by its own installer, which is in that package. Nothing of it is in our zip."""
import hashlib, importlib.util, os, queue, re, shutil, subprocess, sys, threading, urllib.request, zipfile
sys.dont_write_bytecode = True
import install, nbt_ssh

HELP = "https://github.com/aurimelisprojects/nbt-wireless/blob/main/docs/TROUBLESHOOTING.md"
OFFICIAL = "2026.12.14.48-be19f03d"                              # the version of nbt-aacp that ours was tried with; the same package as in src/plugin/make_package.py
OFFICIAL_ZIP = ("https://github.com/valinet/nbt-aacp/releases/download/v%s/NBT-AndroidAuto-Installer-%s-python.zip" % (OFFICIAL, OFFICIAL), "793f5c2e52e60ff9a136d98081cee19814d1942316956a8a9bbdb532feb4cdb0")
PARK = "Park the car, connect the ENET cable, switch the ignition on (the battery well charged). Then type the NBT's root password, the one for SSH, and press Connect."
KINDS = (("patch", "Only the patch: nbt-aacp is installed, and CarPlay or Android Auto works over the cable"),
         ("fresh", "Fresh: nbt-aacp first. It is downloaded from its author's GitHub (valinet/nbt-aacp) and installed, then the patch"))
BEFORE = {"": "", "patch": "Unplug the phone's cable and put the Wi-Fi adapter in its place.",
          "fresh": "A needs the internet, once. No internet in the car? Press \"Download nbt-aacp\" at home first: that works without the car."}
FIRST = (("main", "A  Main program", "Downloads and installs nbt-aacp"), ("restart", "B  Restart the NBT", "Needed before it runs"))
STEPS = (("check", "1  Check", "Only reads: can it be installed?"), ("install", "2  Install", "A backup on this computer, then copies the files"),
         ("start", "3  Start", "Starts it now, until the car's next restart"), ("enable", "4  Enable", "From now on it starts by itself"))
MORE = (("download", "Download nbt-aacp"), ("status", "Status"), ("logs", "Save logs"), ("stop", "Stop"), ("disable", "Disable"), ("uninstall", "Uninstall"))
# after a command that worked: what now, and the step that is marked
NEXT = {"download": ("nbt-aacp is in this folder now. In the car: Connect, then Fresh.", None),
        "main": ("nbt-aacp is installed. Next: B Restart the NBT.", "restart"),
        "restart": ("The NBT restarts. Leave the ignition on until the red box at the bottom of the car's screen has turned green (2 minutes). Then plug the phone in with "
                    "the cable and wait for CarPlay or Android Auto (the first time up to 3 minutes). Does it work? Put the Wi-Fi adapter in place of the cable. Next: 1 Check.", "check"),
        "check": ("It can be installed. Next: 2 Install.", "install"),
        "install": ("Installed. Next: 3 Start.", "start"),
        "start": ("Wait for CarPlay or Android Auto on the car's screen; Status says what it is waiting for. When it has worked for a while: 4 Enable. "
                  "Without Enable, nothing comes after a restart of the car.", "enable"),
        "enable": ("Done. You can close this window and unplug the ENET cable.", None),
        "status": ("", None), "logs": ("The logs are private: do not publish them as they are.", None),
        "stop": ("Stopped. To update: 2 Install, 3 Start, 4 Enable.", None),
        "disable": ("Switched off. Unplug the Wi-Fi adapter. 4 Enable switches it on again.", None),
        "uninstall": ("Removed. Unplug the Wi-Fi adapter.", None)}


def download(url):
    """what is there, or an OSError. On Windows with its own curl: Python sees only the certificates that Windows has fetched before, and on a new Windows GitHub's is not among them"""
    curl = os.path.join(os.environ.get("SYSTEMROOT", ""), "System32", "curl.exe")
    if os.name == "nt" and os.path.isfile(curl):
        r = subprocess.run([curl, "-fsSL", "--connect-timeout", "20", "--max-time", "600", url], stdin=subprocess.DEVNULL, capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
        if r.returncode: raise OSError(r.stderr.decode("utf-8", "replace").strip() or "curl: %d" % r.returncode)
        return r.stdout
    with urllib.request.urlopen(url, timeout=60) as r: return r.read()


def official(out):
    """nbt-aacp's own installer, as a module: from the package in nbt-aacp/, downloaded if it is not there yet"""
    url, sha = OFFICIAL_ZIP; folder = os.path.join(install.ROOT, "nbt-aacp"); path = os.path.join(folder, url.rsplit("/", 1)[1]); data = b""
    if os.path.isfile(path):
        with open(path, "rb") as f: data = f.read()
    if hashlib.sha256(data).hexdigest() != sha:
        out("Downloading nbt-aacp %s:\n  %s" % (OFFICIAL, url))
        try: data = download(url)
        except OSError as e: raise install.Problem("the download did not work (%s). Is this computer on the internet? It can also be done at home: the file stays here" % e)
        if hashlib.sha256(data).hexdigest() != sha: raise install.Problem("the downloaded file is not the expected one, nothing of it was used")
        os.makedirs(folder, exist_ok=True)
        with open(path + ".part", "wb") as f: f.write(data)
        os.replace(path + ".part", path)
    out("nbt-aacp %s: the file is here, its SHA-256 is right" % OFFICIAL); top = path[:-4]; shutil.rmtree(top, ignore_errors=True)
    with zipfile.ZipFile(path) as z: z.extractall(folder)
    spec = importlib.util.spec_from_file_location("nbt_aa_installer", os.path.join(top, "nbt_aa_installer.py")); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    m.GERMAN = False; return m                                   # everything else here is in English


def installed(i):
    """nbt-aacp in the NBT: its slot and its version, or ("", "")"""
    slot = i.cat(install.P + "/slot").decode("ascii", "replace").strip().lower()
    have = i.cat("%s/slot-%s/version" % (install.P, slot)).decode("utf-8", "replace").strip() if slot in ("a", "b") else ""
    return (slot.upper(), have) if have else ("", "")


def look(n, out):
    """SSH works; what is installed? Only reads. "patch" or "fresh": what fits"""
    i = install.Installer(n, out=out); out("good    SSH works: the NBT answers at %s, port %d" % n.c.get_transport().getpeername()[:2])
    if not i.there(os.path.dirname(install.P)): raise install.Problem("this is not an original NBT: %s is missing. Nothing was changed" % os.path.dirname(install.P))
    slot, have = installed(i)
    if not have: out("note    nbt-aacp, the main program, is not installed: choose Fresh. The patch alone does nothing without it"); return "fresh"
    out("good    nbt-aacp is installed: slot %s, %s" % (slot, have))
    if not install.plain(have).startswith(OFFICIAL.split("-")[0]): out("note    we tried ours only with nbt-aacp %s. Fresh installs that one" % OFFICIAL)
    if i.there(install.H): out("good    nbt-wireless is installed too" + (", and it runs" if i.running() else ""))
    out("If CarPlay or Android Auto works over the cable, only the patch is needed. If it does not work even over the cable, choose Fresh."); return "patch"


def main_program(command, connect, password, ask, out):
    """nbt-aacp itself: "main" installs it, "restart" restarts the NBT, both with its own installer"""
    if command == "restart" and not ask("Restart the NBT now? The screen goes dark for a while. Do not switch the ignition off meanwhile.\nWrite? Type YES: "): raise install.Problem("cancelled")
    a = official(out); n = connect()
    try:
        host, port = n.c.get_transport().getpeername()[:2]
        if command == "main":
            i = install.Installer(n, out=out); have = installed(i)[1]
            if i.running(): raise install.Problem("our wireless program runs: first Stop")
            if ask(("nbt-aacp is already installed (%s). If it works over the cable, press Cancel and choose \"Only the patch\".\n\n" % have if have else "")
                   + "This installs nbt-aacp %s, the main program, by valinet and others, with its own installer. It is their program, under their licence (free for noncommercial use only), "
                     "and it comes without any warranty: read github.com/valinet/nbt-aacp first. It runs as root on your car's head unit. A fault may restart the head unit, and could in the "
                     "worst case leave it unusable. You do this at your own risk, and only while parked.\nType yes to go on: " % OFFICIAL).strip().lower() != "yes": raise install.Problem("cancelled, nothing was changed")
    finally: n.close()
    h = None
    try:
        h = a.Nbt(host, port, "root", password=password, log=out)
        if command == "main": a.install(h, out)
        else: a.reboot(h, out, host)
    except a.InstallError as e: raise install.Problem(str(e))
    finally:
        if h: h.close()


def work(command, address, password, ask, out):
    """one command of install.py, or "connect", or "download", "main" and "restart" for nbt-aacp: "good" (connect: "patch" or "fresh"), "bad", or
    "password" when the NBT refused it"""
    host, _, port = address.partition(":"); n = None
    def connect():
        os.environ["NBT_PASSWORD"] = password                    # where nbt_ssh.py looks for it; gone again right after
        try: return install.Nbt(host, int(port) if port else None)
        finally: del os.environ["NBT_PASSWORD"]
    try:
        if command == "download": official(out); return "good"
        if command in ("main", "restart"): main_program(command, connect, password, ask, out); return "good"
        n = connect()
        if command == "connect": return look(n, out)
        r = getattr(install.Installer(n, out=out, ask=ask, tty=lambda: True), command)()
        if command == "logs" and hasattr(os, "startfile"): os.startfile(r)
        return "bad" if r is False else "good"
    except SystemExit as e:                                      # nbt_ssh.py: no connection, or the password
        out("\n%s" % e.code)
        if "refused the password" in str(e.code): return "password"
        out("Cable just plugged in, or the ignition just switched on? Wait a minute and try again.")
    except (install.Problem, OSError, EOFError) as e: out("\nPROBLEM: %s" % e)
    except Exception as e: out("\nPROBLEM: %s: %s" % (e.__class__.__name__, e))      # the connection broke inside the SSH library
    finally:
        if n: n.close()
    return "bad"


class Window:
    def __init__(self, address=nbt_ssh.HOST):
        import tkinter as tk
        from tkinter import ttk, scrolledtext
        self.tk, self.ttk, self.q, self.busy, self.buttons, self.connected = tk, ttk, queue.Queue(), None, {}, False
        self.root = r = tk.Tk(); r.title("nbt-wireless " + install.local("src/controller/VERSION").decode().strip()); r.protocol("WM_DELETE_WINDOW", self.close)
        f = ttk.Frame(r, padding=14); f.pack(fill="both", expand=True); f.columnconfigure(0, weight=1); f.rowconfigure(7, weight=1)
        ttk.Label(f, text=PARK, wraplength=740, justify="left").grid(row=0, sticky="w")
        p = ttk.Frame(f); p.grid(row=1, sticky="w", pady=12)
        self.password, self.address, show = tk.StringVar(), tk.StringVar(value=address), tk.BooleanVar()
        ttk.Label(p, text="Root password of the NBT:").grid(row=0, column=0, sticky="w")
        self.field = e = ttk.Entry(p, textvariable=self.password, show="●", width=22); e.grid(row=0, column=1, padx=8); e.bind("<Return>", lambda _: self.go("connect")); e.focus_set()
        ttk.Checkbutton(p, text="Show", variable=show, command=lambda: e.configure(show="" if show.get() else "●")).grid(row=0, column=2)
        ttk.Label(p, text="Address:").grid(row=0, column=3, padx=(18, 6)); ttk.Entry(p, textvariable=self.address, width=18).grid(row=0, column=4)
        self.button(p, "connect", "Connect").grid(row=0, column=5, padx=(14, 0))
        k = ttk.Frame(f); k.grid(row=2, sticky="w", pady=(0, 10)); self.kind, self.before = tk.StringVar(), tk.StringVar(); self.kinds = []
        for c, t in KINDS: b = ttk.Radiobutton(k, text=t, value=c, variable=self.kind, command=self.choose); b.pack(anchor="w", pady=1); self.kinds.append(b)
        ttk.Label(k, textvariable=self.before, wraplength=740, justify="left", foreground="#555555").pack(anchor="w", pady=(4, 0))
        self.first = s = ttk.Frame(f); s.grid(row=3, sticky="w", pady=(0, 10))
        for i, (c, t, what) in enumerate(FIRST): self.button(s, c, t).grid(row=0, column=2 * i, padx=(0 if not i else 20, 8)); ttk.Label(s, text=what, foreground="#555555").grid(row=0, column=2 * i + 1)
        s = ttk.Frame(f); s.grid(row=4, sticky="ew")
        ttk.Style(r).configure("Step.TButton", padding=(6, 9)); ttk.Style(r).configure("Next.TButton", padding=(6, 9), font=("Segoe UI", 10, "bold")); ttk.Style(r).configure("Bold.TButton", font=("Segoe UI", 10, "bold"))
        for i, (c, t, what) in enumerate(STEPS):
            s.columnconfigure(i, weight=1, uniform="step"); self.button(s, c, t).grid(row=0, column=i, sticky="ew", padx=(0 if not i else 8, 0))
            ttk.Label(s, text=what, wraplength=165, foreground="#555555", justify="center").grid(row=1, column=i, pady=(3, 0), sticky="n")
        m = ttk.Frame(f); m.grid(row=5, sticky="ew", pady=(12, 6))
        for i, (c, t) in enumerate(MORE): self.button(m, c, t).grid(row=0, column=i, padx=(0, 8))
        m.columnconfigure(len(MORE), weight=1)
        ttk.Button(m, text="Copy text", command=self.copy).grid(row=0, column=len(MORE) + 1, padx=8); ttk.Button(m, text="Help", command=self.help).grid(row=0, column=len(MORE) + 2)
        self.say = tk.StringVar(); self.label = tk.Label(f, textvariable=self.say, font=("Segoe UI", 10, "bold"), wraplength=720, justify="left", anchor="w"); self.label.grid(row=6, sticky="ew", pady=(2, 6))
        self.text = t = scrolledtext.ScrolledText(f, height=15, width=100, font=("Consolas", 10), state="disabled", wrap="word"); t.grid(row=7, sticky="nsew")
        for tag, colour in (("good", "#1a7f37"), ("bad", "#c62828"), ("note", "#8a6100")): t.tag_configure(tag, foreground=colour)
        self.bar = ttk.Progressbar(f, mode="indeterminate"); self.bar.grid(row=8, sticky="ew", pady=(8, 0)); self.bar.grid_remove()
        self.disconnect()
        for v in (self.password, self.address): v.trace_add("write", self.disconnect)      # another NBT or password: connect again
        r.update_idletasks(); r.minsize(r.winfo_reqwidth(), 480); self.pump()

    def button(self, where, command, text):
        b = self.buttons[command] = self.ttk.Button(where, text=text, command=lambda: self.go(command)); return b
    def choose(self):
        """fresh, or only the patch: what is shown, and the first step"""
        fresh = self.kind.get() == "fresh"; self.free(); self.before.set(BEFORE[self.kind.get()]); (self.first.grid if fresh else self.first.grid_remove)()
        self.mark("main" if fresh else "check", "Fresh or only the patch? The one that fits is chosen. Next: " + ("A Main program." if fresh else "1 Check."), "#1a7f37")
    def disconnect(self, *_):
        """as at the start: only Connect, and what needs no NBT"""
        if self.busy: return
        self.connected = False; self.kind.set(""); self.before.set(""); self.first.grid_remove(); self.free(); self.mark("connect", "Type the password, then Connect.")
    def free(self):
        """the buttons that can be pressed now"""
        for c, b in self.buttons.items(): b.state(["!disabled" if not self.busy and (self.connected or c in ("connect", "download")) else "disabled"])
        for b in self.kinds: b.state(["!disabled" if self.connected and not self.busy else "disabled"])
    def mark(self, step, say, colour="#000000"):
        """the next step in bold (None: as it is), and the line above the text"""
        if step:
            self.buttons["connect"].configure(style="Bold.TButton" if step == "connect" else "TButton")
            for c, _, _ in FIRST + STEPS: self.buttons[c].configure(style="Next.TButton" if c == step else "Step.TButton")
        self.say.set(say); self.label.configure(fg=colour)
    def show(self, s):
        self.text.configure(state="normal")
        for l in s.split("\n"):
            m = re.match(r"\s*(good|BAD|note|PROBLEM)\b", l); bad = l.startswith(("IT CANNOT", "the NBT refused", "no connection"))
            self.text.insert("end", l + "\n", "bad" if bad else {"good": "good", "note": "note", None: ""}.get(m and m[1], "bad"))
        self.text.see("end"); self.text.configure(state="disabled")

    def go(self, command):
        if self.busy: return
        need = command != "download"; a, p = self.address.get().strip(), self.password.get().strip()
        if need and not p: self.mark(None, "First type the root password of the NBT, the one you use for SSH.", "#c62828"); self.field.focus_set(); return
        if need and not re.fullmatch(r"[\w.-]+(:\d{1,5})?", a): self.mark(None, "The address is not right. The usual one: " + nbt_ssh.HOST, "#c62828"); return
        self.busy, self.used = command, (p, a); self.free()
        self.bar.grid(); self.bar.start(12); what = {"main": "main program (nbt-aacp)", "restart": "restart of the NBT", "download": "download of nbt-aacp"}.get(command, command); self.mark(None, "Working: %s …" % what); self.show("\n--- %s ---" % what.capitalize())
        threading.Thread(target=lambda: self.q.put(("end", work(command, a, p, self.ask, lambda t="": self.q.put(("text", str(t)))))), daemon=True).start()
    def ask(self, text):
        """a question of install.py, asked in the window while its thread waits; the answer as it would be typed"""
        answer = queue.Queue(); self.q.put(("ask", (text, answer))); return answer.get()
    def pump(self):
        try:
            while True:
                kind, x = self.q.get_nowait()
                if kind == "text": self.show(x)
                elif kind == "ask": x[1].put(self.typed_yes(x[0].rpartition("Type yes")[0].strip() or " ".join(install.RISK.split("\n"))) if "Type yes" in x[0] else "YES" if self.yes_or_no(re.sub(r"\s*Write\? Type YES:\s*$", "", x[0]).strip()) else "")
                else: self.end(x)
        except queue.Empty: pass
        self.timer = self.root.after(60, self.pump)
    def end(self, result):
        command, self.busy = self.busy, None; self.bar.stop(); self.bar.grid_remove()
        if (self.password.get().strip(), self.address.get().strip()) != self.used: self.disconnect(); return       # changed meanwhile
        self.connected = self.connected and command != "connect"
        if result in ("patch", "fresh"): self.connected = True; self.kind.set(result); self.choose(); return
        self.free()
        if result == "good": self.mark(NEXT[command][1], NEXT[command][0], "#1a7f37")
        elif result == "password": self.mark(None, "The NBT refused the password. Type it again (Show lets you see it).", "#c62828"); self.field.focus_set(); self.field.selection_range(0, "end")
        else: self.mark(None, "Not done, or not as it should be: the reason is in the text below. Help says what to do.", "#c62828")

    # --- questions; the tests answer them in another way ---
    def yes_or_no(self, text):
        from tkinter import messagebox
        return messagebox.askyesno("nbt-wireless", text, parent=self.root)
    def typed_yes(self, text):
        """this text, and a yes typed by hand; what was typed, or nothing"""
        tk, ttk = self.tk, self.ttk; d = tk.Toplevel(self.root); d.title("Install"); d.transient(self.root); d.resizable(False, False); got = tk.StringVar(); r = [""]
        f = ttk.Frame(d, padding=16); f.pack(); ttk.Label(f, text=text, wraplength=460, justify="left").pack(anchor="w")
        ttk.Label(f, text="Type yes to go on:").pack(anchor="w", pady=(14, 4)); e = ttk.Entry(f, textvariable=got, width=12); e.pack(anchor="w"); b = ttk.Frame(f); b.pack(anchor="e", pady=(14, 0))
        def ok(*_):
            if got.get().strip().lower() == "yes": r[0] = got.get(); d.destroy()
        i = ttk.Button(b, text="Install", command=ok); i.pack(side="left", padx=8); ttk.Button(b, text="Cancel", command=d.destroy).pack(side="left"); i.state(["disabled"])
        got.trace_add("write", lambda *_: i.state(["!disabled" if got.get().strip().lower() == "yes" else "disabled"])); e.bind("<Return>", ok); d.bind("<Escape>", lambda _: d.destroy())
        d.geometry("+%d+%d" % (self.root.winfo_rootx() + 120, self.root.winfo_rooty() + 120)); d.grab_set(); e.focus_force(); self.root.wait_window(d); return r[0]
    def close(self):
        if self.busy and not self.yes_or_no("It is still working (%s). Close anyway? Nothing breaks, but it will be unfinished: open this again and do the same once more." % self.busy): return
        self.root.after_cancel(self.timer); self.root.destroy()
    def copy(self): self.root.clipboard_clear(); self.root.clipboard_append(self.text.get("1.0", "end").strip()); self.say.set("Copied. It has no password and no whole Bluetooth address in it.")
    def help(self):
        import webbrowser
        webbrowser.open(HELP)


def main():
    import ctypes
    try: ctypes.windll.shcore.SetProcessDpiAwareness(1)          # sharp letters on a scaled screen
    except (AttributeError, OSError): pass
    try: Window().root.mainloop()
    except Exception as e:                                       # there is no console to show it in
        ctypes.windll.user32.MessageBoxW(None, "The window could not be opened:\n%s: %s\n\n%s" % (e.__class__.__name__, e, HELP), "nbt-wireless", 0x10); return 1
    return 0


if __name__ == "__main__": sys.exit(main())
