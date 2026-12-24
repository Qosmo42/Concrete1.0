import json
import os
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from PIL import Image

ROOT = Path(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2')
rows = json.loads((ROOT / 'qa' / 'plants-export.json').read_text(encoding='utf-8'))

SEASON = {
    'spring': ('春', 'E7F3E3', '2F6C45'),
    'summer': ('夏', 'FFF1D6', '8A5A17'),
    'autumn': ('秋', 'FCE7D5', '92501D'),
    'winter': ('冬', 'E7F0F8', '2C5C83'),
    'special': ('特殊', 'EEE8FA', '59428E'),
}
TYPE = {'flower': '花卉', 'tree': '树木'}

source_root = ROOT / 'app'
enriched = []
for row in rows:
    art_path = source_root / row['art']
    size = art_path.stat().st_size
    with Image.open(art_path) as im:
        width, height = im.size
    enriched.append({
        **row,
        'art_size': size,
        'art_dim': f'{width}×{height}',
    })

wb = Workbook()
ws = wb.active
ws.title = '植物图鉴'
ws.sheet_view.showGridLines = False
ws.sheet_view.zoomScale = 90

COLUMNS = [
    ('序号', 7),
    ('植物名称', 15),
    ('季节', 9),
    ('类型', 9),
    ('生长时间（分钟）', 17),
    ('生长时间（小时）', 17),
    ('图鉴时限（天）', 16),
    ('植物描述', 58),
    ('植物 ID', 23),
    ('贴图文件', 47),
    ('贴图大小（KB）', 15),
    ('贴图尺寸', 12),
]
LAST_COL = len(COLUMNS)
LAST_LETTER = get_column_letter(LAST_COL)
for idx, (_, width) in enumerate(COLUMNS, start=1):
    ws.column_dimensions[get_column_letter(idx)].width = width

DARK = '245C3C'
HEADER_FILL = PatternFill('solid', fgColor=DARK)
HEADER_FONT = Font(name='微软雅黑', size=10.5, bold=True, color='FFFFFF')
TITLE_FONT = Font(name='微软雅黑', size=16, bold=True, color='FFFFFF')
SUB_FONT = Font(name='微软雅黑', size=9.5, color='617568')
BODY_FONT = Font(name='微软雅黑', size=10.5, color='23352A')
ID_FONT = Font(name='Consolas', size=10, color='466452')
THIN = Side(style='thin', color='D6E6D9')
MEDIUM = Side(style='medium', color=DARK)

ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=LAST_COL)
title = ws.cell(1, 1, f'TomaPlan 植物图鉴 · 全量 {len(enriched)} 种')
title.font = TITLE_FONT
title.fill = HEADER_FILL
title.alignment = Alignment(horizontal='left', vertical='center')
title.border = Border(left=MEDIUM, right=MEDIUM, top=MEDIUM)
ws.row_dimensions[1].height = 36

ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=LAST_COL)
sub = ws.cell(2, 1, '数据源：app/data/plants.js ｜ 按图鉴顺序排列 ｜ 生长时间与图鉴时限为应用内静态配置 ｜ 贴图均为 256×256 透明 WebP')
sub.font = SUB_FONT
sub.fill = PatternFill('solid', fgColor='EDF5EE')
sub.alignment = Alignment(horizontal='left', vertical='center')
sub.border = Border(left=MEDIUM, right=MEDIUM)
ws.row_dimensions[2].height = 23

for col, (name, _) in enumerate(COLUMNS, start=1):
    cell = ws.cell(3, col, name)
    cell.font = HEADER_FONT
    cell.fill = HEADER_FILL
    cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    cell.border = Border(left=THIN, right=THIN, top=MEDIUM, bottom=MEDIUM)
ws.row_dimensions[3].height = 34

BAND_A = PatternFill('solid', fgColor='F4FAF4')
BAND_B = PatternFill('solid', fgColor='EAF4EC')
for r_idx, row in enumerate(enriched, start=4):
    season_cn, season_bg, season_fg = SEASON[row['season']]
    values = [
        row['index'],
        row['name'],
        season_cn,
        TYPE[row['type']],
        row['growMin'],
        round(row['growMin'] / 60, 2),
        row['days'],
        row['desc'],
        row['id'],
        row['art'].replace('/', '\\'),
        round(row['art_size'] / 1024, 1),
        row['art_dim'],
    ]
    fill = BAND_A if (r_idx % 2 == 0) else BAND_B
    for c_idx, value in enumerate(values, start=1):
        cell = ws.cell(r_idx, c_idx, value)
        cell.font = ID_FONT if c_idx == 9 else BODY_FONT
        cell.fill = fill
        cell.border = Border(left=THIN, right=THIN, bottom=THIN)
        cell.alignment = Alignment(
            horizontal='left' if c_idx in (2, 8, 9, 10) else 'center',
            vertical='center',
            wrap_text=(c_idx == 8),
        )
    ws.cell(r_idx, 1).number_format = '0'
    ws.cell(r_idx, 5).number_format = '0'
    ws.cell(r_idx, 6).number_format = '0.##'
    ws.cell(r_idx, 7).number_format = '0" 天"'
    ws.cell(r_idx, 11).number_format = '0.0'
    name_cell = ws.cell(r_idx, 2)
    name_cell.font = Font(name='微软雅黑', size=10.5, bold=True, color='23352A')
    s_cell = ws.cell(r_idx, 3)
    s_cell.fill = PatternFill('solid', fgColor=season_bg)
    s_cell.font = Font(name='微软雅黑', size=10, bold=True, color=season_fg)
    ws.row_dimensions[r_idx].height = 29

last_row = 3 + len(enriched)
ws.auto_filter.ref = f'A3:{LAST_LETTER}{last_row}'
ws.freeze_panes = 'A4'
ws.print_title_rows = '1:3'
ws.page_setup.orientation = 'landscape'
ws.page_setup.fitToWidth = 1
ws.page_setup.fitToHeight = 0
ws.sheet_properties.pageSetUpPr.fitToPage = True

wb.properties.title = 'TomaPlan 植物图鉴全量数据'
wb.properties.subject = 'TomaPlan 图鉴 133 种植物信息'
wb.properties.creator = 'TomaPlan'

out = ROOT / 'TomaPlan植物图鉴.xlsx'
wb.save(out)
print(json.dumps({
    'output': str(out),
    'rows': len(enriched),
    'bytes': out.stat().st_size,
    'seasons': {k: sum(1 for r in enriched if r['season'] == k) for k in SEASON},
}, ensure_ascii=False))
