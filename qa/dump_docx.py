import sys
from docx import Document
p = sys.argv[1]
doc = Document(p)
print('PARAGRAPHS', len(doc.paragraphs), 'TABLES', len(doc.tables))
for i, para in enumerate(doc.paragraphs, 1):
    if para.text.strip():
        print(f'P{i} [{para.style.name}] {para.text}')
print('\n=== TABLES ===')
for ti, tb in enumerate(doc.tables, 1):
    print(f'--T{ti} rows={len(tb.rows)} cols={len(tb.columns)}')
    for ri, row in enumerate(tb.rows, 1):
        print(f'  R{ri}: ' + ' | '.join(c.text.replace('\n', ' / ')[:80] for c in row.cells))
