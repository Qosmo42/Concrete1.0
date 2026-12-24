import json, os, shutil, datetime
from copy import copy
import openpyxl
from openpyxl.utils import get_column_letter
from PIL import Image

root = os.getcwd()
xlsx = os.path.join(root, 'TomaPlan植物图鉴.xlsx')
plants = json.load(open(os.path.join(root, 'qa', 'plants-dump.json'), encoding='utf-8'))

SEASON = {'spring': '春', 'summer': '夏', 'autumn': '秋', 'winter': '冬', 'special': '特殊'}
TYPE = {'flower': '花卉', 'tree': '树木'}

backup = xlsx.replace('.xlsx', '.备份-' + datetime.datetime.now().strftime('%Y%m%d-%H%M%S') + '.xlsx')
shutil.copy2(xlsx, backup)

wb = openpyxl.load_workbook(xlsx)
ws = wb['植物图鉴']

# capture a data-row template before deleting
tpl = ws[4]
tpl_styles = [copy(c._style) for c in tpl]
tpl_height = ws.row_dimensions[4].height

# count rows before clearing
max_row = ws.max_row
if max_row >= 4:
    ws.delete_rows(4, max_row - 3)

ws['A1'] = f'TomaPlan 植物图鉴 · 全量 {len(plants)} 种'
ws['A2'] = ('数据源：app/data/plants.js ｜ 按图鉴顺序排列 ｜ 生长时间与图鉴时限为应用内静态配置 ｜ '
            '贴图尺寸为实际文件尺寸')
ws.freeze_panes = 'A4'

for idx, p in enumerate(plants, 1):
    r = idx + 3
    art = p['art'].replace('/', '\\')
    path = os.path.join(root, 'app', p['art'])
    size_kb = round(os.path.getsize(path) / 1024, 1)
    with Image.open(path) as im:
        dims = f'{im.width}×{im.height}'
    values = [
        idx,
        p['name'],
        SEASON.get(p['season'], p['season']),
        TYPE.get(p['type'], p['type']),
        p['growMin'],
        round(p['growMin'] / 60, 2),
        p['days'],
        p.get('desc', ''),
        p['id'],
        art,
        size_kb,
        dims,
    ]
    for c, v in enumerate(values, 1):
        cell = ws.cell(r, c, v)
        cell._style = copy(tpl_styles[c - 1])
    ws.row_dimensions[r].height = tpl_height

wb.save(xlsx)
print(json.dumps({'ok': True, 'count': len(plants), 'backup': backup, 'lastRow': len(plants) + 3}, ensure_ascii=False))
