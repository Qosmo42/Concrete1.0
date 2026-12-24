#!/usr/bin/env python3
"""Score + foley + narration + ambience -> out/mix.wav (stems in audio/stems/).
    $LIB/.venv/bin/python audio/mix.py

An original score in D minor, 120 BPM (beat 0.5 s, bar 2 s), sampled instruments from core/audio/sampler.py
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

S.seed(1888)
EVJ = json.load(open(HERE / "events.json"))
DUR, EV = EVJ["dur"], EVJ["ev"]
N = int((DUR + .5) * SR)
B = .5
SIL = (65.0, 65.5)                 # half a bar of nothing before "A diamond is forever"
SIL2 = (147.0, 147.5)              # the cut to ink after the verdict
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

# 0–9 title: the strike, the stamps, the machine starts under the voice
E(0, 'gran_cassa', None, None, .95, 0); E(0, 'timpani', 'D2', 1.4, .9, 0); E(0, 'tuba', 'D1', 1.2, .8, 0); E(0, 'trombone', 'D2', .9, .8, .1)
E(.5, 'trombone_stac', 'D2', .14, .75, .15); stab(.75, ['D4', 'F4', 'A4'], .9); E(.75, 'timpani', 'A2', .5, .8, 0)
for t, p in ((1.0, 'D3'), (1.5, 'F3'), (2.0, 'A3')): E(t, 'trombone_stac', p, .2, .7, .1)
ostinato(2.5, 8.75, vel=.5); beats(4.5, 8.75, vel=.58)
for k in range(3): E(4.0 + k * 2.0, 'xylophone', 'A5', .2, .45, .45)
roll(8.5, 9.0)
# 9–14 the rush: the machine, one xylophone note per year on the counter
E(9.0, 'gran_cassa', None, None, .7, 0); ostinato(9.0, 14.0, vel=.56); beats(9.0, 14.0, vel=.62); snare(11.0, 14.0, .24)
counter(9.6, 1.8, 5); roll(11.5, 12.0, 'D3', .2, .6)
# 14–17 the grid: full machine, one rising note per lit cell, a stab on FLOODED
ostinato(14.0, 17.0, vel=.64); beats(14.0, 17.0, vel=.68); snare(14.0, 17.0)
for k in range(9): E(14.0 + k * .125, 'xylophone', SCALE[k], .15, .6, .4)
stab(15.0, ['D4', 'A4', 'D5'], .9); E(15.0, 'timpani', 'D3', .6, .85, 0); motif(15.5, 0, 'trumpet_stac', .6)
# 17–19 prices crash: the machine stops; a falling line; a low cluster on CRASH
for i, p in enumerate(['A4', 'F4', 'D4', 'A3']): E(17.0 + i * .125, 'trombone_stac', p, .14, .7, .1)
E(17.5, 'gran_cassa', None, None, 1.0, 0); E(17.5, 'tuba', 'D1', 1.2, .85, 0); E(17.5, 'clash', None, None, .55, 0)
for p in ('D2', 'Eb2', 'A2'): E(17.5, 'trombone', p, 1.2, .65, 0)
# 19–25.5 1888: lighter, an octave up; the counter rises; horns when it stops
ostinato(19.0, 25.5, vel=.48, oct_=1, bassoon=False); pizz(19.0, 25.5)
counter(19.2, 1.3, 8); stab(20.5, ['D4', 'F4', 'A4'], .8)
# 25.5–27.5 the name: tutti stab, stamp
for inst, ps in (('trumpet_stac', ('D5', 'F5', 'A5')), ('horn_stac', ('D4', 'F4', 'A4')), ('trombone_stac', ('D3', 'A3')), ('tuba_stac', ('D2',))):
    stab(25.5, ps, .95, inst, .4)
E(25.5, 'gran_cassa', None, None, .95, 0); E(25.5, 'timpani', 'D2', .8, 1.0, 0); E(26.0, 'timpani', 'A2', .4, .8, 0)
ostinato(26.0, 28.0, vel=.5)
# 28–33 control the supply: the machine with the motif, up a fourth for the last bar
ostinato(28.0, 31.5, vel=.55); beats(28.0, 31.5, vel=.6); motif(29.0, 0, 'horn_stac'); motif(30.0)
ostinato(31.5, 33.0, tr=5, vel=.58); beats(31.5, 33.0, tr=5); roll(32.5, 33.0)
# 33–43 the tower: one rising note per floor, chords stepping up every bar, snare roll into the crown
for i, f in enumerate(evt('floor')):
    E(f['t'], 'xylophone', SCALE[min(i, 16)], .2, .55, .4); E(f['t'], 'violins_spic', m(SCALE[min(i, 16)]) - 12, .2, .5, .3)
for k, (t, root) in enumerate(((33.5, 'D'), (35.5, 'E'), (37.5, 'F'), (39.5, 'G'))):
    for p in (root + '2', root + '3'): E(t, 'trombone', p, 1.9, .45 + .06 * k, .1)
    ostinato(t, t + 2.0, tr=[0, 2, 3, 5][k], vel=.5 + .04 * k, bassoon=k > 1)
for i in range(int((39.25 - 38.0) / .0625)): E(38.0 + i * .0625, 'snare', 'on', None, .15 + .5 * i / 20, .2)
for p in ('D4', 'F4', 'A4', 'D5'): E(39.25, 'trumpet', p, .9, .8, .2)
for p in ('D3', 'A3', 'D4'): E(39.25, 'horn', p, .9, .8, -.2)
E(39.25, 'gran_cassa', None, None, .8, 0); E(39.25, 'timpani', 'D2', .8, .9, 0); hold(40.0, 3.0, DM, .42)
# 43–48 the card: one held low chord, a pulse
E(43.0, 'gran_cassa', None, None, .95, 0); E(43.0, 'sus_cymbal', None, None, .4, 0)
hold(43.0, 4.8, [('cellos', ('D3', 'A3')), ('contrabass', ('D2',)), ('horn', ('D3', 'F3', 'A3'))], .45)
for k in range(10): E(43.0 + k * .5, 'contrabass_pizz', 'D2', .4, .45, 0)
roll(47.25, 47.75, 'A2', .2, .55)
# 48–53.5 1947: the year rolls back (a falling run), SUPPLY / DESIRE
for i in range(14): E(48.2 + i * .125, 'xylophone', SCALE[13 - i], .12, .4, .4)
pizz(48.0, 53.5, vel=.45)
for p in ('D4', 'F4'): E(49.0, 'clarinet', p, 1.4, .45, -.2)
stab(49.0, ['D3', 'A3'], .7, 'trombone_stac'); stab(50.5, ['F3', 'C4'], .65, 'horn_stac'); stab(52.5, ['A3', 'E4', 'A4'], .8, 'horn_stac')
# 53.5–65 the copywriter: thinned to the bass; a clarinet line; ticks on the four boxes; timpani roll into the silence
pizz(53.5, 65.0, vel=.42)
for t, p, d in ((54.0, 'A4', 1.9), (56.0, 'F4', 1.9), (58.0, 'G4', 1.9), (60.0, 'E4', 1.9)): E(t, 'clarinet', p, d, .42, -.2)
for i in range(16): E(53.5 + i * .5, 'cellos_pizz', 'D3' if i % 2 == 0 else 'A2', .3, .35, -.2)
for k in range(4): E(62.0 + k * .5, 'xylophone', ['D5', 'F5', 'A5', 'D6'][k], .2, .6, .4)
hold(61.5, 3.4, [('violins_trem', ('A4', 'D5')), ('violas', ('F4',))], .35)
roll(63.5, 64.95, 'A2', .2, .85)
# 65.5 A DIAMOND IS FOREVER: the heaviest hit, one brass stab per word, FOREVER held
E(65.5, 'gran_cassa', None, None, 1.0, 0); E(65.5, 'gong', None, None, .7, 0); E(65.5, 'timpani', 'D2', 1.0, 1.0, 0)
for t, ch in ((65.5, ('D4', 'F4')), (65.75, ('D4', 'A4')), (66.0, ('F4', 'A4'))): stab(t, ch, .8, 'trumpet_stac', .2)
for inst, ps, v in (('horn', ('D3', 'A3', 'D4', 'F4'), .7), ('trombone', ('D2', 'A2', 'D3'), .68), ('tuba', ('D1',), .66), ('trumpet', ('A4', 'D5', 'F5'), .62)):
    for p in ps: E(66.25, inst, p, 2.6, v, 0)
E(66.25, 'timpani', 'D2', 2.0, 1.0, 0); E(66.25, 'clash', None, None, .6, 0); hold(67.0, 2.0, DM, .4)
# 69–74.5 forever = love: a horn motif over a soft ostinato, strings held
ostinato(69.0, 74.5, vel=.45, bassoon=False); hold(69.0, 5.4, [('violins', ('F4', 'A4', 'D5')), ('cellos', ('D3',))], .38)
motif(70.0, 0, 'horn_stac', .55); motif(72.0, -2, 'horn_stac', .55)
# 74.5–77.5 SELL?: low strings and timpani; a hit on the slash
E(74.5, 'gran_cassa', None, None, .8, 0); hold(74.5, 2.8, [('cellos', ('D2', 'A2')), ('contrabass', ('D1',))], .45)
E(75.0, 'timpani', 'A2', .4, .6, 0); E(76.25, 'timpani', 'D2', .6, .9, 0); stab(76.25, ['D3', 'Ab3'], .8, 'trombone_stac')
# 77.5–88 kept, cherished, handed down: pizzicato machine, stabs on the stamps; strings fall under the squeeze
pizz(77.5, 88.0, vel=.45)
for i in range(int((88.0 - 77.5) / .25)): E(77.5 + i * .25, 'violins_pizz', 'D5' if i % 4 == 0 else 'A4', .2, .35, .3)
for t in (78.5, 79.25): stab(t, ['D3', 'A3'], .65, 'trombone_stac')
stab(80.0, ['D4', 'F4', 'A4'], .8)
for i, p in enumerate(['A4', 'G4', 'F4', 'E4']): E(84.0 + i * .25, 'violins', p, .26, .35, 0)
stab(85.0, ['D3', 'A3'], .6, 'trombone_stac'); hold(85.5, 2.4, [('horn', ('D3', 'A3')), ('cellos', ('D3',))], .45)
roll(87.5, 88.0, 'A2', .2, .7)
# 88–92 the collision: sixteenths, snare, a stab on every flip; 91 the hit
ostinato(88.0, 90.0, vel=.6, step=.125); beats(88.0, 90.0, vel=.68); snare(88.0, 90.0, .34)
for e in evt('flash'): E(e['t'], 'horn_stac' if e['k'] % 2 else 'trumpet_stac', m('D4' if e['k'] % 2 else 'A4'), .12, .6, (-.3, .3)[e['k'] % 2])
E(90.0, 'gran_cassa', None, None, 1.0, 0); E(90.0, 'timpani', 'D2', .8, 1.0, 0); stab(90.0, ['D3', 'A3', 'D4'], .9, 'trombone_stac'); hold(90.0, 1.9, [('horn', ('D3', 'A3')), ('cellos', ('D2',))], .5)
# 92–98 the formula: a block per bar, the machine underneath, the last with gong
ostinato(92.0, 98.0, vel=.55); beats(92.0, 98.0, vel=.6)
for i, e in enumerate(evt('block')):
    for inst, ps in (('trumpet_stac', ('D5', 'F5', 'A5')), ('horn_stac', ('D4', 'F4', 'A4')), ('trombone_stac', ('D3', 'A3')), ('tuba_stac', ('D2',))):
        stab(e['t'], ps, .85 + .05 * i, inst, .4)
    E(e['t'], 'gran_cassa', None, None, .85, 0); E(e['t'], 'timpani', 'D2', .6, .9, 0)
E(95.0, 'gong', None, None, .55, 0)
# 98–108.5 not in the ground: low strings, timpani; SYSTEM gets the brass
hold(98.0, 4.4, [('cellos', ('D3', 'A3')), ('contrabass', ('D2',))], .4); hold(102.5, 3.4, [('cellos', ('Bb2', 'F3')), ('contrabass', ('Bb1',))], .42)
for k in range(9): E(98.0 + k * 1.0, 'timpani', 'D2', .3, .35, 0)
E(104.5, 'timpani', 'A2', .4, .7, 0)
for inst, ps in (('trumpet', ('D5', 'F5', 'A5')), ('horn', ('D4', 'A4')), ('trombone', ('D3', 'A3')), ('tuba', ('D2',))):
    for p in ps: E(106.0, inst, p, 2.4, .6, 0)
E(106.0, 'gran_cassa', None, None, .9, 0); E(106.0, 'xylophone', 'D6', .3, .6, .4)
# 108.5–117 the control breaks: the counter, a falling trombone line under the drop, the idea stays (one horn)
pizz(108.5, 117.0, vel=.42); counter(109.0, 3.0, 8)
for i, p in enumerate(['A3', 'G3', 'F3', 'E3', 'D3', 'C3', 'Bb2', 'A2']): E(110.0 + i * .25, 'trombone', p, .26, .45, .1)
E(112.0, 'timpani', 'D2', .5, .8, 0); stab(112.0, ['D3', 'A3'], .7, 'trombone_stac'); E(113.5, 'horn', 'D4', 3.0, .5, -.1); E(113.5, 'horn', 'A4', 3.0, .45, -.1)
# 117–126 today: the machine is back, snare, stamps
ostinato(117.0, 126.0, vel=.56); beats(117.0, 126.0, vel=.62); snare(119.0, 126.0, .26)
for e in evt('stamp'):
    if 120.4 < e['t'] < 123.1: stab(e['t'], ['D4', 'F4', 'A4'], .85, 'trumpet_stac')
motif(124.0, 0, 'trumpet_stac', .6)
# 126–142 the ledger: a slow pulse, one xylophone note per row, strings held
for k in range(32): E(126.0 + k * .5, 'contrabass_pizz', 'D2' if k % 2 == 0 else 'A1', .4, .38, 0)
for k in range(8): E(126.0 + k * 2.0, 'timpani', 'D2', .3, .3, 0)
for e in evt('row'): E(e['t'], 'xylophone', ['D5', 'E5', 'F5', 'G5', 'A5'][e['k']], .25, .55, .4)
hold(126.0, 7.9, [('violas', ('D4', 'A4')), ('cellos', ('D3',))], .3); hold(134.0, 3.9, [('violas', ('F4', 'C5')), ('cellos', ('F3',))], .3)
hold(138.0, 3.9, [('violins', ('A4', 'D5')), ('violas', ('F4',)), ('cellos', ('D3',))], .34); roll(141.5, 142.0, 'A2', .2, .8)
# 142 the verdict: the last hit, gong, held to the cut; 147.5 one low D and a bell under the end card
E(142.0, 'gran_cassa', None, None, 1.0, 0); E(142.0, 'gong', None, None, .75, 0); E(142.0, 'timpani', 'D2', 3.0, 1.0, 0)
for inst, ps, v in (('horn', ('D3', 'A3', 'D4', 'F4'), .7), ('trombone', ('D2', 'A2', 'D3'), .68), ('tuba', ('D1',), .66), ('trumpet', ('A4', 'D5', 'F5'), .62)):
    for p in ps: E(142.0, inst, p, 4.8, v, 0)
hold(142.5, 4.4, DM, .4)
E(147.5, 'tuba', 'D1', 4.0, .45, 0); E(147.5, 'tubular_bells', 'D5', 4.0, .45, .2); E(147.5, 'timpani', 'D2', 2.5, .45, 0)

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
gate(fx, *SIL); gate(fx, *SIL2)

# ============================================================ ambience (synthesised), out for the silences and the collision
tt = np.arange(N) / SR
wind = X.lp(X.brown(DUR + .5), 700)[:N]; wind = wind / (np.abs(wind).max() + 1e-9) * (.6 + .4 * np.sin(2 * np.pi * tt * .07))
room = X.lp(X.noise(DUR + .5), 300)[:N]; room /= np.abs(room).max() + 1e-9
mur = sum(X.bp(X.noise(DUR + .5), f0, f0 * 2.2)[:N] * (1 + .6 * np.sin(2 * np.pi * tt * r + f0)) for f0, r in ((300, .9), (520, 1.3), (900, 2.1)))
mur /= np.abs(mur).max() + 1e-9
def env(keys): return np.interp(tt, [k[0] for k in keys], [k[1] for k in keys])
amb_m = (wind * env([(0, 0), (.3, .5), (8.8, .5), (9, .7), (16.9, .7), (17, .3), (19, .5), (42.8, .5), (43.2, .15), (47.8, .1), (48.2, 0), (DUR, 0)])
         + room * env([(0, 0), (48, 0), (48.5, .35), (64.9, .35), (65, 0), (69, .3), (87.8, .3), (88, 0), (98, 0), (98.3, .35), (116.8, .35), (117, 0), (126, 0), (126.3, .3), (141.8, .3), (142, 0), (DUR, 0)])
         + mur * env([(0, 0), (116.9, 0), (117.2, .9), (125.8, .9), (126.2, 0), (DUR, 0)]))
amb = np.stack([amb_m, np.roll(amb_m, 3100)], 1).astype(np.float32) * .09
gate(amb, *SIL); gate(amb, *SIL2)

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
for a, b in ((9.5, 15.0), (33.5, 41.5), (117.5, 124.5)):
    print(f"vo vs music {a}-{b} (dB):", round(rms(vo, a, b) - rms(music_d * .62, a, b), 1))
print("\n".join(S.credits(sorted({e[1] for e in ev}))))
