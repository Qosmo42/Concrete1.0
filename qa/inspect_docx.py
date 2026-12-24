from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
import sys
p = sys.argv[1]
d = Document(p)
print('styles:', [(s.style_id, s.name) for s in d.styles if s.type == 1][:20])
body = d.element.body
pi = 0
ti = 0
for el in body.iterchildren():
    if el.tag.endswith('}p'):
        pi += 1
        para = Paragraph(el, d)
        txt = para.text
        if txt.strip() in ('前提说明','保留 1% 特殊随机池作为兜底，挑战作为定向获取；天使树只能通过 1% 特殊随机池获得。','万圣节','挑战时间：10.28-11.3','活动期间专注时常达到21小时即可获得 幽灵木种子','地球日','挑战时间：4.18-4.24','活动期间专注时常达到31.5小时即可获得 地球树种子','朝朝暮暮 周而复始','规则：连续自然日，每天至少一段专注，断一天归零；保存最高连续天数，领取判断用最高值。每档礼物份需在达成后 30 天内领取，界面显示倒计时，逾期作废。','特殊树：天使树只能通过 1% 特殊随机池获得，不进入任何挑战奖励；获得这棵树的人具有十分的运气。'):
            print('P', pi, 'style', para.style.style_id, para.style.name, 'loc', txt[:20])
            for r in para.runs[:2]:
                print('  run', repr(r.text), r.font.name, r.font.size, r.font.bold, r.font.color.rgb if r.font.color and r.font.color.rgb else None)
    elif el.tag.endswith('}tbl'):
        ti += 1
        if ti in (15, 16):
            t = Table(el, d)
            print('TABLE', ti, 'style', t.style.style_id if t.style else None, 'rows', len(t.rows), 'cols', len(t.columns))
            row = t.rows[0]
            for ci, c in enumerate(row.cells):
                for pp in c.paragraphs:
                    print(' cell', ci, 'style', pp.style.style_id, pp.style.name, 'align', pp.alignment, [(r.text, r.font.name, r.font.size, r.font.bold) for r in pp.runs[:2]])
