import os, sys
import tkinter as tk

BG, FG, DIM, LINE, ACC = "#0c0c0e", "#d6d9de", "#6b6f77", "#1d1e22", "#4aa3f0"
FONT, FONT_L, MONO = "Segoe UI Light", "Segoe UI", "Consolas"


def asset(name):
    base = getattr(sys, "_MEIPASS", None)
    if base:
        return os.path.join(base, "wmcp", "assets", name)
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", name)


class Btn(tk.Label):
    def __init__(self, parent, text, cmd, accent=False):
        self.accent, self.cmd, self.on = accent, cmd, True
        super().__init__(parent, text=text, font=(FONT_L, 10), fg=ACC if accent else DIM, bg=BG, padx=22, pady=7,
                         cursor="hand2", highlightthickness=1, highlightbackground=ACC if accent else LINE)
        self.bind("<Button-1>", lambda e: self.on and self.cmd())
        self.bind("<Enter>", lambda e: self.on and self.config(fg=FG))
        self.bind("<Leave>", lambda e: self.on and self.config(fg=ACC if self.accent else DIM))

    def enable(self, on):
        self.on = on
        self.config(fg=(ACC if self.accent else DIM) if on else "#34363b",
                    highlightbackground=(ACC if self.accent else LINE) if on else LINE,
                    cursor="hand2" if on else "arrow")


def entry(parent, secret=False):
    return tk.Entry(parent, bg=BG, fg=FG, insertbackground=ACC, relief="flat", font=(FONT_L, 11),
                    show="•" if secret else "", highlightthickness=1, highlightbackground=LINE,
                    highlightcolor=ACC)


def label(parent, text, size=10, color=DIM, font=FONT, **kw):
    return tk.Label(parent, text=text, font=(font, size), fg=color, bg=BG, anchor="w", justify="left", **kw)
