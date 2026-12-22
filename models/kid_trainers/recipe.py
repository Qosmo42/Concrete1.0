"""Mirrored child-sized trainers."""
from math import cos, radians, sin, tau
from tempfile import TemporaryDirectory
import os

import bpy
import numpy as np
from mathutils import Vector

from shab_modeling import animate, export, joint, material, part

from shab_modeling.paint import put


STATIONS = 64
ANKLE_WIDTH = .064


def outline(index):
    angle = tau * index / STATIONS
    x, y = sin(angle), -cos(angle)
    return (.042 * x * (1 - .05 * y) + .003 * (1 - y*y),
            .090 * y)


def perimeter(scale, z, side):
    return [(side * x * scale, y * scale,
             z + .004 * max(0, -y/.09)**5)
            for x, y in map(outline, range(STATIONS))]


def collar(index, width, length, z, side):
    angle = tau * index / STATIONS
    y = -cos(angle)
    return (side * width * sin(angle), .041 + length * y, z + .008 * y)


def shell(g, rings, finishes, bottom, top):
    points = [p for ring in rings for p in ring]
    faces = []
    for layer in range(len(rings)-1):
        for i in range(STATIONS):
            j = (i+1) % STATIONS
            a = layer * STATIONS
            faces.append((a+i, a+j, a+STATIONS+j, a+STATIONS+i))
    faces.extend((tuple(reversed(range(STATIONS))),
                  tuple(range(len(points)-STATIONS, len(points)))))
    g.solid(points, faces, [*finishes, bottom, top])


def shoe(root, name, side, m, detail):
    node = joint(f'Shoe_{name}', root, (side * .055, 0, 0))
    with part(f'Sole_{name}', node, smooth_angle=.75) as g:
        rings = [perimeter(s, z, side) for s, z in
                 ((.945, .002), (.989, .004), (1, .010), (.982, .017), (.953, .020))]
        finishes = []
        for layer in range(4):
            for i in range(STATIONS):
                dust = i in (set(range(56, 64)) | set(range(7)) if name == 'L' else set(range(13, 24)))
                finish = m['tread'] if detail and layer == 0 else m['sole']
                if detail and layer == 1 and dust:
                    finish = m[f'Toe_{name}']
                finishes.append(finish)
        shell(g, rings, finishes, m['tread'] if detail else m['sole'], m['sole'])
    with part(f'Upper_{name}', node, smooth_angle=1.1) as g:
        bottom = perimeter(.944, .017, side)
        shoulder = perimeter(.965, .030, side)
        opening = [collar(i, ANKLE_WIDTH/2, .036, .056, side) for i in range(STATIONS)]
        vamp = []
        for i, (lower, upper) in enumerate(zip(shoulder, opening)):
            x, y, z = lower
            toe = max(0, cos(tau * i / STATIONS))
            vamp.append((.70*x + .30*upper[0], .72*y + .28*upper[1],
                         z + .012 + .007*toe))
        outer = [collar(i, .038, .041, .057, side) for i in range(STATIONS)]
        inner = [collar(i, .025, .030, .032, side) for i in range(STATIONS)]
        floor = [(x*.92, .041+(y-.041)*.96, .021) for x, y, _ in inner]
        rings = [bottom, shoulder, vamp, outer, opening, inner, floor]
        mats = [m['trim'], m['mesh'], m['mesh'], m['blue'], m['lining'], m['lining']]
        finishes = []
        for layer, finish in enumerate(mats):
            for i in range(STATIONS):
                if detail and layer == 0 and min(i, STATIONS-i) < (12 if name == 'L' else 7):
                    finishes.append(m[f'Toe_{name}'])
                elif detail and layer in (1, 2):
                    finishes.append(m[f'Mesh_{name}'])
                else:
                    finishes.append(finish)
        shell(g, rings, finishes, m['trim'], m['lining'])
        for y, z in ((-.030, .049), (-.007, .057)):
            for edge in (-1, 1):
                g.bar((edge*side*.035, y, z-.001), (edge*side*.039, y, z-.014),
                      .017, .0034, m['blue'], .0006)
    if detail:
        finish_shoe(node, name, side, m, shoulder, outer, opening)
    for label, y, z, moving in (('Lower', -.030, .049, False),
                                ('Upper', -.007, .057, name == 'R')):
        strap(node, name, label, side, y, z, moving, m, detail)
    return node


def paint(folder, m):
    v, u = np.mgrid[0:512, 0:512] / 512
    weave = (cosine(u*61+v*45) * cosine(u*61-v*45))**2
    knit = .84 - .26*weave**3 + .025*cosine(u*121)
    for name in ('L', 'R'):
        mesh = m[f'Mesh_{name}'] = material(f'Mesh_{name}', '#ecece9', roughness=.91)
        toe = m[f'Toe_{name}'] = material(f'Toe_{name}', '#dcd7ca', roughness=.86)
        put(folder, mesh, knit, -1.6*weave)
        phase = .2 if name == 'L' else 1.1
        grain = cosine(u*39+v*23)*cosine(u*31-v*48)
        stains = (.5+.5*cosine(3*u+v+phase)) * (.5+.5*cosine(3*v-2*u))
        grit = np.clip(.60*stains+.14*grain, 0, 1)
        put(folder, toe, np.array([.865, .865, .846])-grit[..., None]*[.16, .21, .26])


