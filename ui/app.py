"""
Desktop UI (customtkinter). All real work happens in core.engine.Engine;
this file only draws and polls the engine's event queue.
"""
import os
import queue

import customtkinter as ctk

import config
from core.engine import Engine
from core.memory import CATEGORIES

try:
    import sounddevice as sd
except Exception:
    sd = None

GRAY = "#8b8b8b"
STATES = {
    "loading":      ("Loading models...", GRAY),
    "idle":         ("Idle - click Speak now", GRAY),
    "listening":    ("Listening for wake word", "#22c55e"),
    "followup":     ("Listening - say a follow-up", "#22c55e"),
    "recording":    ("Recording - speak now", "#ef4444"),
    "transcribing": ("Transcribing...", "#f59e0b"),
    "thinking":     ("Thinking...", "#f59e0b"),
    "executing":    ("Working on it...", "#3b82f6"),
    "speaking":     ("Speaking...", "#a855f7"),
}
STOPPABLE = {"transcribing", "thinking", "executing", "speaking"}
BUSY = STOPPABLE | {"recording"}
ICONS = {"running": (">", "#3b82f6"), "ok": ("\u2713", "#22c55e"),
         "failed": ("\u2717", "#ef4444"), "skipped": ("-", GRAY)}


def list_input_devices():
    names = ["System default"]
    if sd is None:
        return names
    try:
        apis = sd.query_hostapis()
        mme = [i for i, a in enumerate(apis) if "MME" in a["name"]]
        for i, d in enumerate(sd.query_devices()):
            if d["max_input_channels"] > 0 and (not mme or d["hostapi"] in mme):
                names.append(f"{i}: {d['name']}")
    except Exception:
        pass
    return names


class MemoryWindow(ctk.CTkToplevel):
    """View, add and delete what the assistant remembers about you."""

    def __init__(self, parent, memory):
        super().__init__(parent)
        self.memory = memory
        self.title("What I remember")
        self.geometry("620x520")
        self.transient(parent)
        ctk.CTkLabel(self, text="Personal memory", font=ctk.CTkFont(size=18, weight="bold")).pack(
            anchor="w", padx=16, pady=(14, 0))
        ctk.CTkLabel(self, text=f"Stored in {config.MEMORY_FILE}", text_color="gray60").pack(anchor="w", padx=16)
        self.listing = ctk.CTkScrollableFrame(self)
        self.listing.pack(fill="both", expand=True, padx=12, pady=10)
        add = ctk.CTkFrame(self, fg_color="transparent")
        add.pack(fill="x", padx=12, pady=(0, 12))
        add.grid_columnconfigure(0, weight=1)
        self.entry = ctk.CTkEntry(add, placeholder_text="Add a note, e.g. My Chrome account is me@gmail.com")
        self.entry.grid(row=0, column=0, sticky="ew")
        self.entry.bind("<Return>", lambda _e: self._add())
        self.cat = ctk.CTkOptionMenu(add, values=list(CATEGORIES), width=110)
        self.cat.set("general")
        self.cat.grid(row=0, column=1, padx=6)
        ctk.CTkButton(add, text="Add", width=70, command=self._add).grid(row=0, column=2)
        self.msg = ctk.CTkLabel(self, text="", text_color="#f87171")
        self.msg.pack(anchor="w", padx=16, pady=(0, 8))
        self.refresh()

    def refresh(self):
        self.memory.load()
        for w in self.listing.winfo_children():
            w.destroy()
        items = self.memory.all()
        if not items:
            ctk.CTkLabel(self.listing, text="Nothing saved yet. Tell the assistant things like "
                         "\"remember that Nidhi is my classmate\".", text_color=GRAY, wraplength=520,
                         justify="left").pack(anchor="w", padx=8, pady=8)
        for item in reversed(items):
            row = ctk.CTkFrame(self.listing)
            row.pack(fill="x", pady=3)
            row.grid_columnconfigure(1, weight=1)
            ctk.CTkLabel(row, text=item["category"], width=80, text_color=GRAY).grid(row=0, column=0, padx=6, pady=6)
            ctk.CTkLabel(row, text=item["text"], anchor="w", justify="left", wraplength=380).grid(
                row=0, column=1, sticky="w")
            ctk.CTkButton(row, text="Delete", width=60, height=26, fg_color="#b91c1c", hover_color="#991b1b",
                          command=lambda i=item["id"]: self._delete(i)).grid(row=0, column=2, padx=6)

    def _add(self):
        text = self.entry.get().strip()
        if not text:
            return
        try:
            self.memory.add(text, self.cat.get())
            self.entry.delete(0, "end")
            self.msg.configure(text="")
        except ValueError as e:
            self.msg.configure(text=str(e))
        self.refresh()

    def _delete(self, item_id):
        try:
            self.memory.remove(str(item_id))
        except ValueError:
            pass
        self.refresh()


