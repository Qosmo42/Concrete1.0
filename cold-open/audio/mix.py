#!/usr/bin/env python3
"""Score + foley + narration + ambience -> out/mix.wav (stems in audio/stems/).
    $LIB/.venv/bin/python audio/mix.py

An original score in D minor (the sale) that breaks into D major at the purchase and cuts dead at the freeze, 120 BPM (beat 0.5 s, bar 2 s), sampled instruments from core/audio/sampler.py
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

S.seed(2026)
EVJ = json.load(open(HERE / "events.json"))
DUR, EV = EVJ["dur"], EVJ["ev"]
N = int((DUR + .5) * SR)
B = .5
SIL = (37.8, 39.8)                 # the freeze: music, foley and room cut dead; only the narrator
SIL2 = (79.3, 79.5)                # the tail: a short fade to nothing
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

T = dict(call=3.0, page=6.0, own=15.5, press=17.4, bike=26.3, save=29.8, buy=35.0, freeze=37.8, body=46.4, reset=53.3, hand=60.3, thanks=66.6, title=74.0)
one = lambda ty: evt(ty)[0]['t']
num_ = one('number'); stamps = [e['t'] for e in evt('stamp')]; slams = [e['t'] for e in evt('slam')]
A5_, B1_, B2_, SV_ = stamps[0], slams[0], slams[1], slams[2]
OK_ = one('chime'); RS_ = one('reset'); TY_ = stamps[-1]
# 0–6 midnight, the call: a low drone under the ticking; then a quiet pulse
hold(.3, 2.8, [('cellos', ('D2', 'A2')), ('contrabass', ('D1',))], .26)
for k in range(6): E(3.0 + k * B, 'contrabass_pizz', 'D2' if k % 2 == 0 else 'A1', .4, .34, 0)
# 6–15.5 the page: the machine starts; the price drops on a tutti; 60% gets the horns
ostinato(6.0, num_, vel=.4, bassoon=False)
for inst, ps in (('trumpet_stac', ('D5', 'F5', 'A5')), ('horn_stac', ('D4', 'F4', 'A4')), ('trombone_stac', ('D3', 'A3')), ('tuba_stac', ('D2',))): stab(num_, ps, .85, inst, .4)
E(num_, 'gran_cassa', None, None, .8, 0); E(num_, 'timpani', 'D2', .6, .85, 0)
ostinato(num_ + .5, 15.5, vel=.48); beats(num_ + .5, 15.5, vel=.5); stab(A5_, ['D4', 'F4', 'A4'], .75, 'horn_stac')
# 15.5–17.4 "you already own earbuds": the machine pauses, one held chord
hold(15.5, 1.9, [('violas', ('D4', 'F4')), ('cellos', ('D3',))], .28)
# 17.4–26.3 the pressure: full machine, snare from the viewers on, a roll into the bike
ostinato(17.4, 26.3, vel=.56); beats(17.4, 26.3, vel=.6); snare(B2_, 26.3, .3)
stab(B1_, ['D4', 'F4', 'A4'], .85, 'trumpet_stac'); E(B1_, 'timpani', 'D2', .5, .8, 0); stab(B2_, ['D4', 'G4', 'Bb4'], .75, 'horn_stac')
roll(25.8, 26.3, 'A2', .2, .7)
# 26.3–30.2 the bike: the machine drops out; a clarinet remembers
for k in range(8): E(26.3 + k * B, 'contrabass_pizz', 'D2' if k % 2 == 0 else 'A1', .4, .34, 0)
hold(26.3, 3.8, [('violas', ('D4', 'F4')), ('cellos', ('D3',))], .24)
for t, p, dd in ((27.0, 'A4', .9), (28.0, 'G4', .9), (29.0, 'F4', 1.1)): E(t, 'clarinet', p, dd, .36, -.2)
# 30.2–34.7 "six thousand saved": the machine rebuilds, faster; a roll into the tap
ostinato(29.8, 35.0, vel=.5, step=.25); beats(SV_, 35.0, vel=.6); snare(33.5, 35.0, .3)
for inst, ps in (('trumpet_stac', ('D5', 'F5', 'A5')), ('horn_stac', ('D4', 'F4'))): stab(SV_, ps, .85, inst, .4)
roll(34.5, OK_ - .07, 'A2', .25, .85)
# 34.9 ORDER CONFIRMED: the whole orchestra in D major, a victory with nothing behind it; held until the freeze cuts it
for inst, ps in (('trumpet_stac', ('D5', 'F#5', 'A5')), ('horn_stac', ('D4', 'F#4', 'A4')), ('trombone_stac', ('D3', 'A3')), ('tuba_stac', ('D2',))): stab(OK_, ps, .95, inst, .4)
E(OK_, 'gran_cassa', None, None, .9, 0); E(OK_, 'timpani', 'D2', .8, .95, 0); E(OK_, 'sus_cymbal', None, None, .5, 0)
for inst, ps, v in (('horn', ('D3', 'A3', 'D4', 'F#4'), .6), ('trumpet', ('A4', 'D5', 'F#5'), .5), ('violins', ('A4', 'D5', 'F#5'), .5), ('cellos', ('D2', 'A2'), .5), ('contrabass', ('D1',), .5)):
    for p in ps: E(OK_ + .3, inst, p, 3.0, v, 0)
CELLM = ['D3', 'D3', 'F#3', 'D3', 'A2', 'D3', 'E3', 'F#3']
for i in range(int((37.8 - (OK_ + .5)) / .25)): E(OK_ + .5 + i * .25, 'cellos_spic', CELLM[i % 8], .22, .5, -.2)
# 37.5 FREEZE: silence (gate). 40–46.4 nothing at risk: a bare low drone and a high thin line
hold(39.9, 6.5, [('cellos', ('D2', 'A2')), ('contrabass', ('D1',))], .2); hold(40.4, 6.0, [('violins', ('A5',))], .1)
# 46.4–53.3 the body: heartbeat in the foley; strings climb, relief is a soft major chord that does not resolve
hold(46.4, 3.3, [('violas', ('F4', 'A4')), ('cellos', ('D3',))], .22); hold(49.7, 3.5, [('horn', ('D3', 'A3', 'F#4')), ('violas', ('D4', 'A4'))], .26)
# 53.3–60.3 what he never saw: a clockwork xylophone; the reset lands on a bell and a timpani
for i in range(18): E(53.3 + i * .25, 'violins_pizz', ['D5', 'A4', 'F4', 'A4'][i % 4], .2, .28, .3)
hold(53.3, 4.6, [('cellos', ('D2', 'A2'))], .22)
E(RS_, 'timpani', 'D2', 1.2, .85, 0); E(RS_, 'tubular_bells', 'D5', 2.6, .45, .2); stab(RS_, ['D4', 'F4', 'A4'], .7, 'horn_stac')
for i in range(8): E(RS_ + .5 + i * .25, 'xylophone', ['A5', 'F5', 'D5', 'A4'][i % 4], .15, .32, .4)
# 60.3–66.6 the invisible hand: slow pizzicato, a clarinet
for i in range(25): E(60.3 + i * .25, 'violins_pizz', ['D4', 'F4', 'A4', 'D5', 'A4', 'F4'][i % 6], .2, .28, .3)
hold(60.3, 6.2, [('violas', ('D4', 'A4')), ('cellos', ('D3',))], .24)
for t, p, dd in ((61.0, 'A4', 1.4), (62.5, 'Bb4', .9), (63.5, 'A4', 1.9), (65.5, 'F4', 1.0)): E(t, 'clarinet', p, dd, .36, -.2)
# 66.6–74 and say thank you: the machine returns, building into the title
ostinato(68.0, 74.0, vel=.42); beats(70.0, 74.0, vel=.5); stab(TY_, ['D4', 'F4', 'A4'], .7, 'horn_stac'); roll(73.3, 74.0, 'A2', .2, .9)
hold(66.6, 7.3, [('cellos', ('D2', 'A2'))], .22)
# 74 THE PSYCHOLOGY OF SCARCITY: the heaviest hit, gong; the motif; ring out
E(74.0, 'gran_cassa', None, None, 1.0, 0); E(74.0, 'gong', None, None, .7, 0); E(74.0, 'timpani', 'D2', 1.5, 1.0, 0)
for inst, ps, v in (('horn', ('D3', 'A3', 'D4', 'F4'), .7), ('trombone', ('D2', 'A2', 'D3'), .66), ('tuba', ('D1',), .64), ('trumpet', ('A4', 'D5', 'F5'), .58)):
    for p in ps: E(74.0, inst, p, 4.2, v, 0)
motif(75.0, 0, 'trumpet_stac', .55)
E(77.0, 'tubular_bells', 'D5', 2.4, .4, .2)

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
    elif ty == "fade": add(fx, swish(e["d"]), t, .12)
    elif ty == "slow": add(fx, X.thump(1, 40), t, .6)
    elif ty == "line": add(fx, X.click(.6), t, .18)
    elif ty == "ring":
        tr = X.t_(.9); x = (np.sin(2 * np.pi * 440 * tr) + np.sin(2 * np.pi * 480 * tr)) * np.minimum(1, np.minimum(tr / .02, (.9 - tr) / .05)); add(fx, X.lp(x, 3000) * .5, t, .3, .2)
    elif ty == "tap": add(fx, X.click(.9), t, .55); add(fx, X.thump(.5, 120), t, .35)
    elif ty == "chime": add(fx, X.ding(1), t, .45, .1); add(fx, metal(.7, 2.0, .8), t + .05, .2, -.1)
    elif ty == "confetti":
        for k in range(8): add(fx, X.pop(.7), t + k * .045, .18, (-.6, .6, -.3, .3)[k % 4]); 
        add(fx, paper(.8), t + .1, .3, .2); add(fx, paper(.8), t + .3, .25, -.2)
    elif ty == "beat": add(fx, X.heartbeat(1), t, .85 * g)
    elif ty == "refresh": add(fx, X.click(1.1), t, .45); add(fx, X.whoosh(.2), t + .02, .3)
    elif ty == "reach": add(fx, swish(e["d"]), t, .22)
gate(fx, *SIL); gate(fx, *SIL2)

# ============================================================ ambience (synthesised): a quiet room on paper scenes, nothing on ink
tt = np.arange(N) / SR
room = X.lp(X.noise(DUR + .5), 300)[:N]; room /= np.abs(room).max() + 1e-9
def env(keys): return np.interp(tt, [k[0] for k in keys], [k[1] for k in keys])
amb_m = room * env([(0, .55), (37.8, .55), (37.8, 0), (39.8, 0), (40.4, .3), (60.3, .3), (60.6, .2), (74.0, .2), (74.3, 0), (DUR, 0)])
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
# Karthik's last line sits on the victory tutti and the confetti: give it more room
c8 = Wd('c08', 0); i0, i1 = int((c8 - .1) * SR), int((c8 + 2.4) * SR)
ramp = np.ones(N, np.float32); ramp[i0:i1] = .45; ramp = np.convolve(ramp, np.ones(int(.1 * SR)) / int(.1 * SR), mode='same')
music_d *= ramp[:, None]; fx_d *= (.4 + .6 * ramp)[:, None]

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
for a, b in ((6.2, 14.6), (17.5, 26.0), (30.05, 34.1), (60.4, 65.7)):
    print(f"vo vs music {a}-{b} (dB):", round(rms(vo, a, b) - rms(music_d * .62, a, b), 1))
print("\n".join(S.credits(sorted({e[1] for e in ev}))))
