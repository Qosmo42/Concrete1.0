import os, shutil, datetime, copy, sys
from docx import Document
from docx.oxml.ns import qn

path = sys.argv[1]
bak = path.replace('.docx', '.备份-修改前-' + datetime.datetime.now().strftime('%Y%m%d-%H%M%S') + '.docx')
shutil.copy2(path, bak)

doc = Document(path)
body = doc.element.body

def para_text(el):
    from docx.text.paragraph import Paragraph
    return Paragraph(el, doc).text

def replace_para_text(p_el, text):
    from docx.text.paragraph import Paragraph
    p = Paragraph(p_el, doc)
    if not p.runs:
        p.add_run(text)
        return
    p.runs[0].text = text
    for r in p.runs[1:]:
        r._element.getparent().remove(r._element)

def set_cell_text(cell, text):
    p = cell.paragraphs[0]
    if p.runs:
        p.runs[0].text = text
        for r in p.runs[1:]:
            r._element.getparent().remove(r._element)
    else:
        p.add_run(text)
    for extra in cell.paragraphs[1:]:
        extra._element.getparent().remove(extra._element)

# 1) top premise
for el in list(body.iterchildren()):
    if el.tag == qn('w:p'):
        t = para_text(el).strip()
        if t == '保留 1% 特殊随机池作为兜底，挑战作为定向获取；天使树只能通过 1% 特殊随机池获得。':
            replace_para_text(el, '保留 1% 特殊随机池作为兜底，挑战作为定向获取；灯花、月圆树、圣诞树、天使树均为特殊植物，不进入礼物池，但仍会出现在日常土地的 1% 特殊池。')
        elif t == '特殊树：天使树只能通过 1% 特殊随机池获得，不进入任何挑战奖励；获得这棵树的人具有十分的运气。':
            replace_para_text(el, '特殊植物：灯花、月圆树、圣诞树、天使树均不进入礼物池，但会出现在日常土地的 1% 特殊池。灯花、月圆树、圣诞树也可通过对应挑战获得；天使树可由「月专注，月幸运」180 次档获得，也可随机抽到。')

# 2) table cell counts
for ti, tb in enumerate(doc.tables):
    for row in tb.rows:
        for cell in row.cells:
            if '10 个挑战的统一入口' in cell.text:
                set_cell_text(cell, cell.text.replace('10 个挑战的统一入口', '13 个挑战的统一入口'))
            if '（特殊树可以拥有不止一株' in cell.text:
                set_cell_text(cell, cell.text.replace('（特殊树可以拥有不止一株', '（特殊植物可以拥有不止一株'))

# 3) insert new sections before 朝朝暮暮
target = None
for el in body.iterchildren():
    if el.tag == qn('w:p') and para_text(el).strip() == '朝朝暮暮 周而复始':
        target = el
        break
if target is None:
    raise SystemExit('target heading not found')

# templates: heading 地球日, body 挑战时间, table 15
h_tpl = None
b_tpl = None
for el in body.iterchildren():
    if el.tag == qn('w:p'):
        t = para_text(el).strip()
        if t == '地球日' and h_tpl is None:
            h_tpl = el
        if t == '挑战时间：4.18-4.24' and b_tpl is None:
            b_tpl = el
if h_tpl is None or b_tpl is None:
    raise SystemExit('template paragraphs not found')
tbl_tpl = doc.tables[15]._tbl

def add_heading_before(text, anchor):
    p_el = copy.deepcopy(h_tpl)
    anchor.addprevious(p_el)
    replace_para_text(p_el, text)

def add_body_before(text, anchor):
    p_el = copy.deepcopy(b_tpl)
    anchor.addprevious(p_el)
    replace_para_text(p_el, text)

def new_table_before(rows, anchor):
    tbl = copy.deepcopy(tbl_tpl)
    # trim or keep rows
    trs = tbl.findall(qn('w:tr'))
    while len(trs) > rows:
        tbl.remove(trs[-1])
        trs = tbl.findall(qn('w:tr'))
    anchor.addprevious(tbl)
    return tbl

# 中秋节
add_heading_before('中秋节', target)
add_body_before('挑战时间：9.21-9.27', target)
add_body_before('活动期间专注时常达到21小时即可获得 月圆树（特殊树木，生长 960 分钟）', target)

# 圣诞节
add_heading_before('圣诞节', target)
add_body_before('挑战时间：12.22-12.28', target)
add_body_before('活动期间专注时常达到21小时即可获得 圣诞树（特殊树木，生长 750 分钟）', target)

# 月专注，月幸运
add_heading_before('月专注，月幸运', target)
add_body_before('挑战时间：10月、11月', target)
tbl = new_table_before(2, target)
from docx.table import Table
t = Table(tbl, doc)
data = [
    ('月专注 I', '活动期间完成90次专注', '灯花（特殊花卉，生长 360 分钟）'),
    ('月幸运 II', '活动期间完成180次专注', '天使树（特殊树木，生长 720 分钟）'),
]
for row, vals in zip(t.rows, data):
    for cell, val in zip(row.cells, vals):
        set_cell_text(cell, val)
add_body_before('只统计完整完成或中途结束但已计入分钟的专注，completed:false 不计；手动专注计入。每档在活动期间各领一次。', target)

doc.save(path)
print('ok', bak)