class App(ctk.CTk):
    def __init__(self):
        super().__init__()
        self.title("Voice Assistant")
        self.geometry("1080x740")
        self.minsize(900, 640)
        self.engine = Engine()
        self.tool_rows = {}
        self._streaming = False
        self._mem_window = None

        self.grid_columnconfigure(1, weight=1)
        self.grid_rowconfigure(0, weight=1)
        self._build_sidebar()
        self._build_main()
        self.bind("<Escape>", lambda _e: self.engine.cancel())
        self.protocol("WM_DELETE_WINDOW", self._close)
        self.engine.start()
        self.after(50, self._poll)

    # ------------------------------------------------------------------ layout
    def _build_sidebar(self):
        sb = ctk.CTkScrollableFrame(self, width=250, corner_radius=0)
        sb.grid(row=0, column=0, sticky="nsew")
        ctk.CTkLabel(sb, text=config.ASSISTANT_NAME, font=ctk.CTkFont(size=22, weight="bold")).pack(
            anchor="w", padx=12, pady=(14, 0))
        ctk.CTkLabel(sb, text=f'Say "{config.WAKE_WORD_MODEL.replace("_", " ")}"', text_color="gray60").pack(
            anchor="w", padx=12)

        status = ctk.CTkFrame(sb)
        status.pack(fill="x", padx=6, pady=(12, 4))
        self.dot = ctk.CTkLabel(status, text="\u25cf", font=ctk.CTkFont(size=24), text_color=GRAY)
        self.dot.pack(side="left", padx=(12, 6), pady=6)
        self.status_label = ctk.CTkLabel(status, text="Starting...", anchor="w")
        self.status_label.pack(side="left", fill="x", expand=True)

        llm_row = ctk.CTkFrame(sb)
        llm_row.pack(fill="x", padx=6, pady=(0, 10))
        self.llm_dot = ctk.CTkLabel(llm_row, text="\u25cf", font=ctk.CTkFont(size=14), text_color=GRAY)
        self.llm_dot.pack(side="left", padx=(12, 6), pady=6)
        self.llm_label = ctk.CTkLabel(llm_row, text="Checking Ollama...", anchor="w", justify="left", wraplength=190)
        self.llm_label.pack(side="left", fill="x", expand=True, pady=4)

        ctk.CTkLabel(sb, text="Mic level").pack(anchor="w", padx=12)
        self.level_bar = ctk.CTkProgressBar(sb)
        self.level_bar.set(0)
        self.level_bar.pack(fill="x", padx=12, pady=(2, 8))
        ctk.CTkLabel(sb, text="Wake word score").pack(anchor="w", padx=12)
        self.wake_bar = ctk.CTkProgressBar(sb, progress_color="#22c55e")
        self.wake_bar.set(0)
        self.wake_bar.pack(fill="x", padx=12, pady=(2, 10))

        self.speak_btn = ctk.CTkButton(sb, text="Speak now", height=40, command=self.engine.trigger_voice)
        self.speak_btn.pack(fill="x", padx=12, pady=(0, 6))
        self.stop_btn = ctk.CTkButton(sb, text="Stop  (Esc)", height=40, fg_color="#b91c1c",
                                      hover_color="#991b1b", command=self.engine.cancel)
        self.stop_btn.pack(fill="x", padx=12, pady=(0, 12))

        ctk.CTkLabel(sb, text="Microphone").pack(anchor="w", padx=12)
        devices = list_input_devices()
        self.device_menu = ctk.CTkOptionMenu(sb, values=devices, command=self.engine.set_device, dynamic_resizing=False)
        self.device_menu.set(devices[0])
        self.device_menu.pack(fill="x", padx=12, pady=(2, 10))

        self.wake_switch = ctk.CTkSwitch(sb, text="Wake word", command=self._on_wake_toggle)
        self.wake_switch.select()
        self.wake_switch.pack(anchor="w", padx=12, pady=3)
        self.voice_switch = ctk.CTkSwitch(sb, text="Voice replies", command=self._on_voice_toggle)
        self.voice_switch.select()
        self.voice_switch.pack(anchor="w", padx=12, pady=3)
        self.follow_switch = ctk.CTkSwitch(sb, text="Follow-up listening", command=self._on_follow_toggle)
        if self.engine.followup_enabled:
            self.follow_switch.select()
        self.follow_switch.pack(anchor="w", padx=12, pady=(3, 10))

        ctk.CTkLabel(sb, text="Mic sensitivity").pack(anchor="w", padx=12)
        self.mic_slider = ctk.CTkSlider(sb, from_=0, to=1, command=self._on_mic_sens)
        self.mic_slider.set(self.engine.mic_sensitivity)
        self.mic_slider.pack(fill="x", padx=12, pady=(2, 8))
        self.wake_sens_label = ctk.CTkLabel(sb, text="")
        self.wake_sens_label.pack(anchor="w", padx=12)
        self.wake_slider = ctk.CTkSlider(sb, from_=0, to=1, command=self._on_wake_sens)
        self.wake_slider.set((0.9 - self.engine.wake_threshold) / 0.8)
        self.wake_slider.pack(fill="x", padx=12, pady=(2, 10))
        self._on_wake_sens(self.wake_slider.get())

        ctk.CTkLabel(sb, text="Default web AI").pack(anchor="w", padx=12)
        self.provider_menu = ctk.CTkOptionMenu(sb, values=list(config.AI_PROVIDER_URLS), command=self._on_provider)
        self.provider_menu.set(config.DEFAULT_AI_PROVIDER)
        self.provider_menu.pack(fill="x", padx=12, pady=(2, 12))

        ctk.CTkButton(sb, text="What I remember", fg_color="transparent", border_width=1,
                      command=self._open_memory).pack(fill="x", padx=12, pady=(0, 6))
        ctk.CTkButton(sb, text="Quit", fg_color="#374151", hover_color="#1f2937",
                      command=self._close).pack(fill="x", padx=12, pady=(0, 14))

    def _build_main(self):
        main = ctk.CTkFrame(self, fg_color="transparent")
        main.grid(row=0, column=1, sticky="nsew", padx=(8, 16), pady=14)
        main.grid_columnconfigure(0, weight=1)
        main.grid_rowconfigure(1, weight=1)

        header = ctk.CTkFrame(main, fg_color="transparent")
        header.grid(row=0, column=0, sticky="ew", pady=(0, 6))
        ctk.CTkLabel(header, text="Conversation", font=ctk.CTkFont(size=16, weight="bold")).pack(side="left")
        ctk.CTkButton(header, text="Clear", width=70, height=26, fg_color="transparent", border_width=1,
                      command=self._clear_chat).pack(side="right")

        self.chat = ctk.CTkTextbox(main, wrap="word", font=ctk.CTkFont(size=14))
        self.chat.grid(row=1, column=0, sticky="nsew")
        for tag, color in (("user", "#60a5fa"), ("assistant", "#4ade80"), ("result", "#e5e7eb"),
                           ("system", GRAY), ("error", "#f87171")):
            self.chat.tag_config(tag, foreground=color)
        self.chat.configure(state="disabled")

        act = ctk.CTkFrame(main)
        act.grid(row=2, column=0, sticky="ew", pady=(10, 0))
        ctk.CTkLabel(act, text="Activity", font=ctk.CTkFont(weight="bold")).pack(anchor="w", padx=12, pady=(8, 0))
        self.tool_box = ctk.CTkScrollableFrame(act, height=100, fg_color="transparent")
        self.tool_box.pack(fill="x", padx=6, pady=(0, 6))
        self._empty_activity()

        self.confirm_bar = ctk.CTkFrame(main, fg_color="#78350f")
        self.confirm_bar.grid(row=3, column=0, sticky="ew", pady=(10, 0))
        self.confirm_bar.grid_columnconfigure(0, weight=1)
        self.confirm_label = ctk.CTkLabel(self.confirm_bar, text="", anchor="w", justify="left", wraplength=540)
        self.confirm_label.grid(row=0, column=0, sticky="ew", padx=12, pady=10)
        ctk.CTkButton(self.confirm_bar, text="Yes", width=80, fg_color="#16a34a", hover_color="#15803d",
                      command=lambda: self.engine.answer_confirm(True)).grid(row=0, column=1, padx=4)
        ctk.CTkButton(self.confirm_bar, text="No", width=70, fg_color="#b91c1c", hover_color="#991b1b",
                      command=lambda: self.engine.answer_confirm(False)).grid(row=0, column=2, padx=(4, 12))
        self.confirm_bar.grid_remove()

        row = ctk.CTkFrame(main, fg_color="transparent")
        row.grid(row=4, column=0, sticky="ew", pady=(10, 0))
        row.grid_columnconfigure(0, weight=1)
        self.entry = ctk.CTkEntry(row, height=40, placeholder_text="Ask me anything, or tell me what to do...")
        self.entry.grid(row=0, column=0, sticky="ew")
        self.entry.bind("<Return>", lambda _e: self._send())
        ctk.CTkButton(row, text="Send", width=90, height=40, command=self._send).grid(row=0, column=1, padx=(8, 0))

    # ----------------------------------------------------------------- actions
    def _send(self):
        text = self.entry.get().strip()
        if text:
            self.entry.delete(0, "end")
            self.engine.submit_text(text)

    def _on_wake_toggle(self):
        self.engine.set_wake_enabled(bool(self.wake_switch.get()))

    def _on_voice_toggle(self):
        self.engine.speaker.enabled = bool(self.voice_switch.get())
        if not self.engine.speaker.enabled:
            self.engine.speaker.stop()

    def _on_follow_toggle(self):
        self.engine.followup_enabled = bool(self.follow_switch.get())

    def _on_mic_sens(self, value):
        self.engine.mic_sensitivity = float(value)

    def _on_wake_sens(self, value):
        thr = round(0.9 - 0.8 * float(value), 2)
        self.engine.wake_threshold = thr
        self.wake_sens_label.configure(text=f"Wake word sensitivity (fires at {thr})")

    def _on_provider(self, value):
        config.DEFAULT_AI_PROVIDER = value

    def _open_memory(self):
        if self._mem_window is not None and self._mem_window.winfo_exists():
            self._mem_window.refresh()
            self._mem_window.focus()
            return
        self._mem_window = MemoryWindow(self, self.engine.memory)

    def _clear_chat(self):
        self.chat.configure(state="normal")
        self.chat.delete("1.0", "end")
        self.chat.configure(state="disabled")

    def _close(self):
        """Quit for real: stop speech, close the automation browser, end the process."""
        try:
            self.engine.shutdown()
        except Exception:
            pass
        try:
            self.destroy()
        except Exception:
            pass
        os._exit(0)

    # ----------------------------------------------------------- event polling
    def _poll(self):
        try:
            while True:
                kind, payload = self.engine.events.get_nowait()
                self._handle(kind, payload)
        except queue.Empty:
            pass
        self.after(50, self._poll)

    def _handle(self, kind, payload):
        if kind == "level":
            rms, score = payload
            self.level_bar.set(min(1.0, rms / 2500.0))
            self.wake_bar.set(min(1.0, score))
        elif kind == "state":
            self._set_state(payload)
        elif kind == "llm":
            ok, msg = payload
            self.llm_dot.configure(text_color="#22c55e" if ok else "#ef4444")
            self.llm_label.configure(text=msg)
        elif kind == "log":
            self._append(payload, "system")
        elif kind == "error":
            self._append("Error: " + str(payload)[:300], "error")
        elif kind == "user":
            self._append(f"You: {payload}", "user")
        elif kind == "assistant":
            self._append(f"{config.ASSISTANT_NAME}: {payload}", "assistant")
        elif kind == "assistant_delta":
            self._delta(payload)
        elif kind == "assistant_end":
            self._end_stream()
        elif kind == "turn_start":
            self._empty_activity()
        elif kind == "tool":
            self._tool(payload)
        elif kind == "confirm":
            self.confirm_label.configure(text=payload + "   (say yes or no, or use the buttons)")
            self.confirm_bar.grid()
        elif kind == "confirm_done":
            self.confirm_bar.grid_remove()

    def _set_state(self, state):
        text, color = STATES.get(state, (state, GRAY))
        self.dot.configure(text_color=color)
        self.status_label.configure(text=text)
        self.speak_btn.configure(state="disabled" if state in BUSY else "normal")

    # -------------------------------------------------------------------- chat
    def _append(self, text, tag):
        self._end_stream()
        self.chat.configure(state="normal")
        self.chat.insert("end", text + "\n\n", tag)
        self.chat.configure(state="disabled")
        self.chat.see("end")

    def _delta(self, piece):
        self.chat.configure(state="normal")
        if not self._streaming:
            self._streaming = True
            self.chat.insert("end", f"{config.ASSISTANT_NAME}: ", "assistant")
        self.chat.insert("end", piece, "assistant")
        self.chat.configure(state="disabled")
        self.chat.see("end")

    def _end_stream(self):
        if self._streaming:
            self._streaming = False
            self.chat.configure(state="normal")
            self.chat.insert("end", "\n\n", "assistant")
            self.chat.configure(state="disabled")

    # ---------------------------------------------------------------- activity
    def _empty_activity(self):
        for w in self.tool_box.winfo_children():
            w.destroy()
        self.tool_rows.clear()
        self._idle_label = ctk.CTkLabel(self.tool_box, text="Tools I use will show up here", text_color=GRAY)
        self._idle_label.pack(anchor="w", padx=6)

    def _tool(self, info):
        if not self.tool_rows and self._idle_label.winfo_exists():
            self._idle_label.destroy()
        icon, color = ICONS.get(info["status"], ICONS["running"])
        extra = f"   ({info['detail']})" if info.get("detail") else ""
        text = f"{icon}  {info['name']}  -  {info['args']}{extra}"
        label = self.tool_rows.get(info["id"])
        if label is None:
            label = ctk.CTkLabel(self.tool_box, text=text, text_color=color, anchor="w", justify="left", wraplength=620)
            label.pack(fill="x", padx=6, pady=1)
            self.tool_rows[info["id"]] = label
        else:
            label.configure(text=text, text_color=color)


def run():
    ctk.set_appearance_mode("dark")
    ctk.set_default_color_theme("blue")
    App().mainloop()
