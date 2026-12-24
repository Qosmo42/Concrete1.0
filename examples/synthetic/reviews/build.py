"""Typeset two fixed, original review examples offline with stable ZIP timestamps."""
import argparse
from io import BytesIO
from pathlib import Path
import re
import tomllib
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

BASE = Path(__file__).parent
STYLES = {
    'body': ('222222', None), 'source': ('666666', None), 'title': ('17365D', None),
    'nav': ('1F4E79', None), 'limit': ('C62828', 'F4CCCC'), 'anchor': ('2E7D32', 'C6EFCE'),
    'relation': ('9C6500', 'FFF2CC'), 'answer': ('7030A0', 'E4DFEC'), 'wrong': ('C62828', None),
    'error': ('C62828', 'FDE9E7'), 'weak': ('222222', 'FFF2CC'), 'ok': ('222222', 'E2F0D9'),
}


def add(parent, tag, **attrs):
    node = OxmlElement('w:' + tag)
    for key, value in attrs.items():
        node.set(qn('w:' + key), value)
    parent.append(node)
    return node


def text(p, value, role='body', size=12):
    color, fill = STYLES[role]
    run = p.add_run(value)
    run.font.name = 'Calibri'
    run._r.rPr.rFonts.set(qn('w:eastAsia'), 'Microsoft YaHei')
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    run.bold = role in {'title', 'nav', 'limit', 'anchor', 'relation', 'answer'}
    if fill:
        add(run._r.rPr, 'shd', val='clear', fill=fill)


def rich(p, value, size=12):
    offset = 0
    for match in re.finditer(r'<(\w+)>(.*?)</\1>', value):
        text(p, value[offset:match.start()], size=size)
        text(p, match[2], match[1], size)
        offset = match.end()
    text(p, value[offset:], size=size)


def heading(doc, title, new=False):
    p = doc.add_paragraph()
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.line_spacing = Pt(31 if new else 23)
    p.paragraph_format.page_break_before = new and len(doc.paragraphs) > 1
    p.paragraph_format.space_before = Pt(0 if new else 8)
    text(p, title, 'title', 22 if new else 16)


