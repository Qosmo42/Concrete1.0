# -*- coding: utf-8 -*-
import openpyxl, sys
p = r"C:\Users\divin\OneDrive\Desktop\植物时间.xlsx"
wb = openpyxl.load_workbook(p, read_only=True, data_only=False)
for ws in wb.worksheets:
    print("=" * 20, ws.title, ws.max_row, ws.max_column)
    for r in ws.iter_rows(values_only=True):
        cells = [("" if c is None else str(c)) for c in r]
        if any(c.strip() for c in cells):
            print(" | ".join(cells))
wb.close()
