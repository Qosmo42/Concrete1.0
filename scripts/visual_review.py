# SPDX-License-Identifier: GPL-3.0-or-later
# See COPYING in this directory. Distributed without warranty.

"""Occlusion evidence for render_views.py --review, on its disposable snapshots only."""
from collections import Counter
from html import escape
import json

from mathutils import Vector
from mathutils.bvhtree import BVHTree


def index(objects, center, scale):
    """Use the same transformed, evaluated triangles for full and isolated rays."""
    vertices, triangles, owners = [], [], []
    for name, obj in objects.items():
        mesh = obj.data
        mesh.calc_loop_triangles()
        first = len(vertices)
        world = obj.matrix_world
        vertices.extend((world @ v.co - center) / scale for v in mesh.vertices)
        triangles.extend(tuple(first + i for i in f.vertices) for f in mesh.loop_triangles)
        owners.extend([name] * len(mesh.loop_triangles))
    if not owners:
        raise ValueError('No triangles for review.')
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)

    def first_hit(origin, direction):
        face = tree.ray_cast(origin, direction, 35.0)[2]
        return None if face is None else owners[face]

    return first_hit


def sample(axes, size, full, isolated, watch, guide):
    x, y = map(Vector, axes)
    z = x.cross(y).normalized()
    step = x / size
    start = z * 5 - (x + y) * (0.5 - 0.5 / size)
    hits, blocked, footprint = Counter(), Counter(), []
    direction = -z
    for row in range(size):
        corner = start + y * (row / size)
        for col in range(size):
            origin = corner + step * col
            name = full(origin, direction)
            if name is not None:
                hits[name] += 1
            if isolated and isolated(origin, direction) is not None:
                footprint.append(origin)
                if name is not None and name not in watch:
                    blocked[name] += 1
    if guide is not None:
        hits.pop(guide, None)
    return hits, blocked, footprint, direction


def choices(hits, blocked, names, args):
    if args.lift:
        return [args.lift]
    ranked = blocked if args.watch else hits
    limit = min(args.candidates or 1, len(names) - 1)
    selected = [n for n, count in ranked.most_common() if n in names and count][:limit]
    groups = [[name] for name in selected]
    if len(selected) > 1:
        groups.append(selected)
    return groups


def review(scene, copies, guide, colors, args, meta, camera_at, render, shading):
    frame = meta['framing']
    center, scale = Vector(frame['center']), frame['scale']
    # Fixed-cost diagnostic sampling, independent of output resolution above 256.
    size = min(256, frame['size'])
    objects = dict(copies)
    if guide is not None:
        objects[args.guide] = guide
    watch = set(args.watch or [])
    full = index(objects, center, scale)
    isolated = index({n: copies[n] for n in args.watch}, center, scale) if watch else None
    records = []
    for i, view in enumerate(meta['views'], 1):
        axes = camera_at(view['yaw'], view['pitch'])
        hits, blocked, footprint, direction = sample(axes, size, full, isolated, watch, args.guide)
        record = dict(view=view['id'], clay=view['image'], parts=f'{i:02d}_parts.png',
                      hair_pixels=sum(hits.values()), visible={n: hits[n] for n in copies},
                      comparisons=[])
        if watch:
            record.update(target_pixels=len(footprint), target_visible=sum(hits[n] for n in watch),
                          foreground=dict(blocked.most_common()))
        if not hits:
            record['warning'] = 'No hair samples. Check framing, guide and view.'
        for name, obj in copies.items():
            obj.color = colors[name]
        shading(scene, 'parts', guide)
        render(args.out / record['parts'])
        shading(scene, 'clay', guide)
        for obj in copies.values():
            obj.color = (0.58, 0.58, 0.58, 1)
        for j, group in enumerate(choices(hits, blocked, copies, args), 1):
            entry = dict(hidden=group, image=f'{i:02d}_hide_{j:02d}.png')
            try:
                for name in group:
                    copies[name].hide_render = True
                render(args.out / entry['image'])
                if watch and footprint:
                    remaining = {n: o for n, o in objects.items() if n not in group}
                    after = index(remaining, center, scale)
                    entry['target_visible'] = sum(after(p, direction) in watch for p in footprint)
            finally:
                for name in group:
                    copies[name].hide_render = False
            record['comparisons'].append(entry)
        records.append(record)
    report = dict(grid=size, watch=args.watch or [], lift=args.lift or [], guide=args.guide,
                  framing=frame, source_frame=meta['source_frame'], levels=meta['levels'],
                  objects=meta['objects'], omitted=meta['omitted'], views=records)
    (args.out / 'review.json').write_text(json.dumps(report, ensure_ascii=False, indent=2,
                                                    allow_nan=False), encoding='utf-8')
    (args.out / 'review.html').write_text(page(report, meta['part_colors_srgb']), encoding='utf-8')


