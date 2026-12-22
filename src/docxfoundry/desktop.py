"""Local workbench. The worker only receives plain values and paths."""

import json
import locale
import os
import tkinter as tk
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tkinter import filedialog, ttk

from . import Profile, audit, convert, extract, finalize, format_doc, inspect, plan
from .artifacts import RevisionConflict
from .pages import summary
from .policy_editor import configure
from .review import save
from .routes import ROUTES

NAVY, INK, MUTED, GREEN, PAPER = "#102538", "#173449", "#52697b", "#007565", "#f1f5f8"


def execute(action, src, profile, baseline, dest, options, proposal):
    if action == "inspect":
        return inspect(src)
    if action == "extract":
        policy = extract(src)
        policy.dump(dest)
        return policy.model_dump(mode="json", exclude_none=True)
    if action == "convert":
        return convert(src, dest, **options)
    policy = Profile.load(profile)
    if action == "plan":
        return plan(src, policy)
    if action == "apply":
        if proposal and proposal["profile_revision"] != policy.revision:
            raise RevisionConflict("Profile changed since preview. Preview changes again.")
        return format_doc(src, policy, dest, expected=proposal.get("revision"))
    pdf = finalize(src, dest.parent) if action == "publish" else src
    report = audit(pdf, policy, baseline=baseline, images=True)
    save(report, dest)
    return summary(report)


