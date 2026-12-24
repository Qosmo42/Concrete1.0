# -*- coding: utf-8 -*-
"""根据 app/data/plants.js 生成植物生长时间 Excel。"""
from __future__ import annotations

import json
import re
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
DATA = PROJECT / "app" / "data" / "plants.js"
OUTPUT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\TomaPlan植物生长时间.xlsx")

SEASON_ORDER = {"spring": 1, "summer": 2, "autumn": 3, "winter": 4, "special": 5}
SEASON_CN = {"spring": "春", "summer": "夏", "autumn": "秋", "winter": "冬", "special": "特殊"}
TYPE_ORDER = {"flower": 1, "tree": 2}
TYPE_CN = {"flower": "花草", "tree": "树木"}


def rule_label(minutes: int) -> str:
    if minutes <= 120:
        return "≤2h"
    if minutes <= 300:
        return "(2,5]h"
    if minutes <= 540:
        return "(5,9]h"
    if minutes <= 840:
        return "(9,14]h"
    if minutes <= 1200:
        return "(14,20]h"
    return ">20h"


def duration_label(minutes: int) -> str:
    h, m = divmod(minutes, 60)
    if h and m:
        return f"{h}小时{m}分钟"
    if h:
        return f"{h}小时"
    return f"{m}分钟"


text = DATA.read_text(encoding="utf-8")
items = []
for m in re.finditer(
    r'\{ id: "([^"]+)", name: "([^"]+)", season: "([^"]+)", type: "([^"]+)", days: (\d+), growMin: (\d+)',
    text,
):
    items.append(
        {
            "id": m.group(1),
            "name": m.group(2),
            "season": m.group(3),
            "type": m.group(4),
            "days": int(m.group(5)),
            "growMin": int(m.group(6)),
        }
    )

assert len(items) == 163, f"expected 163, got {len(items)}"
items.sort(
    key=lambda x: (
        SEASON_ORDER[x["season"]],
        TYPE_ORDER[x["type"]],
        x["growMin"],
        x["name"],
    )
)

wb = Workbook()
ws = wb.active
ws.title = "植物生长时间"

headers = [
    "序号",
    "植物名",
    "季节",
    "类别",
    "原始生长分钟",
    "原始生长小时",
    "生长时间（时:分）",
    "成长时限（天）",
    "时限档位",
]
ws.append(headers)
for idx, item in enumerate(items, 1):
    ws.append(
        [
            idx,
            item["name"],
            SEASON_CN[item["season"]],
            TYPE_CN[item["type"]],
            item["growMin"],
            round(item["growMin"] / 60, 2),
            duration_label(item["growMin"]),
            item["days"],
            rule_label(item["growMin"]),
        ]
    )

# 表头样式
header_fill = PatternFill("solid", fgColor="2F6B4F")
header_font = Font(name="微软雅黑", size=11, bold=True, color="FFFFFF")
thin = Side(style="thin", color="D9E2DC")
border = Border(left=thin, right=thin, top=thin, bottom=thin)
for cell in ws[1]:
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center")
    cell.border = border

body_font = Font(name="微软雅黑", size=10, color="202822")
for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=1, max_col=len(headers)):
    for cell in row:
        cell.font = body_font
        cell.border = border
        cell.alignment = Alignment(horizontal="center" if cell.column in (1, 3, 4, 7, 8, 9) else "left", vertical="center")

for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=5, max_col=6):
    for cell in row:
        cell.alignment = Alignment(horizontal="right", vertical="center")

for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=5, max_col=6):
    row[0].number_format = "0"
    row[1].number_format = "0.00"
for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=8, max_col=8):
    row[0].number_format = "0"

widths = {1: 6, 2: 18, 3: 8, 4: 8, 5: 12, 6: 12, 7: 18, 8: 13, 9: 11}
for idx, width in widths.items():
    ws.column_dimensions[get_column_letter(idx)].width = width
ws.row_dimensions[1].height = 28
for r in range(2, ws.max_row + 1):
    ws.row_dimensions[r].height = 22
ws.freeze_panes = "A2"
ws.sheet_view.showGridLines = False

table = Table(displayName="PlantGrowthTable", ref=f"A1:I{ws.max_row}")
table.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True, showColumnStripes=False)
ws.add_table(table)

# 统计页
stat = wb.create_sheet("分类统计")
stat.append(["分类", "数量", "最短生长分钟", "最长生长分钟", "平均生长分钟", "最短时限（天）", "最长时限（天）"])
categories = []
for s in ("spring", "summer", "autumn", "winter", "special"):
    for t in ("flower", "tree"):
        categories.append((f"{SEASON_CN[s]}{TYPE_CN[t]}", s, t))
for label, s, t in categories:
    group = [x for x in items if x["season"] == s and x["type"] == t]
    stat.append(
        [
            label,
            len(group),
            min(x["growMin"] for x in group),
            max(x["growMin"] for x in group),
            round(sum(x["growMin"] for x in group) / len(group), 1),
            min(x["days"] for x in group),
            max(x["days"] for x in group),
        ]
    )
stat.append(["合计", len(items), min(x["growMin"] for x in items), max(x["growMin"] for x in items), round(sum(x["growMin"] for x in items) / len(items), 1), min(x["days"] for x in items), max(x["days"] for x in items)])

for cell in stat[1]:
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center")
    cell.border = border
for row in stat.iter_rows(min_row=2, max_row=stat.max_row, min_col=1, max_col=7):
    for cell in row:
        cell.font = body_font
        cell.border = border
        cell.alignment = Alignment(horizontal="center" if cell.column != 1 else "left", vertical="center")
for row in stat.iter_rows(min_row=2, max_row=stat.max_row, min_col=5, max_col=5):
    row[0].number_format = "0.0"
stat.column_dimensions["A"].width = 16
for col in ("B", "C", "D", "E", "F", "G"):
    stat.column_dimensions[col].width = 16
stat.row_dimensions[1].height = 28
for r in range(2, stat.max_row + 1):
    stat.row_dimensions[r].height = 22
stat.freeze_panes = "A2"
stat.sheet_view.showGridLines = False

wb.save(OUTPUT)

summary = {
    "output": str(OUTPUT),
    "rows": len(items),
    "columns": headers,
    "sheets": wb.sheetnames,
    "sizeBytes": OUTPUT.stat().st_size,
    "growMinRange": [min(x["growMin"] for x in items), max(x["growMin"] for x in items)],
    "daysRange": [min(x["days"] for x in items), max(x["days"] for x in items)],
}
(PROJECT / "qa" / "r83-plant-growth-xlsx.json").write_text(
    json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(json.dumps(summary, ensure_ascii=False, indent=2))
