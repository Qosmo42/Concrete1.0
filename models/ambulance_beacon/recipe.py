"""The roof corner of an ambulance with its rotating red beacon. Brief: brief.md
Realistic, not chunky: small bevels, painted wear. The side faces -y; the root is at the bottom of the cut side wall."""
from math import atan2, cos, pi, sin, sqrt, tau
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from shab_modeling import animate, export, joint, lathe, material, part
from shab_modeling.paint import grain, mix, paint_simple, put, rgb, step
from shab_modeling.parts import tube

L = .6                                # half the panel along the van
WALL, RAD, TOP = .23, .07, .30        # side wall height, edge radius, roof height
Y0, Y1 = -.40, .40                    # the side face (at the top of the wall), the cut at the back
LEAN = .005                           # the side wall leans out this much at the bottom
EDGE_Y = Y0+RAD                       # where the flat roof starts
S_TOP = WALL+RAD*pi/2                 # picture height where the flat roof starts
V = 1.12                              # picture height in metres: wall, edge, top, then the hidden back and bottom
BX, BY = .12, -.14                    # the beacon on the roof
STRIP_X = -.38                        # the lap strip across the roof
WALL_RIVETS = [-.56+.075*i for i in range(16)]
STRIP_RIVETS = [-.30+.05*i for i in range(14)]
EARS = [pi/4+pi/2*k for k in range(4)]
BULB = .10                            # bulb centre above the roof: the reflector's focus
F, R = .02, .04                       # reflector focal length and rim radius
TURN = 30                             # frames per turn: one a second


def surfaces():
    flat = lambda n, c, r, m=0, e=0: material(n, c, metallic=m, roughness=r, emission=e)
    m = dict(
        body=flat('Van_Paint', '#e9e8e2', .35), trim=flat('Trim_Paint', '#e4e3dc', .4),
        rubber=flat('Gasket_Rubber', '#1b1b1a', .9), black=flat('Beacon_Base', '#171717', .5),
        steel=flat('Screw_Steel', '#b9b9b4', .3, .9), slot=flat('Screw_Slot', '#2a2a28', .5, .5),
        chrome=flat('Chrome', '#e2e2e2', .07, 1), socket=flat('Socket_Metal', '#a39a83', .35, .85),
        bulb=flat('Bulb_Glow', '#fff3d6', .2, 0, 8), cable=flat('Cable_Rubber', '#141414', .6))
    dome = material('Beacon_Red', '#b0060c', roughness=.08, emission=.25)
    dome.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .45
    dome.surface_render_method = 'BLENDED'
    m['dome'] = dome
    with TemporaryDirectory() as folder:
        paint_roof(folder, m['body'])
        paint_simple(folder, m['trim'], 91, '#e6e5de', '#d4d2c8', '#8f877a', bump=.3)
        paint_simple(folder, m['black'], 92, '#181818', '#1f1f1e', '#4a453d', bump=.08)     # dust on the black base
    return m


# The roof's picture: [up, along]. up is s, metres along the profile from the bottom of the wall over the edge to the back.

def top_y(s):
    return EDGE_Y+(s-S_TOP)