class Workbench:
    def __init__(self, root, pool, lang):
        self.root, self.pool = root, pool
        self.zh = (lang or locale.getlocale()[0] or "en").lower().startswith(("zh", "chinese"))
        self.task = "document"
        self.busy = False
        self.proposal = {}
        self.history = []
        self.source, self.policy, self.baseline = (tk.StringVar() for _ in range(3))
        self.language = tk.StringVar(value="eng")
        self.dpi = tk.StringVar(value="200")
        self.tex = tk.StringVar(value="xelatex")
        self.section = tk.StringVar(value="1")
        self.toc = tk.BooleanVar()
        self.mode = ""
        root.title("DocxFoundry")
        root.geometry("1080x740")
        root.minsize(875, 640)
        root.protocol("WM_DELETE_WINDOW", self.close)
        root.bind("<Control-o>", lambda _: self.browse(self.source, "*.pdf *.docx *.md"))
        self.source.trace_add("write", self.update_modes)
        self.render()

    def t(self, en, zh):
        return zh if self.zh else en

    def render(self):
        t = self.t
        for widget in self.root.winfo_children():
            widget.destroy()
        font = t("Segoe UI", "Microsoft YaHei UI")
        style = ttk.Style(self.root)
        style.theme_use("clam")
        style.configure(".", font=(font, 10), foreground=INK, background="white")
        style.configure("TButton", padding=(11, 7), borderwidth=0, background="#e9eff4")
        style.map("TButton", background=[("active", "#d9e7ef")])
        style.configure("Accent.TButton", background=GREEN, foreground="white")
        style.map("Accent.TButton", background=[("active", "#005949")])
        style.configure("TEntry", padding=6, bordercolor="#d2dfe6")
        style.configure("TCombobox", padding=5)
        style.configure("Treeview", rowheight=31, borderwidth=0)
        style.configure("Treeview.Heading", padding=6, background=PAPER, borderwidth=0)
        style.configure("Horizontal.TProgressbar", background=GREEN, troughcolor=PAPER, borderwidth=0)
        self.labels = {
            "document": t("Document", "文稿"),
            "format": t("Formatting", "排版"),
            "convert": t("Convert", "转换"),
            "review": t("Page review", "版面复核"),
            "inspect": t("Inspect document", "检查文稿"),
            "extract": t("Extract profile", "提取规范"),
            "plan": t("Preview changes", "预览改动"),
            "apply": t("Save formatted copy", "排版另存"),
            "audit": t("Review PDF", "检查 PDF"),
            "publish": t("Publish with Word", "Word 导出"),
        }
        tips = {
            "document": t(
                "Inspect the outline, sections and objects in a Word document.",
                "查看 Word 的章节、分节、公式和图表，提取规范草稿。",
            ),
            "format": t(
                "Compare the document with your profile before saving a new copy.",
                "对照规范预览逐项差异，再将排版结果另存为新文件。",
            ),
            "convert": t(
                "Choose a local engine. Use external apps only with trusted files.",
                "按输入类型选择转换方式。仅用外部程序处理可信文件。",
            ),
            "review": t(
                "Check a PDF or publish a trusted DOCX in Word. Add an earlier PDF to compare.",
                "检查 PDF 或用 Word 导出可信文稿。可选取旧版 PDF 逐页对照。",
            ),
        }
        nav = tk.Frame(self.root, bg=NAVY, width=195)
        nav.pack(side="left", fill="y")
        nav.pack_propagate(False)
        tk.Label(nav, text="DocxFoundry", font=("Georgia", 17, "bold"), bg=NAVY, fg="white").pack(
            pady=(30, 36)
        )
        for i, key in enumerate(tips, 1):
            active = key == self.task
            tk.Button(
                nav,
                text=f"0{i}     " + self.labels[key],
                command=lambda k=key: self.switch(k),
                relief="flat",
                bd=0,
                anchor="w",
                padx=17,
                pady=13,
                cursor="hand2",
                font=(font, 11),
                fg="#70f2da" if active else "#e3edf7",
                bg="#1c4051" if active else NAVY,
                activebackground="#1c4051",
                activeforeground="white",
            ).pack(fill="x", padx=10, pady=2)
        tk.Button(
            nav,
            text=t("Switch to ZH", "Switch to English"),
            command=self.toggle_language,
            font=(font, 10),
            bg=NAVY,
            fg="#a2dfd8",
            relief="flat",
            bd=0,
            cursor="hand2",
        ).pack(side="bottom", pady=24)
        main = tk.Frame(self.root, bg=PAPER, padx=24, pady=19)
        main.pack(fill="both", expand=True)
        tk.Label(main, text=self.labels[self.task], font=(font, 20, "bold"), fg=INK, bg=PAPER).pack(
            anchor="w"
        )
        tk.Label(main, text=tips[self.task], font=(font, 10), fg=MUTED, bg=PAPER).pack(
            anchor="w", pady=(2, 14)
        )
        form = ttk.Frame(main, padding=(17, 13))
        form.pack(fill="x")
        form.columnconfigure(1, weight=1)

        def field(row, label, var, types):
            ttk.Label(form, text=label).grid(row=row, column=0, sticky="w", padx=(0, 12))
            e = ttk.Entry(form, textvariable=var)
            e.grid(row=row, column=1, sticky="ew", pady=5)
            e.xview_moveto(1)
            ttk.Button(form, text=t("Browse", "选择文件"), command=lambda: self.browse(var, types)).grid(
                row=row, column=2, padx=(10, 0)
            )

        types = {
            "document": "*.docx",
            "format": "*.docx",
            "convert": "*.docx *.pdf *.md *.tex",
            "review": "*.pdf *.docx",
        }
        field(0, t("Source", "原稿"), self.source, types[self.task])
        if self.task in ("format", "review"):
            field(1, t("Profile", "排版规范"), self.policy, "*.yaml *.yml *.json")
        if self.task == "review":
            field(2, t("Earlier PDF (optional)", "旧版 PDF（选填）"), self.baseline, "*.pdf")
        if self.task == "convert":
            ttk.Label(form, text=t("Method", "转换方式")).grid(row=1, column=0, sticky="w", padx=(0, 12))
            self.choice = ttk.Combobox(form, state="readonly")
            self.choice.grid(row=1, column=1, columnspan=2, sticky="ew", pady=6)
            self.choice.bind("<<ComboboxSelected>>", self.options)
            self.extras = ttk.Frame(form)
            self.extras.grid(row=2, column=0, columnspan=3, sticky="ew")
            self.update_modes()
        bar = ttk.Frame(form)
        bar.grid(row=3, column=0, columnspan=3, sticky="ew", pady=(9, 0))
        if self.task in ("format", "review"):
            ttk.Button(
                bar,
                text=t("Edit profile", "新建或调整规范"),
                command=lambda: configure(self.root, self.policy, self.zh),
            ).pack(side="left")
        actions = {
            "document": ["inspect", "extract"],
            "format": ["plan", "apply"],
            "convert": ["convert"],
            "review": ["audit"] + (["publish"] if os.name == "nt" else []),
        }
        for i, action in enumerate(actions[self.task]):
            label = t("Convert and save", "转换另存") if action == "convert" else self.labels[action]
            ttk.Button(
                bar,
                text=label,
                command=lambda a=action: self.start(a),
                style="TButton" if i else "Accent.TButton",
            ).pack(side="right", padx=4)
        self.progress = ttk.Progressbar(main, mode="indeterminate")

        self.status = tk.Label(
            main, bg=PAPER, fg=MUTED, anchor="w", justify="left", font=(font, 10), wraplength=630
        )
        self.status.pack(fill="x", pady=(12, 12))
        panel = ttk.Frame(main, padding=12)
        panel.pack(fill="both", expand=True)
        tools = ttk.Frame(panel)
        tools.pack(fill="x", pady=(0, 8))
        ttk.Label(tools, text=t("Results", "处理记录"), font=(font, 11, "bold")).pack(
            side="left", padx=6
        )
        self.past = ttk.Combobox(tools, state="readonly", width=25)
        self.past.pack(side="left", padx=6, fill="x", expand=True)
        self.past.bind("<<ComboboxSelected>>", self.results)
        self.open_button = ttk.Button(tools, text=t("Open output", "打开结果"), command=self.open_output)
        self.open_button.pack(side="right")
        self.copy_button = ttk.Button(tools, text=t("Copy JSON", "复制 JSON"), command=self.copy)
        self.copy_button.pack(side="right", padx=6)
        self.table = ttk.Treeview(
            panel, columns=("key", "value", "next"), show="headings", selectmode="browse"
        )
        scroll = ttk.Scrollbar(panel, command=self.table.yview)
        self.table.configure(yscrollcommand=scroll.set)
        scroll.pack(side="right", fill="y")
        self.table.pack(fill="both", expand=True)
        self.table.bind("<Double-1>", self.details)
        self.table.bind("<Return>", self.details)
        self.table.tag_configure("stripe", background="#f5f9fb")
        self.refresh()

    def details(self, event):
        if not self.table.selection():
            return
        item = self.table.selection()[0]
        dialog = tk.Toplevel(self.root)
        dialog.title(self.t("Result details", "详细结果"))
        dialog.transient(self.root)
        from tkinter.scrolledtext import ScrolledText

        box = ScrolledText(
            dialog,
            wrap="word",
            width=65,
            height=14,
            padx=16,
            pady=12,
            relief="flat",
            font=("Segoe UI", 11),
            fg=INK,
        )
        box.pack(expand=True, fill="both")
        for col in self.table["columns"]:
            title = self.table.heading(col, "text")
            box.insert("end", title + "\n", "title")
            box.insert("end", self.table.set(item, col) + "\n\n")
        box.tag_configure("title", foreground=GREEN, font=("Segoe UI", 10, "bold"))
        box.configure(state="disabled")
        dialog.bind("<Escape>", lambda _: dialog.destroy())

    def switch(self, task):
        if not self.busy:
            self.task = task
            self.render()

    def toggle_language(self):
        if not self.busy:
            self.zh = not self.zh
            self.render()

    def browse(self, var, types):
        if not self.busy:
            file = filedialog.askopenfilename(filetypes=[(self.t("Files", "文件"), types)])
            if file:
                var.set(file)

    def update_modes(self, *_):
        if self.task != "convert":
            return
        t = self.t
        from .routes import CATALOG

        labels = {k: t(r.en, r.zh) for k, r in CATALOG.items()}
        ext = Path(self.source.get()).suffix.lower()
        self.modes = [
            k
            for k, (a, b) in ROUTES.items()
            if (os.name == "nt" or k not in ("word", "reflow")) and (not ext or ext == a)
        ]
        self.choice.configure(
            values=[
                f"{a[1:].upper()} → {b[1:].upper()}    ·    {labels[k]}"
                for k in self.modes
                for a, b in [ROUTES[k]]
            ]
        )
        if self.modes:
            self.choice.current(self.modes.index(self.mode) if self.mode in self.modes else 0)
        else:
            self.choice.set("")
        self.options()

    def options(self, *_):
        self.mode = self.modes[self.choice.current()] if self.modes else ""
        t = self.t
        for widget in self.extras.winfo_children():
            widget.destroy()

        def entry(label, var):
            ttk.Label(self.extras, text=label).pack(side="left")
            ttk.Entry(self.extras, width=10, textvariable=var).pack(side="left", padx=10)

        if self.mode in ("latex", "article"):
            ttk.Combobox(
                self.extras,
                textvariable=self.tex,
                state="readonly",
                width=12,
                values=["xelatex", "tectonic"],
            ).pack(side="left", padx=(0, 15))
            if self.mode == "latex":
                entry(t("First section", "起始节"), self.section)
            ttk.Checkbutton(self.extras, text=t("Contents", "目录"), variable=self.toc).pack(side="left")
        if self.mode in ("ocr", "facsimile"):
            entry("DPI", self.dpi)
        if self.mode == "ocr":
            entry(t("OCR languages", "识别语言"), self.language)

    def start(self, action):
        if self.busy:
            return
        t = self.t
        src, profile = Path(self.source.get()), Path(self.policy.get())
        baseline = Path(self.baseline.get()) if self.task == "review" and self.baseline.get() else None
        options = {}
        required = ".pdf" if action == "audit" else ".docx"
        suffix = {"apply": ".docx", "audit": ".html", "extract": ".yaml"}.get(action)
        if action == "convert":
            if not self.mode:
                return self.error(t("Choose a matching source file.", "请选择支持的文件。"))
            required, suffix = ROUTES[self.mode]
            options["mode"] = self.mode
            if self.mode in ("latex", "article"):
                options.update(
                    tex=self.tex.get(),
                    toc=self.toc.get(),
                    from_section=self.section.get() if self.mode == "latex" else 1,
                )
            if self.mode in ("ocr", "facsimile"):
                options.update(language=self.language.get(), dpi=self.dpi.get())
            for key in ("dpi", "from_section"):
                if key in options:
                    try:
                        options[key] = int(options[key])
                    except ValueError:
                        return self.error(t("Enter a whole number.", "请输入整数。"))
        if not src.is_file() or src.suffix.lower() != required:
            return self.error(t("Choose an input file of type ", "请选择输入文件，格式为 ") + required)
        if self.task in ("format", "review") and not profile.is_file():
            return self.error(t("Select a profile.", "请选择规范。"))
        dest = None
        if suffix:
            path = filedialog.asksaveasfilename(
                defaultextension=suffix, initialfile=f"{src.stem}-{action}{suffix}"
            )
            if not path:
                return
            dest = Path(path)
        if action == "publish":
            folder = filedialog.askdirectory()
            if not folder:
                return
            dest = Path(folder) / (src.stem + "-release") / "review.html"
        self.busy = True
        self.status.configure(text=self.labels[action] + t(" in progress…", "处理中…"), fg=GREEN)
        self.progress.pack(before=self.status, fill="x", pady=(9, 0))
        self.progress.start()
        self.root.configure(cursor="watch")
        proposal = self.proposal.get((src, profile), {})
        future = self.pool.submit(execute, action, src, profile, baseline, dest, options, proposal)
        future.add_done_callback(
            lambda f: self.root.after(0, self.finish, f, action, src, profile, dest)
        )

    def error(self, msg):
        self.status.configure(text=str(msg)[:220], fg="#aa431c")

    def finish(self, f, action, src, profile, dest):
        self.progress.stop()
        self.progress.pack_forget()
        self.root.configure(cursor="")
        self.busy = False
        try:
            data = f.result()
        except Exception as e:
            self.error(e)
            return
        if action == "plan":
            self.proposal[src, profile] = data
        if action == "extract":
            self.policy.set(str(dest))
        if action == "apply" and Path(self.source.get()) == src:
            self.source.set(str(dest))
        self.history.append((action, src, data, dest))
        self.refresh()
        if action in ("audit", "publish"):
            self.open_output()

    def refresh(self):
        self.past.configure(
            values=[
                f"{i}   {self.labels[a]}  ·  {s.name}" for i, (a, s, _, _) in enumerate(self.history, 1)
            ]
        )
        if self.history:
            self.past.current(len(self.history) - 1)
        self.results()

    def display(self, value, unit=""):
        if value is None:
            return "—"
        if isinstance(value, bool):
            return self.t("Yes", "是") if value else self.t("No", "否")
        if isinstance(value, dict):
            return "  ·  ".join(f"{k} = {v}" for k, v in value.items())
        return str(value) + unit

    def results(self, *_):
        t = self.t
        action, src, data, dest = (
            self.history[self.past.current()] if self.history else ("", None, {}, None)
        )
        self.copy_button.configure(state="normal" if self.history else "disabled")
        self.open_button.configure(state="normal" if dest else "disabled")
        self.table.delete(*self.table.get_children())
        rows = []
        titles = (t("Property", "项目"), t("Value", "结果"), t("Details", "详情"))
        if "changes" in data:
            titles = (t("Target / property", "对象与属性"), t("Before", "原值"), t("After", "新值"))
            for r in data["changes"]:
                key = r["property"]
                target = (
                    r["target"]
                    .replace("section:", t("Section ", "节 "))
                    .replace("style:", t("Style ", "样式 "))
                    .replace("document", t("Document", "文稿"))
                )
                unit = (
                    " mm"
                    if r["target"].startswith("section:") and key not in ("binding", "running_head")
                    else (" pt" if key.endswith("_pt") else "")
                )
                name = key.removesuffix("_pt").replace("_", " ").capitalize()
                if self.zh:
                    name = {
                        "width": "纸宽",
                        "height": "纸高",
                        "left": "左边距",
                        "right": "右边距",
                        "top": "上边距",
                        "bottom": "下边距",
                        "gutter": "装订线",
                        "binding": "装订方式",
                        "odd_even": "奇偶页不同",
                        "running_head": "页眉",
                        "latin": "西文字体",
                        "east_asia": "中文字体",
                        "size_pt": "字号",
                        "line_pt": "行距",
                        "bold": "加粗",
                    }.get(key, name)
                rows.append(
                    (
                        target + " / " + name,
                        self.display(r["before"], unit),
                        self.display(r["after"], unit),
                    )
                )
            if not rows:
                rows.append((t("No changes", "无需更改"), "—", "—"))
        elif "issues" in data:
            titles = (t("Page / check", "页码与项目"), t("Expected", "要求"), t("Measured", "实测"))
            rows = [
                (f"{r['page'] or '—'} / {r['code']}", r["expected"], r["actual"]) for r in data["issues"]
            ]
            rows.extend((n, t("Manual review", "人工复核"), "—") for n in data["unmeasured"])
            if c := data.get("comparison"):
                rows.extend(
                    (f"{r['page']} / {r['code']}", r["expected"], t("Resolved", "已消除"))
                    for r in c["resolved"]
                )
            if not rows:
                rows.extend((k, "—", t("Passed", "通过")) for k in data["checks"])
        elif self.history:
            for k, v in data.items():
                if isinstance(v, dict):
                    rows.extend((name, val, k) for name, val in v.items())
                elif isinstance(v, list):
                    rows.extend((k, i, self.display(item)) for i, item in enumerate(v, 1))
                else:
                    rows.append((k, v, ""))
        else:
            rows = [
                ("01", self.labels["document"], "DOCX"),
                ("02", self.labels["format"], "YAML / JSON"),
                ("03", self.labels["convert"], "DOCX / PDF / MD"),
                ("04", self.labels["review"], "PDF / HTML"),
            ]
        for key, title, width in zip(self.table["columns"], titles, (235, 160, 195), strict=True):
            self.table.heading(key, text=title, anchor="w")
            self.table.column(key, width=width, anchor="w")
        for i, row in enumerate(rows):
            self.table.insert(
                "",
                "end",
                values=[self.display(v) for v in row],
                tags=("stripe",) if i % 2 else (),
            )
        if self.busy:
            return
        info = t("Choose a source file to begin.   Ctrl+O", "选择文件开始。   Ctrl+O")
        if self.history:
            info = self.labels[action] + "  ·  " + str(dest or src)
            if "page_count" in data and "status" in data:
                info += f"  ·  {data['status']}  ·  {data['page_count']} " + t("pages", "页")
            if "changes" in data:
                info += f"  ·  {len(rows)} " + t("changes", "处改动")
        self.status.configure(text=info, fg=GREEN if data.get("status", "pass") == "pass" else "#aa431c")

    def copy(self):
        self.root.clipboard_clear()
        self.root.clipboard_append(
            json.dumps(self.history[self.past.current()][2], ensure_ascii=False, indent=2, default=str)
        )

    def open_output(self):
        target = self.history[self.past.current()][3]
        if target:
            suffix = ("#lang=zh" if self.zh else "#lang=en") if target.suffix == ".html" else ""
            webbrowser.open(target.resolve().as_uri() + suffix)

    def close(self):
        if self.busy:
            self.error(self.t("Wait for the current operation to finish.", "请等待本次操作完成。"))
        else:
            self.root.destroy()


def launch(lang=None):
    root = tk.Tk()
    with ThreadPoolExecutor(max_workers=1) as pool:
        Workbench(root, pool, lang)
        root.mainloop()
