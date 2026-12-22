"""Local policy editing with the same types and units as the API."""

import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

from .profile import Profile


def configure(parent, selected, zh=True):
    def t(en, cn):
        return cn if zh else en

    try:
        policy = Profile.load(Path(selected.get())) if selected.get() else Profile()
    except (ValueError, OSError) as err:
        messagebox.showerror(t("Could not open profile", "打开规范失败"), str(err), parent=parent)
        return
    win = tk.Toplevel(parent)
    win.title(t("Print profile  ·  DocxFoundry", "打印规范  ·  DocxFoundry"))
    win.transient(parent)
    win.grab_set()
    panel = ttk.Frame(win, padding=16)
    panel.pack(expand=True, fill="both")
    current = policy.model_dump(mode="json", exclude_none=True)
    page = current["page_mm"]
    head = current.get("headers", {})
    values = {}

    def field(key, caption, value, row, column, choices=()):
        var = tk.StringVar(value=str(value))
        values[key] = var
        ttk.Label(panel, text=caption).grid(row=row, column=2 * column, sticky="w", pady=5, padx=(8, 4))
        control = (
            ttk.Combobox(panel, textvariable=var, state="readonly", values=choices, width=18)
            if choices
            else ttk.Entry(panel, textvariable=var, width=20)
        )
        control.grid(row=row, column=2 * column + 1, padx=5)

    field("name", t("Name", "规范名称"), policy.name, 0, 0)
    field("binding", t("Binding", "装订方式"), page["binding"], 0, 1, ["left", "mirror"])
    for i, (k, name) in enumerate(
        [
            ("width", t("Width", "纸宽")),
            ("height", t("Height", "纸高")),
            ("top", t("Top", "上边距")),
            ("bottom", t("Bottom", "下边距")),
            ("left", t("Left", "左边距")),
            ("right", t("Right", "右边距")),
            ("gutter", t("Gutter", "装订线")),
        ]
    ):
        field(k, name + " (mm)", page[k], 1 + i // 2, i % 2)
    field("tolerance_mm", t("Tolerance (mm)", "允许偏差 (mm)"), policy.tolerance_mm, 4, 1)
    field("anchor", t("Text origin", "起点检测"), policy.anchor, 5, 0, ["none", "first", "leftmost"])
    field("body_page", t("First body page", "正文起始物理页"), policy.body_page, 5, 1)
    field("folio", t("Page label", "页码格式"), policy.folio or "", 6, 0)
    enabled = tk.BooleanVar(value=bool(head))
    ttk.Checkbutton(panel, variable=enabled, text=t("Use running heads", "设置奇偶页眉")).grid(
        row=6, column=2, columnspan=2, sticky="w"
    )
    field("odd", t("Odd pages", "奇数页眉"), head.get("odd", ""), 7, 0)
    field("even", t("Even pages", "偶数页眉"), head.get("even", ""), 7, 1)
    field("from_section", t("First section", "页眉起始节"), head.get("from_section", 1), 8, 0)
    field("from_page", t("First header page", "页眉起始物理页"), head.get("from_page", 1), 8, 1)
    ttk.Label(
        panel,
        text=t(
            "Use left for fixed binding or mirror for facing pages. Choose first for the first line, leftmost for the leftmost text,\nor none to skip alignment. Use {n} for the page number. Styles and section overrides are preserved.",
            "left 固定靠左，mirror 镜像装订。first 测首行，leftmost 测最左文字，none 跳过。\n页码用 {n} 表示数字，例如 -{n}-。原有样式与分节例外随文件保留。",
        ),
    ).grid(row=9, columnspan=4, sticky="w", pady=12)

    bounds = tk.BooleanVar(value=policy.check_bounds)
    ttk.Checkbutton(panel, variable=bounds, text=t("Check body bounds", "检测正文越界")).grid(
        row=10, column=0, columnspan=2, sticky="w"
    )

    def save():
        try:
            data = current.copy()
            data["check_bounds"] = bounds.get()
            data["page_mm"] = {key: values[key].get() for key in page}
            data.update({k: values[k].get() for k in ("name", "body_page", "anchor", "tolerance_mm")})
            data["folio"] = values["folio"].get() or None
            data["headers"] = (
                (head | {k: values[k].get() for k in ("odd", "even", "from_section", "from_page")})
                if enabled.get()
                else None
            )
            changed = Profile.model_validate(data)
            f = filedialog.asksaveasfilename(
                parent=win, defaultextension=".yaml", initialfile="print.yaml"
            )
            if f:
                changed.dump(Path(f))
                selected.set(f)
                win.destroy()
        except (ValueError, OSError) as err:
            messagebox.showerror(t("Could not save profile", "无法另存规范"), str(err)[:400], parent=win)

    ttk.Button(
        panel, text=t("Save profile and use", "另存规范并使用"), command=save, style="Accent.TButton"
    ).grid(row=10, column=2, columnspan=2, sticky="e")
