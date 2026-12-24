"""Small visible window for the Start / Stop shortcuts: says what happened and shows the server log."""
import time
import tkinter as tk
from . import core
from .ui import BG, FG, DIM, ACC, FONT_L, MONO, Btn, label, asset

OK, BAD = "#5fd38d", "#e07a7a"


def show(title, headline, color, body, buttons=()):
    r = tk.Tk()
    r.title("EZ Windows MCP · server")
    r.configure(bg=BG)
    r.geometry("640x380")
    try:
        r.iconbitmap(asset("star.ico"))
    except Exception:
        pass
    f = tk.Frame(r, bg=BG)
    f.pack(fill="both", expand=True, padx=28, pady=22)
    label(f, headline, 14, color, FONT_L).pack(fill="x")
    label(f, title, 10).pack(fill="x", pady=(4, 10))
    box = tk.Text(f, bg="#101114", fg=FG, relief="flat", font=(MONO, 9), height=12, wrap="word")
    box.insert("end", body)
    box.config(state="disabled")
    box.pack(fill="both", expand=True)
    row = tk.Frame(f, bg=BG)
    row.pack(fill="x", pady=(12, 0))
    Btn(row, "close", r.destroy, True).pack(side="right")
    for text, fn in buttons:
        Btn(row, text, lambda fn=fn: (fn(), r.destroy())).pack(side="right", padx=(0, 10))
    r.mainloop()


def start_window():
    core.event("Start shortcut clicked")
    if core.port_open():
        core.event("start: already running")
        return show(core.URL, "Server is already running", OK,
                    "Nothing to do: Windows-MCP is already listening on " + core.URL +
                    "\n\nLatest log lines:\n" + core.tail(core.LOG),
                    [("stop server", lambda: (core.stop_server()))])
    if not core.load_token() or not core.find_uvx():
        core.event("start: not set up (token or uv missing)")
        return show("setup is missing", "Not set up yet", BAD,
                    "The token or uv was not found. Run ez-windows-mcp-setup.exe again.\n\nDetails: " + str(core.EVENTS))
    core.start_server_detached()
    for _ in range(60):
        if core.port_open():
            core.event("start: server answers")
            return show(core.URL, "Server is running", OK,
                        "Windows-MCP is ready on " + core.URL + "\nIn Nod paste the token (Connection info shortcut)."
                        "\nKeep your hands off the mouse for ~10 s after approving a click." +
                        "\n\nLatest log lines:\n" + core.tail(core.LOG),
                        [("stop server", lambda: core.stop_server())])
        time.sleep(1)
    core.event("start: server did not answer in 60 s")
    show(core.URL, "Server did not start", BAD,
         "No answer after 60 seconds. Log file: " + str(core.LOG) + "\nLauncher log: " + str(core.EVENTS) +
         "\n\nLatest log lines:\n" + core.tail(core.LOG))


def stop_window():
    core.event("Stop shortcut clicked")
    was = core.stop_server()
    time.sleep(1)
    if core.port_open():
        show(core.URL, "Could not stop the server", BAD, "Something still listens on " + core.URL)
    else:
        show(core.URL, "Server stopped" if was else "Server was not running", OK,
             "Use the Start shortcut to run it again.")
