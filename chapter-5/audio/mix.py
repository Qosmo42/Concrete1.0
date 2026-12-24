#!/usr/bin/env python3
"""Score + foley + narration + ambience -> out/mix.wav (stems in audio/stems/).
    $LIB/.venv/bin/python audio/mix.py

An original score in D major (Chapter 4 was D minor), 120 BPM (beat 0.5 s, bar 2 s), sampled instruments from core/audio/sampler.py
(VSCO 2 CE, VCSL; CC0): spiccato cellos + staccato bassoon ostinato, staccato tuba/trombone on the beat, horns and
trumpets for stabs and the motif, snare, gran cassa, timpani, xylophone, gong. Procedural foley (core/audio/sfx.py)
for every action on screen and synthesised ambience (wind over open ground, a room, a crowd). Every time comes from
events.json, exported from the page (window.EV).
"""
import sys, json, subprocess, os
from pathlib import Path
import numpy as np, soundfile as sf

HERE = Path(__file__).resolve().parent.parent
LIB = Path(os.environ.get('LIB', '/home/user/lemomo-ai/lemo-opuscar')).resolve()
sys.path.insert(0, str(LIB))
from core.audio import sampler as S
from core.audio import sfx as X
from core.audio.sfx import SR, add

S.seed(2025)
EVJ = json.load(open(HERE / "events.json"))
DUR, EV = EVJ["dur"], EVJ["ev"]
N = int((DUR + .5) * SR)
B = .5
SIL = (112.5, 113.0)               # half a bar of nothing before "False urgency isn't clever marketing"
SIL2 = (135.3, 135.5)              # the tail: a short fade to nothing
VS = {e["id"]: e["t"] for e in EV if e["type"] == "vo"}
Wd = lambda i, s: VS[i] + s
evt = lambda ty: [e for e in EV if e["type"] == ty]


def gate(buf, a, b, f=.008):
    i0, i1, n = int(a * SR), int(b * SR), int(f * SR)
    buf[i0 - n:i0] *= np.linspace(1, 0, n)[:, None]; buf[i0:i1] = 0


# ============================================================ score
ev = []
def E(*a): ev.append(a)
m = S.midi
CELL = ['D3', 'D3', 'F3', 'D3', 'A2', 'D3', 'E3', 'F3']
def ostinato(t0, t1, tr=0, vel=.6, bassoon=True, oct_=0, step=.25):
    for i in range(int(round((t1 - t0) / step))):
        p = m(CELL[i % 8]) + tr + 12 * oct_
        E(t0 + i * step, 'cellos_spic', p, step * .9, vel + .1 * (i % 4 == 0), -.2)
        if bassoon and i % 2 == 0: E(t0 + i * step, 'bassoon_stac', p + 12, .2, vel * .8, .25)
def beats(t0, t1, tr=0, vel=.66):
    for k in range(int(round((t1 - t0) / B))):
        E(t0 + k * B, 'tuba_stac' if k % 2 == 0 else 'trombone_stac', m('D2') + tr + (-5 if k % 4 == 2 else 0), .3, vel, .1)
def pizz(t0, t1, tr=0, vel=.5):
    for k in range(int(round((t1 - t0) / B))):
        E(t0 + k * B, 'contrabass_pizz', m('D2' if k % 2 == 0 else 'A1') + tr, .4, vel, 0)
def snare(t0, t1, vel=.3):
    for i in range(int(round((t1 - t0) / .125))):
        E(t0 + i * .125, 'snare2', 'taps' if i % 4 else 'on', None, vel + .2 * (i % 8 == 4), .25)
def roll(t0, t1, p='A2', v0=.25, v1=.8):
    n = int(round((t1 - t0) / .0625))
    for i in range(n): E(t0 + i * .0625, 'timpani', p, .1, v0 + (v1 - v0) * i / max(1, n - 1), 0)
MOTIF = [('D5', .25), ('D5', .25), ('F5', .5), ('E5', .25), ('D5', .25), ('A4', .5)]
def motif(t0, tr=0, inst='trumpet_stac', vel=.64):
    t = t0
    for p, d in MOTIF: E(t, inst, m(p) + tr, d * .8, vel, .3); t += d
def stab(t, ps, vel=.8, inst='horn_stac', d=.3):
    for p in ps: E(t, inst, m(p) if isinstance(p, str) else p, d, vel, -.15)
def hold(t, d, chord, v=.5):
    for inst, ps in chord: [E(t, inst, p, d, v, 0) for p in ps]