def page(report, colors):
    def figure(path, label):
        return (f'<figure><img src="{escape(path, quote=True)}" alt="{escape(label, quote=True)}">'
                f'<figcaption>{escape(label)}</figcaption></figure>')

    def share(count, total):
        return f'{count} / {total}（{count / total:.1%}）' if total else '画幅内无采样'

    content = ['''<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>发流与遮挡复查</title><style>
body{max-width:1280px;margin:auto;padding:2vw;color:#20314a;background:#f6f7fb;font:16px/1.6 system-ui}
section{background:white;border:1px solid #d5deeb;padding:16px;margin:18px 0;border-radius:12px}
h1,h2{margin:0}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:12px}
figure{margin:0;min-width:0}img{display:block;width:100%}summary,a{color:#06635d}summary{cursor:pointer;font-weight:600}
details{margin-top:12px}figcaption,li,p{overflow-wrap:anywhere}ul{padding:0;list-style:none}
li{margin:6px 0;padding-left:10px;border-left:18px solid #aaa}small{color:#465879}
</style><h1>发流与遮挡复查</h1><p>先从灰模辨认走向、留白与交接。再展开对应角度，核对挡住的部分和恢复全层后的效果。</p>
<main>''']
    for r in report['views']:
        content.append(figure(r['clay'], r['view']))
    content.append('</main><p><small>按正交画幅采样。面积只帮助定位，隐藏仅用于诊断。'
                   '近乎共面的表面、细丝及画幅外的部分需另查。</small></p>')
    for r in report['views']:
        content.append('<section><details><summary>' + escape(r['view']) + '　分色与遮挡对照</summary>')
        if 'warning' in r:
            content.append('<p>没有采到可见发片。复查画幅、视角和遮片。</p>')
        if report['watch']:
            content.append('<p>观察组　' + escape('、'.join(report['watch'])) + '　可见采样占组内单独投影 '
                           + share(r['target_visible'], r['target_pixels']) + '</p>')
            if r['foreground']:
                content.append('<p>观察组前方首层命中　' + '、'.join(
                    f'{escape(n)}（{count}）' for n, count in r['foreground'].items()) + '</p>')
        content.append('<main>' + figure(r['clay'], '完整灰模') + figure(r['parts'], '按网格分色'))
        for entry in r['comparisons']:
            label = '临时隐藏　' + '、'.join(entry['hidden'])
            if 'target_visible' in entry:
                label += '　观察组可见 ' + share(entry['target_visible'], r['target_pixels'])
            content.append(figure(entry['image'], label))
        content.append('</main><details><summary>可见头发中的投影占比与对象名</summary><ul>')
        for name, count in sorted(r['visible'].items(), key=lambda item: -item[1]):
            content.append(f'<li style="border-color:{colors[name]}">{escape(name)}　'
                           f'{share(count, r["hair_pixels"])}</li>')
        content.append('</ul></details></details></section>')
    return ''.join(content) + '</html>'
