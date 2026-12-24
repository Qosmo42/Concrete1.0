"""Build the fixed R01 lesson locally. This is a worked example, not a general parser."""
import argparse
from pathlib import Path
import tomllib

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

STYLES = {
    'body': ('222222', None), 'source': ('666666', None), 'title': ('17365D', None),
    'nav': ('1F4E79', None), 'action': ('222222', 'E9E5DE'), 'limit': ('C62828', 'F4CCCC'),
    'anchor': ('2E7D32', 'C6EFCE'), 'relation': ('9C6500', 'FFF2CC'), 'answer': ('7030A0', 'E4DFEC'),
}


def add(parent, tag, **attributes):
    element = OxmlElement('w:' + tag)
    for key, value in attributes.items():
        element.set(qn('w:' + key), value)
    parent.append(element)


def write(p, text, role='body', size=12):
    color, fill = STYLES[role]
    run = p.add_run(text)
    run.font.name = 'Calibri'
    run._r.rPr.rFonts.set(qn('w:eastAsia'), 'Microsoft YaHei')
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    run.bold = role not in ('body', 'source')
    if fill:
        add(run._r.rPr, 'shd', val='clear', fill=fill)


def marked(p, text, phrases):
    for phrase, role, number in phrases:
        before, text = text.split(phrase, 1)
        write(p, before)
        if number:
            write(p, f'〔{number}〕', 'nav')
        write(p, phrase, role)
    write(p, text)


def box(doc, fill='F8FAFC'):
    table = doc.add_table(rows=1, cols=1)
    cell = table.cell(0, 0)
    props = cell._tc.get_or_add_tcPr()
    edges = OxmlElement('w:tcBorders')
    for edge in ('top', 'left', 'bottom', 'right'):
        add(edges, edge, val='single', sz='5', color='C9D5E3')
    props.append(edges)
    add(props, 'shd', val='clear', fill=fill)
    cell.paragraphs[0].paragraph_format.space_before = Pt(6)
    return cell


def build(output):
    unit = tomllib.loads(Path(__file__).with_name('unit.toml').read_text(encoding='utf-8'))
    lesson = unit['handout']
    doc = Document()
    doc.core_properties.author = doc.core_properties.last_modified_by = ''
    doc.core_properties.comments = ''
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.top_margin = section.bottom_margin = Cm(1.55)
    section.left_margin = section.right_margin = Cm(1.7)
    fmt = doc.styles['Normal'].paragraph_format
    fmt.line_spacing, fmt.space_after = 1.25, Pt(6)

    def heading(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.keep_with_next = True
        write(p, text, 'title', 16)

    write(doc.add_paragraph(), 'READING     /     句子填空                                    原创教学示例', 'nav', 11)
    write(doc.add_paragraph(), unit['unit'], 'title', 22)
    p = box(doc, 'EEF4FA').paragraphs[0]
    write(p, '本节先记住    ', 'nav', 12.5)
    write(p, '先读字数要求和两道题，再按时间找物品。两次借用发生在同一地点。')
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(7)
    for role, word in [('limit', '硬限制'), ('anchor', '定位词'), ('relation', '关系与预测'), ('answer', '答案')]:
        write(p, word, role, 11)
        write(p, '      ')
    heading('01    先读题干，再按时间找物品')
    reasons = ['每空只填一词。borrow 后缺物品名，先看两题各在什么时间借。',
               '从第一句往下扫。地点相同，时间和用途合起来才能区分两次借用。',
               '把物品放回 borrow 后，保留原文复数形式，再读一遍用途。']
    for step, reason in zip(lesson['steps'], reasons, strict=True):
        p = doc.add_paragraph()
        write(p, step, 'action')
        write(p, '    ' + reason)
    heading('02    ' + lesson['title'])
    task = box(doc)
    marked(task.paragraphs[0], lesson['instruction'], [('ONE WORD ONLY', 'limit', None)])
    for n, (question, time) in enumerate(zip(lesson['questions'], ['In the morning', 'After lunch'], strict=True), 1):
        marked(task.add_paragraph(), question, [(time, 'anchor', n), ('borrow ______', 'relation', None)])
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    write(p, '原文    /    按题号回看证据', 'nav', 12.5)
    marks = []
    for n, (time, answer) in enumerate(zip(['Before noon', 'In the afternoon'], lesson['answers'], strict=True), 1):
        marks.extend([(time, 'anchor', n), ('take out', 'relation', None), (answer, 'answer', None)])
    marked(box(doc).paragraphs[0], lesson['passage'], marks)
    heading('03    两个名词都能填，就回看时间词')
    write(doc.add_paragraph(), '回看最近的时间词。第 1 题的 morning 对应 Before noon，观鸟要借望远镜。第 2 题的 After lunch 对应 In the afternoon，篮子用来装垃圾。两处 take out 都表示借用物品。')
    write(doc.add_paragraph(), unit['source'], 'source', 10.5)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open('xb') as stream:
        doc.save(stream)
    Document(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    build(parser.parse_args().output)
