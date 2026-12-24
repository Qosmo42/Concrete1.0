import sys, copy
from docx import Document
from docx.oxml.ns import qn

src, dst = sys.argv[1], sys.argv[2]
doc = Document(src)
body = doc.element.body

def para_text(el):
    from docx.text.paragraph import Paragraph
    return Paragraph(el, doc).text

def replace_para(p, text):
    if not p.runs:
        p.add_run(text)
    else:
        p.runs[0].text = text
        for r in p.runs[1:]:
            r._element.getparent().remove(r._element)

def set_cell(cell, text):
    p = cell.paragraphs[0]
    if p.runs:
        p.runs[0].text = text
        for r in p.runs[1:]:
            r._element.getparent().remove(r._element)
    else:
        p.add_run(text)
    for extra in cell.paragraphs[1:]:
        extra._element.getparent().remove(extra._element)

changed = []

# paragraph-level exact replacements
for p in doc.paragraphs:
    t = p.text.strip()
    if t == '保留 1% 特殊随机池作为兜底，挑战作为定向获取；天使树只能通过 1% 特殊随机池获得。':
        replace_para(p, '保留 1% 特殊随机池作为兜底，挑战作为定向获取；灯花、月圆树、圣诞树、天使树均为特殊植物，不进入礼物池，但仍会出现在日常土地的 1% 特殊池。')
        changed.append('P2 premise')
    elif t == '特殊树：天使树只能通过 1% 特殊随机池获得，不进入任何挑战奖励；获得这棵树的人具有十分的运气。':
        replace_para(p, '特殊植物：灯花、月圆树、圣诞树、天使树均不进入礼物池，但会出现在日常土地的 1% 特殊池。灯花、月圆树、圣诞树也可通过对应挑战获得；天使树可由「月专注，月幸运」180 次档获得，也可随机抽到。')
        changed.append('P60 special')
    elif t == '活动期间专注时常达到21小时即可获得 月圆树种子':
        replace_para(p, '活动期间专注时常达到 21 小时即可获得 月圆树种子（特殊树木，生长 960 分钟）')
        changed.append('mid-autumn reward')
    elif t == '活动期间专注时常达到21小时即可获得 圣诞树种子':
        replace_para(p, '活动期间专注时常达到 21 小时即可获得 圣诞树种子（特殊树木，生长 750 分钟）')
        changed.append('christmas reward')
    elif t == '挑战时间10月、11月':
        replace_para(p, '挑战时间：10 月、11 月')
        changed.append('monthly window')

# table-level exact cell replacements
for tb in doc.tables:
    for row in tb.rows:
        for cell in row.cells:
            ct = cell.text.strip()
            if '10 个挑战的统一入口' in ct:
                set_cell(cell, ct.replace('10 个挑战的统一入口', '13 个挑战的统一入口'))
                changed.append('T2 count')
            if '特殊树可以拥有不止一株' in ct:
                set_cell(cell, ct.replace('特殊树可以拥有不止一株', '特殊植物可以拥有不止一株'))
                changed.append('T3 wording')
            if ct == '花灯种子':
                set_cell(cell, '灯花种子（特殊花卉，生长 360 分钟）')
                changed.append('monthly 90 reward')
            elif ct == '天使树':
                set_cell(cell, '天使树（特殊树木，生长 720 分钟）')
                changed.append('monthly 180 reward')

# add counting note after the monthly table if absent
monthly_tb = None
for tb in doc.tables:
    if len(tb.rows) == 2 and all('月专注' in tb.rows[i].cells[0].text for i in range(2)):
        monthly_tb = tb
        break
if monthly_tb is None:
    raise SystemExit('monthly table not found')

note_exists = any('只统计完整完成' in p.text for p in doc.paragraphs)
if not note_exists:
    anchor = monthly_tb._tbl
    tpl = None
    for p in doc.paragraphs:
        if p.text.strip().startswith('规则：连续自然日'):
            tpl = p
            break
    if tpl is None:
        raise SystemExit('note template not found')
    p_el = copy.deepcopy(tpl._p)
    anchor.addnext(p_el)
    from docx.text.paragraph import Paragraph
    np = Paragraph(p_el, doc)
    replace_para(np, '只统计完整完成或中途结束但已计入分钟的专注（completed:false 不计），手动专注计入；每档在活动期间各领一次。')
    changed.append('monthly note')

doc.save(dst)
print('changed:', ', '.join(changed))
print('saved:', dst)
