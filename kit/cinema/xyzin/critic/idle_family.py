"""Idle family gate (issue #23): a base idle, its fidget variants and any one-shot emotes that return to it must cut into
each other without a pop, because the stock R6 Animate script switches between them with NO crossfade.

Source (read 2026-10-15 from the installed Roblox client, version-101a1e0f535d4519,
content/avatar/unification/humanoidAnimateR6WithFace.rbxm, the R6 Animate LocalScript, 575 lines, sha1 fd27b736...):
  - idle defaults: Animation1 weight 9, Animation2 weight 1 (l.27-28); an Animation child with no Weight value counts 1 (l.115-116)
  - while the character stands idle, the only re-roll trigger is `currentAnimTrack.KeyframeReached:connect(keyFrameReachedFunc)`
    (l.265), and that handler acts only when `frameName == "End"` (l.215); onRunning also rolls "idle" (0.1 s fade, l.356)
    each time Humanoid.Running fires with speed <= 0.01 (stopping; whether it fires while standing still is unchecked): it re-rolls the state with `playAnimation(repeatAnim, 0.0, Humanoid)`
    (l.224), a 0.0 s fade; a finished one-shot emote (wave/point/laugh/cheer) re-rolls "idle" the same way
  - playAnimation only switches when the roll picks a different Animation (`if (anim ~= currentAnimInstance)`, l.243);
    rolling the clip that is already playing leaves the track as it is
  - every Animate track plays at Core priority (l.254); walk / idle-from-walk / emote use 0.1 s fades (l.349, 356, 557)
So at an "End" keyframe the base idle's last pose is replaced by the variant's frame 0 in one frame, and back.
Without a keyframe named "End" no re-roll ever happens: the first idle picked keeps playing until the state changes
(inferred from the code above; the Studio check is studio/idle_reroll_test.lua, see SKILL § Idle).

Checks (each from a written source; tolerances are the repo's own):
  seam      every base / variant is a loop: frame 0 == last frame (persona_set.py self-check 0.005 studs per axis;
            the 15 reference idles in studio_dump (13 distinct clips) measure <= 0.0041 studs / 0.5 deg, 2026-10-15)
            -> POS_TOL / ROT_TOL
  shared    base frame 0 == every variant's frame 0 and == every emote's last frame (same tolerance): the 0.0 s cut
  cut U3    the joined frames across each cut (A without its last frame, then B) pass U3: peak <= 35 @30, jerk <= 15
            (critic_tools.metrics, rubric U3 "no velocity jumps at keys"), over the 5 speeds around the cut (A[-4] .. B[2]);
            checked base->variant, variant->base, variant->variant, emote->base and emote->variant. metrics() speeds are angular only, so a pure translation pop
            shows up in `shared`, not here
  loop      WARNING (not a fail) when a base / variant has Loop = false: a variant re-rolled onto itself is left alone by
            playAnimation, so a non-looped track would run out (inferred from l.243; unconfirmed until idle_reroll_test runs)
  End       the last keyframe is named "End" when keyframe names are known (a kfseq dump); generator clips get the name
            at import: studio/clip_to_luau.py --end <Name> / rbxanim_to_json.py --end <Name>

    python critic/idle_family.py <base> [--variant <clip> ...] [--emote <clip> ...] [--joints rigs2.json] [--json out.json]
    clip = <gen module>:<Clip>   (critic_tools.frames_of, 60 fps)   or   <dump.json>:<Clip>   (ref/kfseq.py, exact)
Exit code 0 when every check passes.
"""
import json
import os
import sys

import numpy as np
from scipy.spatial.transform import Rotation as Rot

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'gen'), os.path.join(HERE, '..', 'ref')]

import critic_tools as ct  # noqa: E402

POS_TOL = 0.005     # studs, part centre (persona_set.py seam check; reference idle seams <= 0.0041: haynob 'idle' 0.00404)
ROT_TOL = 0.5       # degrees, part orientation (reference idle seams <= 0.5: haynob 'idle' 0.496, HQ 'Idle' 0.29)
WINDOW = 3          # 60 fps frames each side of a cut: the 5 speeds A[-4]->A[-3] .. B[1]->B[2] (clips need >= 4 frames)
END_NAME = "End"


def gap(A, B):
    """largest part-centre distance (studs) and part rotation (deg) between two poses {part: (centre, R)}"""
    d = max(float(np.linalg.norm(np.asarray(A[p][0]) - np.asarray(B[p][0]))) for p in A)
    r = max(float(np.degrees(Rot.from_matrix(np.asarray(A[p][1]) @ np.asarray(B[p][1]).T).magnitude())) for p in A)
    return d, r


def cut_u3(A, B, window=WINDOW):
    """U3 across a 0.0 s cut from the end of clip A to the start of clip B: B's frame 0 replaces A's last frame.
    Returns (peak @30, jerk) of the joined frames, measured only over the speeds that touch the cut."""
    w = min(window, len(A) - 1, len(B) - 1)
    if w < 3:
        raise ValueError(f"cut_u3 needs >= 4 frames on each side (got {len(A)} / {len(B)})")
    joined = list(A[-w - 1:-1]) + list(B[:w + 1])
    _, sp, _ = ct.metrics(joined)
    c = w - 1                                        # speed index j spans joined[j] -> joined[j+1]; joined[w-1] = A[-2], joined[w] = B[0]
    lo, hi = c - 2, c + 2                            # speeds A[-4]->A[-3], A[-3]->A[-2], A[-2]->B[0] (the cut), B[0]->B[1], B[1]->B[2]
    peak = max(float(s[lo:hi + 1].max()) for s in sp.values())
    jerk = max(float(np.abs(np.diff(s[lo:hi + 1])).max()) for s in sp.values())
    return peak, jerk