def grid(doc, rows, widths, header=True, fill='FFFFFF', size=11.5):
    table = doc.add_table(rows=0, cols=len(widths))
    table.autofit = False
    for col, width in zip(table.columns, widths, strict=True):
        col.width = Cm(width)
    borders = add(table._tbl.tblPr, 'tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        add(borders, edge, val='single', sz='5', color='CAD3DD')
    for index, values in enumerate(rows):
        row = table.add_row()
        props = row._tr.get_or_add_trPr()
        add(props, 'cantSplit')
        head = header and index == 0
        if head:
            add(props, 'tblHeader')
        for cell, value in zip(row.cells, values, strict=True):
            add(cell._tc.get_or_add_tcPr(), 'shd', val='clear', fill='E8EEF5' if head else fill)
            for i, line in enumerate(value.split('\n')):
                p = cell.add_paragraph() if i else cell.paragraphs[0]
                fmt = p.paragraph_format
                fmt.space_before, fmt.space_after = Pt(3 if not i else 0), Pt(3)
                fmt.line_spacing = Pt(16 if header else 17)
                if head:
                    text(p, line, 'nav', 11.5)
                else:
                    rich(p, line, size)


def box(doc, lines, fill='F8FAFC'):
    grid(doc, [['\n'.join(lines)]], [17.6], False, fill, 12)


def writing(doc, data):
    for n, t in enumerate(data['task'], 1):
        heading(doc, f'Task {n}   /   {t["title"]}', True)
        rich(doc.add_paragraph(), '原创模拟练习    <limit>字数要求</limit>    <error>确认错误</error>    <weak>表述待核</weak>    <ok>核对后可用</ok>', 11)
        minimum = 150 if n == 1 else 250
        limit = f'at least {minimum} words'
        box(doc, [t['prompt'].replace(limit, f'<limit>{limit}</limit>')])
        if 'data' in t:
            grid(doc, t['data'], [6, 5.8, 5.8])
        if t.get('author') != 'learner':
            text(doc.add_paragraph(), '请先确认哪份是本人原稿、哪份由工具改写。暂不归属、估分或重写。', 'source')
            continue
        count = len(' '.join(t['original']).split())
        heading(doc, f'A  /  学习者原稿     {t["minutes"]} 分钟 · {count} 词')
        paragraphs = []
        for line in t['original']:
            for role in ('weak', 'error'):
                line = re.sub(r'\b' + re.escape(t[role]) + r'\b', f'<{role}>{t[role]}</{role}>', line)
            paragraphs.append(line)
        box(doc, paragraphs, 'FFFFFF')
        rich(doc.add_paragraph(), '<nav>本人自改（仅此一句）  </nav>' + t['self_edit'] if 'self_edit' in t else '未提供本人自改稿。')
        heading(doc, 'B  /  平台建议与独立核对')
        text(doc.add_paragraph(), f'模拟平台分数   {t["score"]}     只记录工具反馈，不作独立估分。', 'source', 11)
        rows = [['原稿片段', '平台改法与解释', '独立核对与建议表达']]
        for old, new, why, fixed, check in t['audit']:
            role = 'ok' if check.startswith('采纳') else 'error'
            rows.append([old, f'<{role}>{new}</{role}>\n{why}', f'<ok>{fixed}</ok>\n{check}'])
        grid(doc, rows, [4, 5.1, 8.5])
        heading(doc, f'Task {n}   /   怎样补足原稿', True)
        box(doc, [f'原稿还差 {minimum-count} 词。' + t['review'][0], t['review'][1]], 'EEF4FA')
        heading(doc, '写前先定段落')
        text(doc.add_paragraph(), t['plan'])
        length = len(' '.join(t['final']).split())
        heading(doc, f'C  /  建议终稿（AI 修订）     {length} 词')
        box(doc, t['final'], 'FFFFFF')
        heading(doc, '下次交卷前，做这两步')
        grid(doc, [[f'<nav>0{i}</nav>', a] for i, a in enumerate(t['actions'], 1)], [1.4, 16.2], False)
        text(doc.add_paragraph(), '题目、作答和平台反馈均为虚构。若只见 Revision 标签，先确认作者，再判断哪些地方是本人改对的。', 'source', 10.5)


def compare(group):
    return sorted(group['response'].split()) == sorted(group['key'].split())


def reading_case(doc, groups, passage):
    for g in groups:
        question = f'<nav>〔{g["number"]}〕</nav> ' + ('' if compare(g) else '<wrong>错答</wrong>  ') + g['question']
        box(doc, [question, *g.get('options', [])])
    heading(doc, '原文   /   跟着题号找证据' if passage else '缺原文   /   只能核对作答与答案')
    if passage:
        box(doc, passage, 'FFFFFF')
    else:
        text(doc.add_paragraph(), '没有原文，无法确认定位、排除理由或错因。请补充文章后再核对。', 'source')
    numbers = [g['number'] for g in groups]
    label = '作答核对'
    if '3–4' in numbers:
        label += '   /   多选按组计时'
    elif numbers == ['1', '2']:
        label += '   /   仅前两题'
    heading(doc, label)
    rows = [['题号', '本人作答', '标准答案', '秒', '本人回忆']]
    for g in groups:
        response = g['response']
        if not compare(g):
            response = f'<wrong>{response}</wrong>'
        rows.append([g['number'], response, g['key'], str(g['seconds']), g['note']])
    grid(doc, rows, [1.6, 2.5, 2.6, 1.3, 9.6])
    if passage:
        heading(doc, '逐题回看   /   先找时间，再看动作')
        for g in groups:
            rich(doc.add_paragraph(), f'<nav>〔{g["number"]}〕</nav> ' + g['reason'])


def reading(doc, data):
    groups = data['group']
    heading(doc, '阅读复盘   /   车站修理台', True)
    rich(doc.add_paragraph(), '原创模拟    <anchor>定位</anchor>    <relation>关系</relation>    <answer>答案</answer>    <limit>硬限制</limit>    <wrong>错答</wrong>', 11)
    passage = data.get('passage') or []
    if [g['number'] for g in groups] != ['1', '2', '3–4'] or len(passage) != 3:
        text(doc.add_paragraph(), '材料不全，只核对所给题组，不推算总分或全卷用时。', 'source')
        # Each original paragraph maps to one question group, in source order.
        index = {'1': 0, '2': 1, '3–4': 2}
        selected = [passage[index[g['number']]] for g in groups if index[g['number']] < len(passage)]
        reading_case(doc, groups, selected if len(selected) == len(groups) else None)
        return
    total = sum(g['seconds'] for g in groups)
    text(doc.add_paragraph(), f'模拟秒表连续计时 {total} 秒。第 2 题靠猜答对，用了 {groups[1]["seconds"]} 秒，比另外两组加起来还长。')
    reading_case(doc, groups, data['passage'])
    heading(doc, '材料不全时，能判断到哪一步', True)
    box(doc, ['以下只收到第 1、2 题。第 3–4 题整组缺失，不推算总分或全卷用时。'], 'EEF4FA')
    heading(doc, '情形一   /   没有文章，只有前两题')
    reading_case(doc, groups[:2], None)
    heading(doc, '情形二   /   补回前两段，仍缺多选组')
    box(doc, data['passage'][:2])
    for g in groups[:2]:
        rich(doc.add_paragraph(), f'<nav>〔{g["number"]}〕</nav> ' + g['reason'])
    heading(doc, '下一次怎么查')
    box(doc, ['第 2 题比第 1 题多用 58 秒。自己也说是猜的。下次先圈出表示提议的词，再找最终决定。', '多选题要补齐题干、全部选项、本人选择、标准答案和对应原文，才能逐项排除。'])
    text(doc.add_paragraph(), '两种情形均为同一原创练习的节选。只使用各情形已提供的材料。', 'source', 10.5)


def build(kind, output):
    data = tomllib.loads((BASE / f'{kind}.toml').read_text(encoding='utf-8'))
    doc = Document()
    doc.core_properties.author = doc.core_properties.last_modified_by = doc.core_properties.comments = ''
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.top_margin = section.bottom_margin = Cm(1.55)
    section.left_margin = section.right_margin = Cm(1.7)
    fmt = doc.styles['Normal'].paragraph_format
    fmt.line_spacing, fmt.space_after = Pt(18), Pt(5)
    {'writing': writing, 'reading': reading}[kind](doc, data)
    stream = BytesIO()
    doc.save(stream)
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(stream) as src, output.open('xb') as out, ZipFile(out, 'w') as dst:
        for name in sorted(src.namelist()):
            info = ZipInfo(name)
            info.create_system = 3
            dst.writestr(info, src.read(name), compress_type=ZIP_DEFLATED)
    Document(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kind', choices=['writing', 'reading'])
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    build(args.kind, args.output)
