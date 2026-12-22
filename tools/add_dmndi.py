#!/usr/bin/env python3
"""Add a DMNDI diagram (layout) to a DMN 1.3/1.4/1.5 file that has none, so the KIE editors can display it.

Usage: add_dmndi.py <file.dmn> [<file.dmn> ...]

Layout: input data on the top row, decisions in rows below (a decision sits one row under the deepest thing it
requires), business knowledge models on the right.  Connections are drawn from the required node to the requiring one.
The file is rewritten in place; files that already contain a DMNDI element are left alone.
"""
import re
import sys
import xml.etree.ElementTree as ET

W, H, GX, GY = 160, 80, 60, 90


def local(tag):
    return tag.split('}')[-1]


def add(path):
    text = open(path, encoding='utf-8').read()
    if 'DMNDI' in text:
        print('skip (already has DMNDI): ' + path)
        return
    root = ET.fromstring(text)
    ns = root.tag[1:root.tag.index('}')]
    nodes = {}  # id -> (kind, element)
    for el in root:
        k = local(el.tag)
        if k in ('inputData', 'decision', 'businessKnowledgeModel', 'decisionService', 'knowledgeSource') and el.get('id'):
            nodes[el.get('id')] = (k, el)

    def requires(el):
        out = []
        for child in el:
            if local(child.tag) in ('informationRequirement', 'knowledgeRequirement', 'authorityRequirement'):
                for ref in child:
                    href = ref.get('href')
                    if href and href.startswith('#'):
                        out.append((href[1:], child.get('id')))
        return out

    depth = {}

    def d(nid, seen=()):
        if nid in depth:
            return depth[nid]
        kind, el = nodes[nid]
        if kind == 'inputData' or nid in seen:
            depth[nid] = 0
        else:
            reqs = [r for r, _ in requires(el) if r in nodes]
            depth[nid] = 1 + max([d(r, seen + (nid,)) for r in reqs] or [-1])
        return depth[nid]

    for nid in nodes:
        d(nid)
    rows = {}
    for nid in nodes:
        k = nodes[nid][0]
        row = 0 if k == 'inputData' else depth[nid]
        rows.setdefault(row, []).append(nid)
    pos = {}
    widest = max(len(v) for v in rows.values())
    for row, ids in sorted(rows.items()):
        offset = (widest - len(ids)) * (W + GX) / 2
        for i, nid in enumerate(ids):
            pos[nid] = (40 + offset + i * (W + GX), 40 + row * (H + GY))

    shapes, edges = [], []
    for nid, (x, y) in pos.items():
        name = nodes[nid][1].get('name', '')
        shapes.append(
            '      <dmndi:DMNShape id="dmnshape-%s" dmnElementRef="%s" isCollapsed="false">\n'
            '        <dmndi:DMNStyle><dmndi:FillColor red="255" green="255" blue="255"/><dmndi:StrokeColor red="0" green="0" blue="0"/><dmndi:FontColor red="0" green="0" blue="0"/></dmndi:DMNStyle>\n'
            '        <dc:Bounds x="%d" y="%d" width="%d" height="%d"/>\n'
            '        <dmndi:DMNLabel/>\n      </dmndi:DMNShape>' % (nid, nid, x, y, W, H))
    for nid in nodes:
        for r, req_id in requires(nodes[nid][1]):
            if r not in pos or not req_id:
                continue
            sx, sy = pos[r][0] + W / 2, pos[r][1] + H
            tx, ty = pos[nid][0] + W / 2, pos[nid][1]
            if pos[r][1] >= pos[nid][1]:
                sy, ty = pos[r][1] + H / 2, pos[nid][1] + H / 2
            edges.append(
                '      <dmndi:DMNEdge id="dmnedge-%s-%s" dmnElementRef="%s">\n'
                '        <di:waypoint x="%d" y="%d"/>\n        <di:waypoint x="%d" y="%d"/>\n      </dmndi:DMNEdge>'
                % (r, nid, req_id, sx, sy, tx, ty))
    diagram = ('  <dmndi:DMNDI>\n    <dmndi:DMNDiagram id="dmndiagram-1" name="Default DRD">\n' + '\n'.join(shapes + edges)
               + '\n    </dmndi:DMNDiagram>\n  </dmndi:DMNDI>\n')
    head = text
    for prefix, uri in (('dmndi', 'https://www.omg.org/spec/DMN/20230324/DMNDI/'), ('dc', 'http://www.omg.org/spec/DMN/20180521/DC/'), ('di', 'http://www.omg.org/spec/DMN/20180521/DI/')):
        if 'xmlns:%s=' % prefix not in text:
            head = re.sub(r'<(\w+:)?definitions\b', lambda m: m.group(0) + ' xmlns:%s="%s"' % (prefix, uri), head, count=1)
    tail = head.rindex('</')
    out = head[:tail] + diagram + head[tail:]
    open(path, 'w', encoding='utf-8').write(out)
    print('added DMNDI: ' + path)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for p in sys.argv[1:]:
        add(p)