def check(base, variants=None, emotes=None, meta=None):
    """base = (name, frames); variants / emotes = [(name, frames)]; meta = {name: {'loop': bool|None, 'last_key': str|None}}.
    Returns a report dict; report['ok'] is True only if every check passed."""
    variants, emotes, meta = variants or [], emotes or [], meta or {}
    bn, bf = base
    rep = {'tolerance': {'pos_studs': POS_TOL, 'rot_deg': ROT_TOL, 'u3_peak': ct.U3_PEAK, 'u3_jerk': ct.U3_JERK},
           'clips': {}, 'cuts': [], 'fails': [], 'warnings': []}

    def fail(msg):
        rep['fails'].append(msg)

    for nm, fr, kind in [(bn, bf, 'base')] + [(n, f, 'variant') for n, f in variants] + [(n, f, 'emote') for n, f in emotes]:
        m = meta.get(nm, {})
        c = {'kind': kind, 'frames': len(fr)}
        if kind != 'emote':
            d, r = gap(fr[0], fr[-1])
            c['seam'] = [round(d, 4), round(r, 3)]
            if d > POS_TOL or r > ROT_TOL:
                fail(f"{nm}: loop seam {d:.4f} studs / {r:.2f} deg (frame 0 vs last; tolerance {POS_TOL} / {ROT_TOL})")
            if m.get('loop') is False:
                rep['warnings'].append(f"{nm}: Loop is false (if the re-roll picks it again its track is left to run out; "
                                       f"inferred from Animate l.243, unconfirmed in Studio)")
        if kind != 'base':
            d, r = gap(bf[0], fr[0] if kind == 'variant' else fr[-1])
            c['vs_base_frame0'] = [round(d, 4), round(r, 3)]
            if d > POS_TOL or r > ROT_TOL:
                which = "frame 0" if kind == 'variant' else "last frame"
                fail(f"{nm}: {which} is {d:.4f} studs / {r:.2f} deg from {bn} frame 0 (the Animate cut is 0.0 s)")
        lk = m.get('last_key')
        c['last_key'] = lk
        if lk is not None and lk != END_NAME:
            fail(f"{nm}: last keyframe is named {lk!r}, not {END_NAME!r} (Animate never re-rolls / returns to idle)")
        c['loop'] = m.get('loop')
        rep['clips'][nm] = c

    loops = [(bn, bf)] + list(variants)                  # what a 0.0 s cut can go to: the base or any variant
    pairs = [(an, af, tn, tf) for an, af in loops for tn, tf in loops if an != tn]
    pairs += [(en, ef, tn, tf) for en, ef in emotes for tn, tf in loops]
    for an, af, bnm, bfr in pairs:
        pk, jk = cut_u3(af, bfr)
        rep['cuts'].append({'from': an, 'to': bnm, 'peak': round(pk, 2), 'jerk': round(jk, 2)})
        if pk > ct.U3_PEAK or jk > ct.U3_JERK:
            fail(f"cut {an} -> {bnm}: peak {pk:.1f} @30 / jerk {jk:.1f} across the cut (U3: <= {ct.U3_PEAK:g} / {ct.U3_JERK:g})")
    rep['ok'] = not rep['fails']
    return rep


def load_clip(spec, joints=None):
    """'<module>:<Clip>' (a gen module, 60 fps frames) or '<dump.json>:<Clip>' (kfseq, with Loop and the last key's name)"""
    src, nm = spec.rsplit(':', 1)
    if src.endswith('.json'):
        import kfseq
        S = kfseq.load(src, joints=joints)
        A = S.anims[nm]
        last = max(A['keys'], key=lambda k: k['t']).get('name')
        return nm, kfseq.frames(S, nm, 60), {'loop': A.get('loop'), 'last_key': last}
    mod = ct.load(src)
    fr = ct.frames_of(mod, nm)
    fr = [{p: (np.asarray(P[p][0]), np.asarray(P[p][1])) for p in P} if isinstance(P, dict) else P for P in fr]
    loops = getattr(mod, 'LOOPS', None)
    return nm, fr, {'loop': (nm in loops) if loops is not None else None, 'last_key': None}


def main(argv):
    if not argv or argv[0] in ('-h', '--help'):
        sys.exit(__doc__)
    base, var, emo, joints, out = argv[0], [], [], None, None
    i = 1
    while i < len(argv):
        a = argv[i]
        if a in ('--variant', '--emote', '--joints', '--json') and i + 1 < len(argv):
            {'--variant': var.append, '--emote': emo.append}.get(a, lambda v: None)(argv[i + 1])
            if a == '--joints': joints = argv[i + 1]
            if a == '--json': out = argv[i + 1]
            i += 2
        else:
            sys.exit(f"unknown argument {a!r}\n" + __doc__)
    meta = {}
    def ld(s):
        n, f, m = load_clip(s, joints)
        if n in meta:                                    # the same clip name from two sources: key it by the spec
            n = s
        meta[n] = m
        return n, f
    rep = check(ld(base), [ld(s) for s in var], [ld(s) for s in emo], meta)
    txt = json.dumps(rep, indent=1)
    if out:
        open(out, 'w').write(txt)
    print(txt)
    print(('IDLE FAMILY: OK' if rep['ok'] else f"IDLE FAMILY: {len(rep['fails'])} FAIL")
          + (f", {len(rep['warnings'])} warning(s)" if rep['warnings'] else ''))
    return 0 if rep['ok'] else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