def cosine(cycles):
    return np.cos(tau*cycles)


def finish_shoe(node, name, side, m, shoulder, outer, opening):
    with part(f'Tread_{name}', node, smooth_angle=.65) as g:
        for y in (-.072, -.058, -.044, -.030, -.016, .001, .019, .037, .054, .069, .077):
            xs = (-.018, 0, .018) if -.065 < y < .063 else (-.010, .010)
            for x in xs:
                z = .00165 + .004 * max(0, -y/.09)**5
                g.bar((side*(x-.006), y-.0025, z),
                      (side*(x+.006), y+.0025, z), .008, .0033,
                      m['tread'], .00065)
    with part(f'Trim_{name}', node, smooth_angle=.9) as g:
        lip = [[Vector(p).lerp(Vector(q), t) for p, q in zip(outer, opening)]
               for t in (0, .22, .57, .81)]
        for ring, lift in zip(lip, (-.0008, .0017, .0019, -.0009)):
            for point in ring:
                point.z += lift
        g.loft(lip, m['blue'], closed=True)
        for i in range(0, STATIONS, 2):
            a = lip[2][i] + Vector((0, 0, .0001))
            b = lip[2][(i+1) % STATIONS] + Vector((0, 0, .0001))
            g.cylinder(a, a.lerp(b, .80), .00025, m['thread'], 5)
        for i in (*range(50, 64), *range(14)):
            a = Vector(shoulder[i])
            b = Vector(shoulder[(i+1) % STATIONS])
            a += Vector((a.x*.007, -.0005, .0002))
            b += Vector((b.x*.007, -.0005, .0002))
            g.cylinder(a, a.lerp(b, .70), .00031, m['thread'], 5)
        # Webbing loop with a clear finger slot and stitched-down ends.
        g.loft([[(-.005, y+dy, z+dz), (.005, y+dy, z+dz),
                 (.005, y-dy, z-dz), (-.005, y-dy, z-dz)]
                for y, z, dy, dz in ((.079, .052, .0011, 0), (.084, .069, .001, -.0004),
                                      (.083, .075, .001, .0005), (.080, .077, 0, .0011),
                                      (.076, .075, .001, -.0005), (.073, .065, .001, 0))], m['blue'])


def strap(node, name, label, side, y, z, moving, m, detail):
    pivot = joint(f'{label}_Pivot_{name}', node, (-side*.035, y, z))
    strap_name = f'{label}_Strap_{name}'
    with part(strap_name, pivot, smooth_angle=.7) as g:
        sections = []
        for x, width, crown in ((0, .0071, 0), (.006, .0084, .003),
                                 (.027, .0084, .005), (.044, .0084, .0045),
                                 (.062, .0082, .001), (.069, .006, -.002),
                                 (.071, .0033, -.003)):
            sections.append([(side*x, dy, crown+dz) for dy, dz in
                             ((-width, -.0009), (width, -.0009),
                              (width, .0009), (-width, .0009))])
        g.loft(sections, [m['hook'], m['blue'], m['strap'], m['blue']])
        if detail:
            for a, b in zip(sections, sections[1:]):
                for i in (2, 3):
                    x, yy, zz = a[i]
                    bx, by, bz = b[i]
                    for t in (.22, .58):
                        p = (x+(bx-x)*t, (yy+(by-yy)*t)*.79, zz+(bz-zz)*t+.0001)
                        q = (p[0]+(bx-x)*.20, p[1]+(by-yy)*.158, p[2]+(bz-zz)*.20)
                        g.cylinder(p, q, .00021, m['thread'], 5)
    if moving:
        joint('Grip_Strap', pivot, (side*.066, 0, .001))
        joint('Follow', pivot, (side*.040, 0, .002))
        animate(pivot, 'rotation_euler', [(f, (0, -side*radians(a), 0)) for f, a in
                                         ((0, 106), (4, 109), (12, 72), (20, 17),
                                          (23, 3), (24, 0), (39, 0))])


def build(directory):
    detail = os.environ.get('SHAPE') != 'block'
    bpy.context.scene.frame_end = 39 if detail else 24
    colors = dict(sole='#e4e0d4', trim='#dadde0', mesh='#ecece9', blue='#365c89',
                  lining='#29435b', strap='#5379a9', hook='#304a67',
                  thread='#a5bdd1', tread='#43638a')
    m = {name: material(f'Trainer_{name}', color, roughness=.87)
         for name, color in colors.items()}
    if detail:
        with TemporaryDirectory() as folder:
            paint(folder, m)
    root = joint('Kid_Trainers')
    shoe(root, 'L', -1, m, detail)
    shoe(root, 'R', 1, m, detail)
    close = joint('Closeup', root, (.043, -.038, .064))
    close['hh'] = .116
    assert ANKLE_WIDTH >= .060
    export(root, directory, budget=25000, animated=True, checks=[
        ('moves', 'Grip_Strap', .075),
        ('meant', 'Upper_Strap_R', 'Upper_R'),
        *([('meant', 'Upper_Strap_R', 'Trim_R')] if detail else []),
    ])
