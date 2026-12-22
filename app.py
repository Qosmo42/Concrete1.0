"""NORFIX demo app — Tkinter UI: license login, user login, register, session check."""

import tkinter as tk
from tkinter import messagebox, scrolledtext

from norfix import NorfixClient, NorfixError

# --- fill these in from your NORFIX dashboard (Apps -> your app) -------------
BASE_URL = "https://ahanov.net"
APP_NAME = "DemoApp"
OWNER_ID = "YOUR_OWNER_ID"
SECRET = "YOUR_APP_SECRET"
VERSION = "1.0"
# ----------------------------------------------------------------------------

client = NorfixClient(BASE_URL, APP_NAME, OWNER_ID, SECRET, VERSION)


def run(fn, *args):
    try:
        data = fn(*args)
    except NorfixError as exc:
        status = f"HTTP {exc.status}" if exc.status else "error"
        write(f"[{status}] {exc.message}")
        return None
    write(f"[ok] {data.get('message') or data}")
    return data


def write(text: str):
    out.configure(state="normal")
    out.insert("end", f"{text}\n")
    out.see("end")
    out.configure(state="disabled")


def on_license_login():
    key = license_entry.get().strip()
    if not key:
        messagebox.showwarning("NORFIX", "Enter a license key.")
        return
    run(client.license_login, key)


def on_user_login():
    run(client.login, user_entry.get().strip(), pass_entry.get())


def on_register():
    run(
        client.register,
        user_entry.get().strip(),
        pass_entry.get(),
        license_entry.get().strip(),
    )


def on_session_check():
    run(client.session_check)


def on_handshake():
    run(client.handshake)


root = tk.Tk()
root.title("NORFIX — License Demo")
root.geometry("560x480")
root.resizable(False, False)

frame = tk.Frame(root, padx=16, pady=16)
frame.pack(fill="both", expand=True)

tk.Label(frame, text="License key").grid(row=0, column=0, sticky="w")
license_entry = tk.Entry(frame, width=40)
license_entry.grid(row=0, column=1, sticky="w", pady=2)

tk.Label(frame, text="Username").grid(row=1, column=0, sticky="w")
user_entry = tk.Entry(frame, width=40)
user_entry.grid(row=1, column=1, sticky="w", pady=2)

tk.Label(frame, text="Password").grid(row=2, column=0, sticky="w")
pass_entry = tk.Entry(frame, width=40, show="•")
pass_entry.grid(row=2, column=1, sticky="w", pady=2)

buttons = tk.Frame(frame)
buttons.grid(row=3, column=0, columnspan=2, pady=12, sticky="w")
for label, cmd in (
    ("Handshake", on_handshake),
    ("License login", on_license_login),
    ("User login", on_user_login),
    ("Register", on_register),
    ("Session check", on_session_check),
):
    tk.Button(buttons, text=label, command=cmd, width=12).pack(side="left", padx=3)

out = scrolledtext.ScrolledText(frame, width=64, height=16, state="disabled")
out.grid(row=4, column=0, columnspan=2, pady=6)

write(f"HWID: {client.hwid}")
write("Fill in APP_NAME / OWNER_ID / SECRET at the top of app.py, then Handshake.")

root.mainloop()