DM = [('violins', ('A4', 'D5', 'F5')), ('violas', ('D4', 'A4')), ('cellos', ('D3', 'A3')), ('contrabass', ('D2',))]
SCALE = ['D4', 'E4', 'F4', 'G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'Bb5', 'C6', 'D6', 'E6', 'F6']
def counter(t0, d, n, inst='xylophone', up=True):
    for i in range(n): E(t0 + i * d / n, inst, SCALE[i if up else n - 1 - i], .15, .45, .4)

# 0–6 title: three stamps, the band; a held D major chord, the timer ticking over it
E(.25, 'timpani', 'A2', .4, .6, 0); stab(.5, ['D4', 'F#4', 'A4'], .75); stab(.75, ['D4', 'A4', 'D5'], .85, 'trumpet_stac')
E(1.0, 'gran_cassa', None, None, .8, 0); E(1.0, 'timpani', 'D2', 1.0, .8, 0)
hold(1.0, 4.9, [('violins', ('F#4', 'A4', 'D5')), ('violas', ('D4',)), ('cellos', ('D3',)), ('contrabass', ('D2',))], .36)
for k in range(8): E(2.0 + k * .5, 'contrabass_pizz', 'D2' if k % 2 == 0 else 'A1', .4, .4, 0)
# 6–13 the next morning: calm; pizzicato arpeggio, a clarinet line, strings held
ARP = ['D4', 'F#4', 'A4', 'D5', 'A4', 'F#4']
for i in range(28): E(6.0 + i * .25, 'violins_pizz', ARP[i % 6], .2, .34, .3)
hold(6.0, 6.9, [('violas', ('F#4', 'A4')), ('cellos', ('D3',))], .3)
for t, p, dd in ((7.0, 'A4', 1.4), (8.5, 'F#4', .9), (9.5, 'G4', .9), (10.5, 'A4', 1.9)): E(t, 'clarinet', p, dd, .42, -.2)
stab(10.75, ['D4', 'F#4', 'A4'], .6)
roll(12.5, 13.0, 'A2', .15, .5)
# 13–17 the test: a tutti chord, then one rising note per block
for inst, ps in (('horn_stac', ('D4', 'F#4', 'A4')), ('trombone_stac', ('D3', 'A3')), ('tuba_stac', ('D2',))): stab(13.25, ps, .8, inst, .4)
E(13.25, 'gran_cassa', None, None, .7, 0)
for i, e in enumerate([x for x in EV if x['type'] == 'block' and x['k'] < 6]):
    E(e['t'], 'xylophone', ['D5', 'E5', 'F#5', 'G5', 'A5', 'B5'][i], .2, .6, .4)
    E(e['t'], 'horn_stac', m(['D4', 'E4', 'F#4', 'G4', 'A4', 'B4'][i]), .25, .6, -.2); E(e['t'], 'timpani', 'D2' if i % 2 == 0 else 'A2', .3, .5, 0)
# 17–64.5 the six questions: a light thinking machine; each number gets a hit; the chord moves per question
ROOTS = [('D', ('D3', 'A3'), ('F#4', 'A4', 'D5')), ('B', ('B2', 'F#3'), ('F#4', 'B4', 'D5')), ('G', ('G2', 'D3'), ('G4', 'B4', 'D5')),
         ('E', ('E3', 'B3'), ('G4', 'B4', 'E5')), ('A', ('A2', 'E3'), ('E4', 'A4', 'C#5')), ('D', ('D3', 'A3'), ('F#4', 'A4', 'D5'))]
QT = [17.0, 25.0, 34.5, 42.5, 50.0, 58.0, 64.5]
CELLM = ['D3', 'D3', 'F#3', 'D3', 'A2', 'D3', 'E3', 'F#3']
for qi in range(6):
    t0, t1 = QT[qi], QT[qi + 1]; root, lo, hi = ROOTS[qi]
    E(t0, 'gran_cassa', None, None, .75, 0); E(t0, 'timpani', lo[0], .6, .8, 0)
    for inst, ps in (('trumpet_stac', hi), ('horn_stac', hi), ('trombone_stac', lo)): stab(t0, [m(p) - (12 if inst == 'horn_stac' else 0) for p in ps], .75, inst, .3)
    for i in range(int((t1 - t0 - .5) / .25)):
        E(t0 + .5 + i * .25, 'cellos_spic', m(CELLM[i % 8]) + {'D': 0, 'B': -3, 'G': -7, 'E': 2, 'A': -5}[root], .22, .4 + .08 * (i % 4 == 0), -.2)
    for k in range(int((t1 - t0) / B)): E(t0 + k * B, 'contrabass_pizz', lo[0] if k % 2 == 0 else lo[1], .4, .42, 0)
    hold(t0 + .5, t1 - t0 - .6, [('violas', hi[:2]), ('cellos', lo[:1])], .26)
    roll(t1 - .5, t1, 'A2', .12, .45)
for e in EV:
    if e['type'] == 'stamp' and 17 < e['t'] < 64.5: stab(e['t'], ['D4', 'F#4', 'A4'], .7, 'trumpet_stac')
for t in (Wd('v09', 4.0),): E(t, 'clash', None, None, .35, 0)
# 64.5–70.5 he closes the tab: the machine stops; warm strings, a bell when the money is kept
hold(64.5, 5.8, [('violins', ('F#4', 'A4', 'D5')), ('violas', ('D4',)), ('cellos', ('D3',)), ('contrabass', ('D2',))], .34)
for t, p, dd in ((65.0, 'A4', .9), (66.0, 'B4', .9), (67.0, 'A4', 1.9)): E(t, 'clarinet', p, dd, .4, -.2)
E(66.75, 'tubular_bells', 'D5', 3.0, .45, .2); E(66.75, 'xylophone', 'A5', .3, .45, .4)
roll(69.75, 70.25, 'A2', .15, .55)
# 70.5–85 not alone: resolve, a march pulse; the counter; horns under the document
for k in range(int((85.0 - 70.5) / B)): E(70.5 + k * B, 'tuba_stac' if k % 2 == 0 else 'trombone_stac', m('D2') + (-5 if k % 4 == 2 else 0), .3, .5, .1)
hold(70.75, 3.9, [('horn', ('D3', 'A3', 'D4'))], .45); counter(72.95, 1.6, 5)
hold(76.5, 4.0, [('violins', ('A4', 'D5')), ('violas', ('F#4',)), ('cellos', ('D3',))], .34); motif(78.5, 0, 'horn_stac', .5)
hold(80.75, 4.0, [('horn', ('D3', 'F#3', 'A3')), ('cellos', ('D3',))], .45); stab(80.75, ['D4', 'F#4', 'A4', 'D5'], .75, 'trumpet_stac')
# 85–97 thirteen: one note per tile, horns on the three named, the three it covers
E(85.25, 'gran_cassa', None, None, .9, 0); E(85.25, 'timpani', 'D2', .8, .9, 0); stab(85.25, ['D3', 'A3', 'D4'], .85, 'trombone_stac', .4)
for i, e in enumerate(evt('tile')): E(e['t'], 'xylophone', ['D5', 'E5', 'F#5', 'G5', 'A5', 'B5', 'C#6', 'D6', 'E6', 'F#6', 'G6', 'A6', 'B6'][i], .15, .45, .4)
for e in evt('light'): stab(e['t'], ['D4', 'F#4', 'A4'], .7, 'horn_stac')
ostinato(86.5, 97.0, vel=.42, bassoon=False)
hold(86.5, 6.4, [('violas', ('A3', 'D4')), ('cellos', ('D3',))], .28); hold(93.0, 3.9, [('violas', ('B3', 'D4')), ('cellos', ('G2',))], .3)
for e in evt('stamp'):
    if 93 < e['t'] < 95.5: stab(e['t'], ['G3', 'D4'], .7, 'trombone_stac')
roll(96.5, 97.0, 'A2', .15, .55)
# 97–107.5 June 2025: the counter, the checks; a real deadline gets the brass
MON = Wd('v13', 8.0)
E(97.0, 'gran_cassa', None, None, .7, 0); counter(97.2, .7, 3); ostinato(97.5, 107.5, vel=.44); beats(101.5, 107.5, vel=.5)
for e in evt('check'): E(e['t'], 'xylophone', 'A5', .2, .55, .4)
for inst, ps in (('trumpet', ('D5', 'F#5', 'A5')), ('horn', ('D4', 'A4')), ('trombone', ('D3', 'A3')), ('tuba', ('D2',))):
    for p in ps: E(MON, inst, p, 1.6, .55, 0)
E(MON, 'timpani', 'D2', .6, .8, 0); counter(MON + .2, 1.2, 6)
# 107.5–112.5 the UK, Europe, India: one block each, bigger each time
hold(107.5, 4.9, [('cellos', ('D2', 'A2')), ('contrabass', ('D1',))], .4)
for i, e in enumerate([x for x in EV if x['type'] == 'block' and x['k'] >= 6]):
    for inst, ps in (('trumpet_stac', ('D5', 'F#5', 'A5')), ('horn_stac', ('D4', 'F#4', 'A4')), ('trombone_stac', ('D3', 'A3')), ('tuba_stac', ('D2',))): stab(e['t'], ps, .8 + .06 * i, inst, .4)
    E(e['t'], 'gran_cassa', None, None, .8 + .08 * i, 0); E(e['t'], 'timpani', 'D2', .6, .9, 0)
roll(111.75, 112.45, 'A2', .2, .8)
# 113 false urgency: minor; 115.5 deception: the heaviest hit, gong, held
stab(113.0, ['D3', 'F3', 'A3'], .85, 'trombone_stac'); E(113.0, 'timpani', 'D2', .5, .9, 0); stab(113.5, ['D4', 'F4', 'A4'], .8, 'horn_stac')
hold(113.0, 2.4, [('cellos', ('D2', 'A2')), ('violas', ('F3',))], .4)
DV = Wd('v15', 2.5)
E(DV, 'gran_cassa', None, None, 1.0, 0); E(DV, 'gong', None, None, .7, 0); E(DV, 'timpani', 'D2', 2.0, 1.0, 0)
for inst, ps, v in (('horn', ('D3', 'A3', 'D4', 'F4'), .7), ('trombone', ('D2', 'A2', 'D3'), .68), ('tuba', ('D1',), .66), ('trumpet', ('A4', 'D5', 'F5'), .6)):
    for p in ps: E(DV, inst, p, 3.2, v, 0)
# 119–129 the helpline: back to D major, warm; the number gets a stab
hold(119.0, 9.8, [('violins', ('F#4', 'A4', 'D5')), ('violas', ('D4', 'A4')), ('cellos', ('D3',)), ('contrabass', ('D2',))], .32)
for i in range(40): E(119.0 + i * .25, 'violins_pizz', ARP[i % 6], .2, .3, .3)
E(121.0, 'xylophone', 'D6', .2, .5, .4); stab(122.5, ['D4', 'F#4', 'A4', 'D5'], .8, 'trumpet_stac'); E(122.5, 'timpani', 'D2', .5, .7, 0)
motif(124.0, 0, 'horn_stac', .45); roll(128.5, 129.0, 'A2', .15, .5)
# 129–135 end card: one low D and a bell; then only the clock
E(129.0, 'tuba', 'D1', 3.0, .45, 0); E(129.0, 'tubular_bells', 'D5', 3.0, .45, .2); E(129.0, 'timpani', 'D2', 2.0, .45, 0)
hold(129.0, 2.9, [('violins', ('A4', 'D5')), ('cellos', ('D3',))], .28)
E(133.0, 'xylophone', 'A5', .3, .5, .4)

music = S.render(ev, dur=DUR + .5)
music = S.room(music, size=.32, mix=.14)[:N]
if len(music) < N: music = np.pad(music, ((0, N - len(music)), (0, 0)))
gate(music, *SIL); gate(music, *SIL2)

# ============================================================ foley
fx = np.zeros((N, 2), np.float32)
def metal(v=1.0, f=1.0, d=.5):
    tt = X.t_(d)
    x = sum(a * np.sin(2 * np.pi * fr * f * tt) * X.env_exp(d, tau) for fr, a, tau in [(523, .7, .18), (1187, .5, .1), (2210, .35, .06), (3330, .2, .04)])
    return X.norm(x + X.hp(X.noise(d), 2000) * X.env_exp(d, .004)) * v
def paper(v=1.0):
    d = .28; return X.norm(X.bp(X.noise(d), 900, 5000) * X.env_exp(d, .05) * (1 + .5 * np.sin(np.linspace(0, 9, int(round(d * SR)))))) * v
def marker(d, v=1.0):
    n = X.noise(d); env = np.minimum(1, np.linspace(0, 6, len(n))) * np.minimum(1, np.linspace(6, 0, len(n)))
    return X.norm(X.bp(n, 1800, 6500) * env * (.6 + .4 * np.sin(np.linspace(0, 40 * d, len(n))))) * v
def ticks(d, rate=12, f=1.0):      # the counter's mechanism: fast clicks
    out = np.zeros(int(round(d * SR)) + SR // 10, np.float32)
    for i in range(int(d * rate)):
        c = X.clack(f * (1 + .03 * (i % 3)), .5); j = int(i / rate * SR); out[j:j + len(c)] += c[:len(out) - j] * .5
    return out
def swish(d):                      # a squeeze / slide
    n = X.noise(d); e = np.sin(np.linspace(0, np.pi, len(n))); return X.norm(X.bp(n, 400, 2500) * e)

for e in EV:
    t, ty, g = e["t"], e["type"], e.get("g", 1.0)
    if SIL[0] <= t < SIL[1] or SIL2[0] <= t < SIL2[1]: continue
    if ty == "slam": add(fx, X.thump(1, 52), t, .85 * g); add(fx, metal(1, .8), t, .3 * g, -.2)
    elif ty == "stamp": add(fx, X.thump(.8, 85), t, .6 * g); add(fx, X.clack(.8), t, .35 * g, .1)
    elif ty == "window": add(fx, X.whoosh(.18), t - .1, .3); add(fx, X.clack(.7), t + .06, .4)
    elif ty == "type": add(fx, X.thump(.6, 90), t, .4 * g); add(fx, X.clack(.9), t, .3 * g, .1)
    elif ty == "cut": add(fx, X.click(.8), t, .35)
    elif ty == "wipe": add(fx, X.whoosh(.25), t, .55)
    elif ty == "paper": add(fx, paper(), t, .45, -.1)
    elif ty == "marker": add(fx, marker(e.get("d", .4)), t, .35, .2)
    elif ty == "iris": add(fx, X.whoosh(.45), t, .5); add(fx, X.thump(.6, 60), t + .45, .4)
    elif ty == "girder": add(fx, metal(1, .7, .8), t, .5, -.1); add(fx, X.thump(1, 48), t, .6)
    elif ty == "cell": add(fx, metal(.6, 1 + .06 * e["k"], .35), t, .55, (-.5, 0, .5)[e["k"] % 3])
    elif ty == "stripcut": add(fx, X.click(.9), t, .4, (-.4, 0, .4)[e["k"] % 3])
    elif ty == "counter": add(fx, ticks(e["d"]), t, .35, .2)
    elif ty == "rewind": add(fx, ticks(e["d"], 18, 1.3), t, .35, -.2); add(fx, X.whoosh(e["d"]), t, .25)
    elif ty == "fall": add(fx, X.whoosh(.25), t, .6)
    elif ty == "floor": add(fx, metal(.5, 1 + .03 * (int(t * 10) % 6), .3), t, .28, (-.3, .3)[int(t * 4) % 2])
    elif ty == "box": add(fx, X.clack(1.1 + .1 * e["k"]), t, .45)
    elif ty == "final": add(fx, X.thump(1, 42), t, 1.0); add(fx, metal(1, .6, 1.2), t, .45)
    elif ty == "slash": add(fx, X.whoosh(.15), t - .05, .6); add(fx, X.thump(.8, 70), t + .1, .6)
    elif ty == "squeeze": add(fx, swish(e["d"]), t, .35)
    elif ty == "flash": add(fx, X.whoosh(.1), t - .05, .35, (-.4, .4)[e["k"] % 2]); add(fx, X.click(.7), t, .3)
    elif ty == "block": add(fx, X.thump(1, 46), t, .95); add(fx, metal(1, .7, .7), t, .4)
    elif ty == "drop": add(fx, swish(e["d"]), t, .3)
    elif ty == "row": add(fx, X.thump(.6, 100), t, .45); add(fx, paper(.6), t, .3, .1)
    elif ty == "verdict": add(fx, X.thump(1, 44), t, 1.0); add(fx, metal(1, .65, 1.2), t, .45)
    elif ty == "end": add(fx, X.clack(.7), t, .3)
    elif ty == "tick": add(fx, X.click(1.4), t, .5 * g, .25); add(fx, X.clack(1.6, .3), t, .2 * g, .25)
    elif ty == "reset": add(fx, metal(.7, 1.6, .5), t, .35 * g, .2); add(fx, X.whoosh(.12), t - .05, .3 * g)
    elif ty == "shutter": add(fx, X.click(1.2), t, .6); add(fx, X.hp(X.noise(.06), 3000) * X.env_exp(.06, .01), t + .02, .3); add(fx, X.click(1.0), t + .09, .5)
    elif ty == "swipe": add(fx, X.whoosh(.3), t, .5, .2); add(fx, paper(.6), t + .1, .2)
    elif ty == "coin": add(fx, metal(.8, 2.2, .6), t + .1, .3, .3)
    elif ty == "tile": add(fx, X.click(.9 + .02 * e["k"]), t, .3, (-.3, 0, .3)[e["k"] % 3])
    elif ty == "light": add(fx, X.thump(.7, 80), t, .5); add(fx, X.clack(.8), t, .3)
    elif ty == "check": add(fx, marker(.18), t, .35, .2)
    elif ty == "number": add(fx, X.thump(1, 50), t, .8); add(fx, metal(.8, .8, .5), t, .25)
    elif ty == "zero": add(fx, X.thump(.7, 45), t, .5)
gate(fx, *SIL); gate(fx, *SIL2)

# ============================================================ ambience (synthesised): a quiet room on paper scenes, nothing on ink
tt = np.arange(N) / SR
room = X.lp(X.noise(DUR + .5), 300)[:N]; room /= np.abs(room).max() + 1e-9
def env(keys): return np.interp(tt, [k[0] for k in keys], [k[1] for k in keys])
amb_m = room * env([(0, 0), (6.0, 0), (6.3, .45), (12.8, .45), (13.0, 0), (17.0, 0), (17.3, .3), (70.3, .3), (70.5, .25), (84.8, .25), (85.0, 0), (97.0, 0), (97.3, .25), (107.3, .25), (107.5, 0), (119.0, 0), (119.3, .25), (DUR, .25)])
amb = np.stack([amb_m, np.roll(amb_m, 3100)], 1).astype(np.float32) * .09
gate(amb, *SIL)

# ============================================================ narration: compressed, levelled; music and foley ducked under it
vo = np.zeros((N, 2), np.float32)
duck = np.zeros(N, np.float32)
import soxr
for e in evt("vo"):
    x, sr = sf.read(HERE / "voice" / "wav" / f"{e['id']}.wav", dtype="float32")
    if x.ndim > 1: x = x.mean(1)
    x = soxr.resample(x, sr, SR)
    x = X.compress(x / (np.abs(x).max() + 1e-9) * .9, thr=.3, ratio=3.0)
    x = x / (np.sqrt(np.mean(x[np.abs(x) > .02] ** 2)) + 1e-9) * .16
    add(vo, x, e["t"], 1.0, 0)
    i0 = int(e["t"] * SR); duck[max(0, i0 - int(.12 * SR)):i0 + len(x) + int(.2 * SR)] = 1
k = int(.15 * SR); duck = np.convolve(duck, np.ones(k) / k, mode="same")
music_d = music * (1 - .7 * duck)[:, None]
fx_d = fx * (1 - .35 * duck)[:, None]

# ============================================================ mix + master (-14 LUFS, peaks -1.8 dBFS)
mix = music_d * .62 + fx_d * .9 + amb + vo * 1.0
mix[:int(.025 * SR)] *= np.linspace(0, 1, int(.025 * SR))[:, None] ** 2
out = HERE / "out"; out.mkdir(exist_ok=True)
def lufs(x):
    sf.write(out / "_m.wav", x, SR)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(out / "_m.wav"), "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
    (out / "_m.wav").unlink(); return float(r.rsplit("I:", 1)[1].split("LUFS")[0])
for _ in range(3):
    mix *= 10 ** ((-14.0 - lufs(mix)) / 20)
    for c in range(2): mix[:, c] = X.limit(mix[:, c], 10 ** (-1.8 / 20), look=.004)
print("mix loudness", round(lufs(mix), 2), "LUFS")
sf.write(out / "mix.wav", mix, SR)
st = HERE / "audio" / "stems"; st.mkdir(exist_ok=True)
for name, x in (("music", music_d * .62), ("fx", fx_d * .9), ("amb", amb), ("vo", vo)): sf.write(st / f"{name}.wav", x, SR)
def rms(x, a, b): y = x[int(a * SR):int(b * SR)]; return 20 * np.log10(np.sqrt(np.mean(y ** 2)) + 1e-9)
print("mix", round(mix.shape[0] / SR, 2), "s  peak", round(float(np.abs(mix).max()), 3))
for a, b in ((6.5, 12.5), (17.5, 41.5), (85.5, 96.0)):
    print(f"vo vs music {a}-{b} (dB):", round(rms(vo, a, b) - rms(music_d * .62, a, b), 1))
print("\n".join(S.credits(sorted({e[1] for e in ev}))))
