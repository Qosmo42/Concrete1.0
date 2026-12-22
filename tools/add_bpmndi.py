#!/usr/bin/env python3
"""Add a BPMNDI diagram (layout) to a BPMN 2 file that has none, so the KIE editors can display it.

Usage: add_bpmndi.py <file.bpmn> [<file.bpmn> ...]

Layout: left to right by distance from the start event; nodes that share a column are stacked.  Files that already
contain a BPMNDiagram element are left alone.
"""
import sys
import xml.etree.ElementTree as ET

SIZES = {'startEvent': (36, 36), 'endEvent': (36, 36), 'exclusiveGateway': (50, 50), 'parallelGateway': (50, 50),
         'inclusiveGateway': (50, 50), 'intermediateCatchEvent': (36, 36), 'intermediateThrowEvent': (36, 36)}
TASK = (110, 60)


def local(t):
    return t.split('}')[-1]


def add(path):
    text = open(path, encoding='utf-8').read()
    if 'BPMNDiagram' in text:
        print('skip (already has BPMNDiagram): ' + path)
        return
    root = ET.fromstring(text)
    ns = root.tag[1:root.tag.index('}')]
    process = next(e for e in root if local(e.tag) == 'process')
    pid = process.get('id')
    nodes, flows = {}, []
    for el in process:
        k = local(el.tag)
        if k == 'sequenceFlow':
            flows.append((el.get('id'), el.get('sourceRef'), el.get('targetRef')))
        elif el.get('id') and k not in ('property', 'extensionElements', 'laneSet', 'dataObject'):
            nodes[el.get('id')] = k
    out = {}
    for fid, s, t in flows:
        out.setdefault(s, []).append(t)
    level = {}
    start = [n for n, k in nodes.items() if k == 'startEvent'] or list(nodes)[:1]
    frontier = [(n, 0) for n in start]
    while frontier:
        n, d = frontier.pop(0)
        if n in level and level[n] >= d:
            continue
        level[n] = d
        for m in out.get(n, []):
            frontier.append((m, d + 1))
    cols = {}
    for n in nodes:
        cols.setdefault(level.get(n, 0), []).append(n)
    pos = {}
    for c, ids in cols.items():
        for r, n in enumerate(ids):
            w, h = SIZES.get(nodes[n], TASK)
            cx, cy = 80 + c * 190, 120 + r * 110
            pos[n] = (cx - w / 2, cy - h / 2, w, h)
    parts = []
    for n, (x, y, w, h) in pos.items():
        marker = ' isMarkerVisible="true"' if 'Gateway' in nodes[n] else ''
        parts.append('      <bpmndi:BPMNShape id="shape_%s" bpmnElement="%s"%s><dc:Bounds x="%d" y="%d" width="%d" height="%d"/></bpmndi:BPMNShape>' % (n, n, marker, x, y, w, h))
    for fid, s, t in flows:
        if s not in pos or t not in pos:
            continue
        sx, sy, sw, sh = pos[s]
        tx, ty, tw, th = pos[t]
        pts = [(sx + sw, sy + sh / 2)]
        if abs((sy + sh / 2) - (ty + th / 2)) > 1:
            pts.append(((sx + sw + tx) / 2, sy + sh / 2))
            pts.append(((sx + sw + tx) / 2, ty + th / 2))
        pts.append((tx, ty + th / 2))
        wps = ''.join('<di:waypoint x="%d" y="%d"/>' % p for p in pts)
        parts.append('      <bpmndi:BPMNEdge id="edge_%s" bpmnElement="%s">%s</bpmndi:BPMNEdge>' % (fid, fid, wps))
    diagram = ('  <bpmndi:BPMNDiagram id="diagram_%s">\n    <bpmndi:BPMNPlane id="plane_%s" bpmnElement="%s">\n%s\n    </bpmndi:BPMNPlane>\n  </bpmndi:BPMNDiagram>\n'
               % (pid, pid, pid, '\n'.join(parts)))
    head = text
    prefix = ''
    import re
    m = re.search(r'<(\w+:)?definitions\b', head)
    prefix = m.group(1) or ''
    decl = ''
    for p, uri in (('bpmndi', 'http://www.omg.org/spec/BPMN/20100524/DI'), ('dc', 'http://www.omg.org/spec/DD/20100524/DC'), ('di', 'http://www.omg.org/spec/DD/20100524/DI')):
        if 'xmlns:%s=' % p not in head:
            decl += 'xmlns:%s="%s" ' % (p, uri)
    head = head.replace(m.group(0), m.group(0) + ' ' + decl, 1)
    tail = head.rindex('</' + prefix + 'definitions>')
    open(path, 'w', encoding='utf-8').write(head[:tail] + diagram + head[tail:])
    print('added BPMNDI: ' + path)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for p in sys.argv[1:]:
        add(p)
