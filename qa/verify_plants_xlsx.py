import json
from pathlib import Path
from openpyxl import load_workbook

path = Path(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\TomaPlan植物图鉴.xlsx')
wb = load_workbook(path, read_only=True, data_only=True)
ws = wb['植物图鉴']
rows = list(ws.iter_rows(values_only=True))
wb.close()
data = rows[3:]
print(json.dumps({
    'sheets': wb.sheetnames,
    'max_row': len(rows),
    'max_col': max(len(r) for r in rows),
    'header': list(rows[2]),
    'first': list(data[0]),
    'last': list(data[-1]),
    'data_rows': len(data),
    'blank_names': sum(1 for r in data if not r[1]),
    'duplicate_names': len([n for n in [r[1] for r in data] if [r[1] for r in data].count(n) > 1]),
}, ensure_ascii=False))