def paint_roof(folder, mat):
    """Written wear: rivet runs, stripe joint, edge chips, dust and water rings on top, dirt at the gasket, rust at one rivet and one screw."""
    rng = np.random.default_rng(90)
    h, w = 1680, 1800
    s = (np.arange(h)/h*V)[:, None]+np.zeros((1, w))
    x = (np.arange(w)/w*2*L-L)[None]+np.zeros((h, 1))
    soft, mid, fine = grain(rng, h, w, 5, 6, 5), grain(rng, h, w, 40, 45, 4), grain(rng, h, w, 400, 450, 2)
    wall, edge, top = s < WALL, (s >= WALL) & (s < S_TOP), (s >= S_TOP) & (s < S_TOP+Y1-EDGE_Y)
    y = top_y(s)
    color = mix(np.broadcast_to(rgb('#e8e7e1'), (h, w, 3)), rgb('#dedbd1'), step(.35, .75, soft))*(.97+.06*fine)[..., None]
    # the red stripe on the wall, its top edge a little sun-faded, a vinyl joint at x = -.05
    band = step(.069, .071, s)*(1-step(.149, .151, s))
    red = mix(np.broadcast_to(rgb('#b01e24'), (h, w, 3)), rgb('#c2464a'), step(.12, .15, s)*.5)
    color = mix(color, red, band)
    joint_line = np.exp(-((x+.05)/.0008)**2)*band
    color = mix(color, rgb('#e2e0da'), joint_line*.9)
    lift = np.exp(-((s-.1495)/.0012)**2)*step(.3, .5, mid)*step(-.2, -.05, x)                  # the top edge lifting by the joint
    color = mix(color, rgb('#5a4a44'), lift*.6)
    # runs down the wall from the rivets under the rail, and a general grey wash low down
    amp = [.5, .2, .8, .3, .6, .25, .9, .4, .3, .7, .2, .55, 1, .35, .6, .3]
    runs = sum(a*np.exp(-((x-xi-.002*(fine-.5))/(.004+.004*(.19-s)))**2)*step(.0, .17, .19-s)*np.exp(-(.19-s)/.12)
               for xi, a in zip(WALL_RIVETS, amp))
    runs = np.clip(runs*(s < .19), 0, 1)
    wash = step(.45, .7, grain(rng, h, w, 3, 30, 3))*(1-step(.0, .12, s))*wall
    color = mix(color, rgb('#8a857a'), np.clip(runs*.3+wash*.12, 0, 1))
    under_rail = np.exp(-((s-.2)/.006)**2)*wall                                                  # a dark line where the rail drips
    color = mix(color, rgb('#7c766a'), under_rail*.4)
    # the edge: chips through to grey primer, one rusting
    chips = 0
    for cx, cs, size in ((-.41, .27, .006), (.27, .3, .004), (.48, .25, .008)):
        d = np.sqrt((x-cx)**2+((s-cs)*1.4)**2)
        chips = chips+step(-.001, .001, size*(.8+.4*mid)-d)
    chips = np.clip(chips, 0, 1)
    color = mix(color, rgb('#8d8c86'), chips)
    color = mix(color, rgb('#7a4a2a'), chips*step(.0, .004, .006-np.sqrt((x-.48)**2+((s-.25)*1.4)**2)))
    # the top: dust thicker towards the back, dried water rings, dirt against the gasket, scratches from fitting the base
    dust = top*(.25+.5*step(-.2, .4, y))*step(.35, .7, soft*.6+mid*.4)
    field = grain(rng, h, w, 6, 7, 3)
    tide = np.exp(-((field-.56)/.006)**2)+np.exp(-((field-.62)/.005)**2)
    rb = np.sqrt((x-BX)**2+(y-BY)**2)
    gasket = top*np.exp(-((rb-.086)/.006)**2)*(.6+.4*mid)
    color = mix(color, rgb('#b4a990'), np.clip(dust+tide*top*.35, 0, 1)*.6)
    color = mix(color, rgb('#6d6250'), np.clip(gasket, 0, 1)*.7)
    scratch = 0
    for (ax, ay), (bx, by) in (((.21, -.2), (.245, -.215)), ((.03, -.07), (.06, -.05)), ((.2, -.06), (.215, -.035))):
        t = np.clip(((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2), 0, 1)
        scratch = scratch+np.exp(-(((x-ax-t*(bx-ax))**2+(y-ay-t*(by-ay))**2)/.0006**2))
    scratch = np.clip(scratch*top, 0, 1)
    color = mix(color, rgb('#9a9a94'), scratch*.8)
    # rust: a halo and a run under the wall rivet at x = .34, a halo round the beacon screw at 135 degrees
    rx = WALL_RIVETS[12]
    halo = np.exp(-(((x-rx)**2+(s-.19)**2)/.007**2))
    run = np.exp(-((x-rx-.001*(fine-.5))/.003)**2)*step(.0, .1, .19-s)*np.exp(-(.19-s)/.05)*(s < .19)
    sx, sy = BX+.094*cos(EARS[1]), BY+.094*sin(EARS[1])
    halo2 = np.exp(-(((x-sx)**2+(y-sy)**2)/.011**2))*top*step(.3, .6, fine)
    rust = np.clip(halo+run*.8+halo2, 0, 1)
    color = mix(color, rgb('#8a4b26'), rust*.75)
    height = fine*.5+mid*.4-chips*1.5-scratch*1.2-joint_line*1.5+band*.3
    rough = .35-.05*band+.3*np.clip(dust, 0, 1)+.3*rust+.15*runs
    put(folder, mat, color, height, rough)


def roof_uv(name):
    """Visible faces get s up the picture; caps, the back and the bottom get small strips of their own."""
    mesh = bpy.data.objects[name].data
    layer = mesh.uv_layers.new(name='UVMap')
    for p in mesh.polygons:
        nx, ny, nz = p.normal
        for i in p.loop_indices:
            x, y, z = mesh.vertices[mesh.loops[i].vertex_index].co
            if abs(nx) > .5:
                uv = ((y+.41)*.02, z*.02)
            elif ny > .5:
                uv = ((x+L)/(2*L), (1.075+z*.06)/V)
            elif nz < -.5:
                uv = ((x+L)/(2*L), (1.10+(y-Y0)*.02)/V)
            else:
                if y < Y0+.001 and z <= WALL+1e-6:
                    sv = z
                elif y < EDGE_Y-1e-6:
                    sv = WALL+RAD*atan2(z-WALL, EDGE_Y-y)
                else:
                    sv = S_TOP+(y-EDGE_Y)
                uv = ((x+L)/(2*L), sv/V)
            layer.data[i].uv = uv


def edge_point(a):
    """The rounded edge at angle a (0 at the wall, pi/2 on the roof) and its outward way."""
    return (EDGE_Y-RAD*cos(a), WALL+RAD*sin(a)), (-cos(a), sin(a))


def roof(root, m):
    profile = [(Y0-LEAN, 0), (Y0, WALL)]+[edge_point(pi/2*k/10)[0] for k in range(1, 11)]+[(Y1, TOP), (Y1, 0)]
    with part('Roof', root, unwrap=False, smooth_angle=.6) as g:
        g.loft([[(x, y, z) for y, z in profile] for x in (-L, L)], m['body'])
    roof_uv('Roof')
    with part('Trim', root, smooth_angle=.5) as g:
        rail = [(-.397, .221), (-.397, .209), (-.411, .206), (-.4165, .209), (-.4165, .223), (-.4125, .223), (-.4125, .212), (-.403, .213), (-.403, .221)]
        g.loft([[(x, y, z) for y, z in rail] for x in (-L+.003, L-.003)], m['trim'])
        rings = []                                                   # the lap strip, from the rail over the edge to the back
        path = [((Y0+.0003, .222), (-1, 0))]+[edge_point(pi/2*k/10) for k in range(11)]+[((Y1, TOP), (0, 1))]
        for (py, pz), (ny, nz) in path:
            lo, hi = (py-ny*.002, pz-nz*.002), (py+ny*.0022, pz+nz*.0022)
            rings.append([(STRIP_X-.015, *lo), (STRIP_X+.015, *lo), (STRIP_X+.015, *hi), (STRIP_X-.015, *hi)])
        g.loft(rings, m['trim'])
        rivet = lambda p, n: g.cylinder(tuple(p[i]-n[i]*.0005 for i in range(3)), tuple(p[i]+n[i]*.0035 for i in range(3)), .0042, m['trim'], 8, .0026)
        for y in STRIP_RIVETS:
            rivet((STRIP_X, y, TOP+.002), (0, 0, 1))
        for a in (pi/6, pi/3):
            (py, pz), (ny, nz) = edge_point(a)
            rivet((STRIP_X, py+ny*.0022, pz+nz*.0022), (0, ny, nz))
        for x in WALL_RIVETS:
            rivet((x, Y0-LEAN*(1-.19/WALL), .19), (0, -1, 0))


def ring(g, r0, r1, z0, z1, mat, sides=48):
    """A flat washer: a closed loft of four rings."""
    g.loft([[(r*cos(tau*i/sides), r*sin(tau*i/sides), z) for i in range(sides)] for r, z in ((r0, z0), (r1, z0), (r1, z1), (r0, z1))], mat, closed=True)


def shell(g, outer, inner, sides, mat, ribs=0, rib=0):
    """A dome: outer and inner profiles (r, z), bottom to top, each closed by a point on the axis; ribs fade out over the top."""
    def rings(profile, ribbed):
        out = []
        for r, z in profile:
            k = rib*max(0, min(1, (.15-z)/.015)) if ribbed else 0
            out.append([((r+k*cos(ribs*tau*i/sides))*cos(tau*i/sides), (r+k*cos(ribs*tau*i/sides))*sin(tau*i/sides), z) for i in range(sides)])
        return out
    o, n = rings(outer[:-1], True), rings(inner[:-1], False)
    verts = [p for r in o+n for p in r]+[(0, 0, outer[-1][1]), (0, 0, inner[-1][1])]
    ao, ai = len(verts)-2, len(verts)-1
    base = len(o)*sides
    faces = []
    for off, count in ((0, len(o)), (base, len(n))):
        for j in range(count-1):
            for i in range(sides):
                k = (i+1) % sides
                faces.append((off+j*sides+i, off+j*sides+k, off+(j+1)*sides+k, off+(j+1)*sides+i))
    for i in range(sides):
        k = (i+1) % sides
        faces.append(((len(o)-1)*sides+i, (len(o)-1)*sides+k, ao))
        faces.append((base+(len(n)-1)*sides+k, base+(len(n)-1)*sides+i, ai))
        faces.append((i, base+i, base+k, k))
    g.solid(verts, faces, mat)


def dish(g, mat, notch=.012, notch_z=-.016, t=.0012):
    """The parabolic reflector, focus at the origin, opening towards +y, a notch at the bottom for the bulb's socket."""
    half = R*.97
    xs = sorted(set(round(v, 5) for v in [*np.linspace(-half, half, 15), -notch, notch, -notch+.001, notch-.001]))
    nv = 12
    front, back = [], []
    for x in xs:
        zt = sqrt(R*R-x*x)
        zb = notch_z if abs(x) < notch-1e-6 else -zt
        col = [(x, -F+(x*x+z*z)/(4*F), z) for z in (zb+(zt-zb)*j/nv for j in range(nv+1))]
        front.append(col)
        back.append([(px, py-t, pz) for px, py, pz in col])
    nc, nr = len(xs), nv+1
    fi = lambda i, j: i*nr+j
    bi = lambda i, j: nc*nr+i*nr+j
    verts = [p for c in front for p in c]+[p for c in back for p in c]
    faces = []
    for i in range(nc-1):
        for j in range(nr-1):
            faces.append((fi(i, j), fi(i+1, j), fi(i+1, j+1), fi(i, j+1)))
            faces.append((bi(i, j+1), bi(i+1, j+1), bi(i+1, j), bi(i, j)))
        for j in (0, nr-1):
            faces.append((fi(i, j), bi(i, j), bi(i+1, j), fi(i+1, j)))
    for i in (0, nc-1):
        for j in range(nr-1):
            faces.append((fi(i, j), fi(i, j+1), bi(i, j+1), bi(i, j)))
    g.solid(verts, faces, mat)


def beacon(root, m):
    node = joint('Beacon', root, (BX, BY, TOP))
    with part('Gasket', node, smooth_angle=.7) as g:
        lathe(g, [(.082, -.002), (.0835, .004), (.0805, .009)], m['rubber'], 48)
    with part('Beacon_Base', node, smooth_angle=.6) as g:
        lathe(g, [(.077, .007), (.0795, .013), (.0795, .052), (.0785, .0565), (.0768, .057), (.0765, .048), (.02, .048)], m['black'], 48)
        for a in EARS:
            c, s = cos(a), sin(a)
            g.bar((.07*c, .07*s, .005), (.094*c, .094*s, .005), .026, .014, m['black'], .002)
            g.cylinder((.094*c, .094*s, -.002), (.094*c, .094*s, .012), .013, m['black'], 16)
        g.box((0, .074, .022), (.024, .016, .018), m['black'], .003)                # the cable boss at the back
    with part('Screws', node, smooth_angle=.7) as g:
        for a in EARS:
            c, s = cos(a), sin(a)
            p = (.094*c, .094*s)
            lathe_at(g, p, [(.0062, .0115), (.0064, .0135), (.0052, .0158), (.0025, .0166)], m['steel'], 16)
            for ang in (a, a+pi/2):                                               # the Phillips cross, turned with the ear
                cc, ss = cos(ang), sin(ang)
                g.bar((p[0]-.0042*cc, p[1]-.0042*ss, .0168), (p[0]+.0042*cc, p[1]+.0042*ss, .0168), .0012, .0012, m['slot'], 0)
    with part('Cable', node, smooth_angle=.7) as g:
        tube(g, [(0, .074, .022), (0, .1, .02), (0, .16, .008), (0, .2, -.006)], .0045, m['cable'], 10, .025)
        lathe_at(g, (0, .2), [(.011, -.002), (.0115, .004), (.008, .006)], m['rubber'], 20)
    with part('Bulb', node, smooth_angle=.7) as g:
        lathe(g, [(.006, .046), (.006, .078), (.009, .078), (.009, .088)], m['socket'], 16)
        lathe(g, [(.006, .087), (.009, .09), (.0105, .097), (.01, .106), (.007, .112), (.002, .115)], m['bulb'], 16)
    with part('Dome', node, smooth_angle=.5) as g:
        top = lambda r, h: [(r*cos(pi/2*k/12), .135+h*sin(pi/2*k/12)) for k in range(12)]+[(0, .135+h)]     # an elliptical crown
        outer = [(.0745, .050), (.0745, .062), (.0731, .064)]+top(.0731, .046)
        inner = [(.072, .050), (.072, .062), (.0705, .064)]+top(.0705, .0435)
        shell(g, outer, inner, 128, m['dome'], ribs=32, rib=.0018)
    spin = joint('Reflector', node, (0, 0, BULB))
    with part('Reflector_Dish', spin, smooth_angle=.7) as g:
        dish(g, m['chrome'])
        ring(g, .010, .023, -.0495, -.0445, m['chrome'])
        for k in range(24):                                                       # teeth on the drive ring
            a = tau*k/24
            g.bar((.0225*cos(a), .0225*sin(a), -.047), (.0262*cos(a), .0262*sin(a), -.047), .0022, .0045, m['chrome'], 0)
        for x in (-.025, .025):                                                   # two brackets from the dish down to the ring
            g.bar((x, -.0005, -.0285), (x*.8, -.0005, -.047), .004, .0035, m['chrome'], 0)
    joint('Beam', spin, (0, .25, 0))
    joint('Follow', spin, (R*.9, .0, 0))
    close = joint('Closeup', node, (0, -.02, .09))
    close['hh'] = .14


def lathe_at(g, at, profile, mat, sides):
    g.loft([[(at[0]+r*cos(tau*i/sides), at[1]+r*sin(tau*i/sides), z) for i in range(sides)] for r, z in profile], mat)


def build(directory):
    m = surfaces()
    root = joint('AmbulanceBeacon')
    roof(root, m)
    beacon(root, m)
    bpy.context.scene.frame_end = 2*TURN
    spin = bpy.data.objects['Reflector']
    animate(spin, 'rotation_euler', [(f, (0, 0, -tau*f/TURN)) for f in range(2*TURN+1)])
    meant = [('meant', 'Gasket', 'Roof'), ('meant', 'Gasket', 'Beacon_Base'), ('meant', 'Beacon_Base', 'Roof'),
             ('meant', 'Screws', 'Beacon_Base'), ('meant', 'Cable', 'Beacon_Base'), ('meant', 'Cable', 'Roof'),
             ('meant', 'Bulb', 'Beacon_Base'), ('meant', 'Dome', 'Beacon_Base'), ('meant', 'Trim', 'Roof')]
    export(root, directory, budget=15000, animated=True, checks=meant+[('moves', 'Beam', .3)])
