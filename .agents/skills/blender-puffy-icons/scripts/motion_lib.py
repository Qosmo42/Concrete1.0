"""Motion for puffy icons (pure Python; baked inside Blender by build.py).

Three layers, all loop-safe (frame cycle+1 == frame 1, every frame baked, no physics):
  1. RECIPES   - function-driven choreography per object type (padlock unlock, ...).
                 Preferred: the motion must tell what the object DOES.
  2. keys      - keyframes + easing (anticipation, overshoot, bounce) for custom stories.
  3. periodic  - sine archetypes (bob, float, swing, ...) for idle/secondary motion only.
"""
import math

AXES = {"x": 0, "y": 1, "z": 2}
PERIODIC = ["bob", "float", "swing", "pendulum_follow", "pulse", "squash", "spin", "wobble", "pop"]
CHANNELS = ["loc_x", "loc_y", "loc_z", "rot_x", "rot_y", "rot_z", "scale", "scale_x", "scale_y", "scale_z", "squash"]


# ---------------------------------------------------------------- easing

def _out_bounce(u):
    n, d = 7.5625, 2.75
    if u < 1 / d:
        return n * u * u
    if u < 2 / d:
        u -= 1.5 / d; return n * u * u + 0.75
    if u < 2.5 / d:
        u -= 2.25 / d; return n * u * u + 0.9375
    u -= 2.625 / d; return n * u * u + 0.984375


_C1 = 1.70158
EASE = {
    "linear": lambda u: u,
    "in": lambda u: u ** 3,                                   # accelerate (falling, gravity)
    "out": lambda u: 1 - (1 - u) ** 3,                         # decelerate (arriving)
    "inout": lambda u: 4 * u ** 3 if u < 0.5 else 1 - (-2 * u + 2) ** 3 / 2,   # smooth move
    "out_back": lambda u: 1 + (_C1 + 1) * (u - 1) ** 3 + _C1 * (u - 1) ** 2,  # overshoot then settle
    "in_back": lambda u: (_C1 + 1) * u ** 3 - _C1 * u ** 2,                     # wind-up (anticipation)
    "out_bounce": _out_bounce,                                                 # lands and bounces
    "out_elastic": lambda u: 0 if u == 0 else 1 if u == 1 else
        2 ** (-10 * u) * math.sin((u * 10 - 0.75) * (2 * math.pi / 3)) + 1,    # springy settle
}


# ---------------------------------------------------------------- recipes (function-driven)

def _k(cycle, pts):
    """pts use time as a FRACTION of the cycle (0..1) -> absolute frames."""
    return [[round(t * cycle), *rest] for t, *rest in pts]


def recipe_padlock_unlock(r, cycle):
    """Locked -> key click -> shackle pulls up -> swings open around the long leg ->
    holds -> swings back -> drops and LOCKS with a clunk (body squashes, shackle rebounds)."""
    lift, swing, sq = r.get("lift", 0.5), r.get("swing_deg", -90), r.get("squash", 0.1)
    out = [
        {"target": r["shackle"], "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.13, 0], [0.17, -0.03 * lift / 0.5, "inout"], [0.28, lift, "out_back"],
            [0.69, lift], [0.78, 0, "in"], [0.825, 0.1 * lift, "out"], [0.875, 0, "in"], [1, 0]])},
        {"target": r["shackle"], "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.28, 0], [0.41, swing, "out_back"], [0.56, swing], [0.69, 0, "inout"], [1, 0]])},
        {"target": r["body"], "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.13, 1], [0.17, 1 - sq * 0.3, "inout"], [0.22, 1 + sq * 0.4, "out"], [0.30, 1, "inout"],
            [0.78, 1], [0.81, 1 - sq, "out"], [0.87, 1 + sq * 0.5, "inout"], [0.93, 1 - sq * 0.15, "inout"],
            [0.98, 1, "inout"], [1, 1]])},
    ]
    if r.get("keyhole"):  # tiny "click" when the key turns, and again when it locks
        out.append({"target": r["keyhole"], "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.06, 0], [0.12, -40, "out_back"], [0.30, -40], [0.40, 0, "inout"], [1, 0]])})
    return out


def recipe_bell_ring(r, cycle):
    """Rest -> wind-up tilt -> rings with a damped swing on the top pivot; the clapper lags
    behind and swings wider (hits the lip); body squashes on the first strike; the
    notification badge pops in on the first strike and shrinks away before the loop."""
    a, sq = r.get("swing_deg", 22), r.get("squash", 0.06)
    swing = [[0, 0], [0.10, 0], [0.16, a * 0.3, "in_back"], [0.24, -a, "inout"], [0.32, a * 0.8, "inout"],
             [0.40, -a * 0.6, "inout"], [0.48, a * 0.4, "inout"], [0.56, -a * 0.2, "inout"],
             [0.64, a * 0.07, "inout"], [0.72, 0, "inout"], [1, 0]]
    out = [{"target": r["bell"], "arch": "keys", "channel": "rot_y", "keys": _k(cycle, swing)},
           {"target": r["bell"], "arch": "keys", "channel": "squash", "keys": _k(cycle, [
               [0, 1], [0.10, 1], [0.16, 1 - sq, "inout"], [0.21, 1 + sq * 0.7, "out"], [0.28, 1, "inout"], [1, 1]])}]
    if r.get("clapper"):  # relative to the bell: opposite and late = lags behind in world space
        lag = r.get("clapper_lag", 0.035)
        k = r.get("clapper_gain", 0.9)
        ck = [[0, 0]] + [[min(t + lag, 0.95), -v * k, *e] for t, v, *e in swing[1:-1]] + [[1, 0]]
        out.append({"target": r["clapper"], "arch": "keys", "channel": "rot_y", "keys": _k(cycle, ck)})
    if r.get("badge"):
        out.append({"target": r["badge"], "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 0.001], [0.22, 0.001], [0.30, 1, "out_back"], [0.40, 1], [0.44, 1.15, "out"], [0.50, 1, "inout"],
            [0.86, 1], [0.95, 0.001, "in_back"], [1, 0.001]])})
    return out


def _land(t, sq):
    """Squash/stretch keys for landing at fraction t (impact -> rebound -> settle)."""
    return [[t, 1], [t + 0.03, 1 - sq, "out"], [t + 0.08, 1 + sq * 0.45, "inout"],
            [t + 0.13, 1 - sq * 0.12, "inout"], [t + 0.18, 1, "inout"]]


def recipe_trophy_win(r, cycle):
    """Rest -> crouch (anticipation) -> jumps up spinning 360 -> lands with squash -> settles. Root part = the base (pivot at its bottom); everything is its child."""
    root, jump, sq, spins = r["trophy"], r.get("jump", 0.45), r.get("squash", 0.14), int(r.get("spins", 1))
    return [
        {"target": root, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.20, 0], [0.34, jump, "out"], [0.48, 0, "in"], [1, 0]])},
        {"target": root, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.21, 0], [0.47, 360 * spins, "inout"], [1, 360 * spins]])},
        {"target": root, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.12, 1], [0.19, 1 - sq, "inout"], [0.24, 1 + sq * 0.7, "out"], [0.32, 1, "inout"]]
            + _land(0.48, sq) + [[1, 1]])},
    ]


def recipe_piggy_coin(r, cycle):
    """A coin pops in above the slot, spins to show it is money, winds up, drops into the slot
    and vanishes inside; the pig squashes on the hit, ears flop, then a happy hop."""
    pig, coin, drop, hop = r["pig"], r["coin"], r.get("drop", 0.75), r.get("hop", 0.14)
    out = [
        {"target": coin, "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 0.001], [0.04, 0.001], [0.14, 1, "out_back"], [0.40, 1], [0.43, 0.001, "in"], [1, 0.001]])},
        {"target": coin, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.10, 0], [0.30, 360, "inout"], [1, 360]])},
        {"target": coin, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.14, 0], [0.22, 0.05, "inout"], [0.30, 0.03, "inout"], [0.34, 0.1, "out"],
            [0.42, -drop, "in"], [0.46, -drop], [0.50, 0, "linear"], [1, 0]])},
        {"target": pig, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.41, 1]] + _land(0.42, 0.1)[1:] + [[0.62, 1], [0.66, 0.92, "inout"], [0.70, 1.06, "out"],
            [0.75, 1, "inout"], [0.79, 1]] + _land(0.79, 0.09)[1:] + [[1, 1]])},
        {"target": pig, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.67, 0], [0.73, hop, "out"], [0.79, 0, "in"], [1, 0]])},
    ]
    for i, ear in enumerate(r.get("ears", [])):
        d = 0.015 * i  # second ear slightly late = organic
        out.append({"target": ear, "arch": "keys", "channel": "rot_x", "keys": _k(cycle, [
            [0, 0], [0.43 + d, 0], [0.48 + d, -20, "out"], [0.54 + d, 11, "inout"], [0.60 + d, -5, "inout"],
            [0.66 + d, 0, "inout"], [0.80 + d, 0], [0.84 + d, -14, "out"], [0.90 + d, 6, "inout"], [0.96, 0, "inout"], [1, 0]])})
    return out


def recipe_battery_charge(r, cycle):
    """Empty -> bars fill bottom to top one by one (pop) -> battery hops when full -> holds ->
    bars drain top to bottom -> empty (loop)."""
    body, bars, jump, sq = r["body"], r["bars"], r.get("jump", 0.14), r.get("squash", 0.1)
    n = len(bars)
    out = []
    for i, bar in enumerate(bars):
        ti = 0.10 + i * 0.09
        to = 0.86 + (n - 1 - i) * 0.03
        out.append({"target": bar, "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 0.001], [ti, 0.001], [ti + 0.07, 1, "out_back"], [to, 1], [to + 0.03, 0.001, "in_back"], [1, 0.001]])})
    tf = 0.10 + n * 0.09 + 0.02
    out.append({"target": body, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
        [0, 0], [tf + 0.05, 0], [tf + 0.12, jump, "out"], [tf + 0.19, 0, "in"], [1, 0]])})
    out.append({"target": body, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
        [0, 1], [tf, 1], [tf + 0.03, 1 - sq * 0.6, "inout"], [tf + 0.07, 1 + sq * 0.5, "out"], [tf + 0.12, 1, "inout"]]
        + _land(tf + 0.19, sq) + [[1, 1]])})
    return out


def recipe_compass_seek(r, cycle):
    """Rest on North -> body lifts & tilts slightly while needle anticipates -> needle whips 360+
    and oscillates with damped magnetic settle onto North -> body lands with squash and micro-click
    at lock -> crown ring swings with follow-through lag."""
    body, needle = r["body"], r["needle"]
    lift = r.get("lift", 0.16)
    tilt = r.get("tilt_deg", 12)
    sq = r.get("squash", 0.09)
    turns = int(r.get("turns", 1))
    end_deg = 360 * turns
    out = [
        # Needle: rest -> wind-up -> rapid full spin + overshoot -> damped magnetic oscillation -> lock
        {"target": needle, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.09, 0], [0.17, -28, "in_back"], [0.42, end_deg + 38, "out"],
            [0.51, end_deg - 24, "inout"], [0.59, end_deg + 14, "inout"],
            [0.66, end_deg - 6, "inout"], [0.72, end_deg + 2.5, "inout"],
            [0.78, end_deg, "inout"], [1, end_deg]])},
        # Body lift & land
        {"target": body, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.13, 0], [0.27, lift, "out"], [0.43, 0, "in"], [1, 0]])},
        # Body gentle rock while seeking
        {"target": body, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.11, 0], [0.23, -tilt, "inout"], [0.37, tilt * 0.75, "inout"],
            [0.48, -tilt * 0.25, "inout"], [0.58, 0, "inout"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.11, 0], [0.25, -tilt * 0.6, "inout"], [0.40, tilt * 0.45, "inout"],
            [0.54, 0, "inout"], [1, 0]])},
        # Body squash: anticipation -> launch stretch -> landing squash -> subtle lock click
        {"target": body, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.08, 1], [0.13, 1 - sq * 0.65, "inout"], [0.18, 1 + sq * 0.55, "out"],
            [0.27, 1, "inout"], [0.43, 1]]
            + _land(0.43, sq)[1:]
            + [[0.75, 1], [0.78, 1 - sq * 0.4, "out"], [0.83, 1 + sq * 0.25, "inout"], [0.88, 1, "inout"], [1, 1]])},
    ]
    if r.get("ring"):  # crown ring lags behind the body tilt (follow-through pendulum)
        rt = r.get("ring_deg", 24)
        out.append({"target": r["ring"], "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.14, 0], [0.27, rt, "inout"], [0.42, -rt * 0.85, "inout"],
            [0.54, rt * 0.45, "inout"], [0.65, -rt * 0.18, "inout"], [0.75, 0, "inout"], [1, 0]])})
        out.append({"target": r["ring"], "arch": "keys", "channel": "rot_x", "keys": _k(cycle, [
            [0, 0], [0.14, 0], [0.28, -rt * 0.35, "inout"], [0.46, rt * 0.45, "out"],
            [0.58, -rt * 0.2, "inout"], [0.70, 0, "inout"], [1, 0]])})
    return out


def recipe_megaphone_blast(r, cycle):
    """Rest -> trigger presses in + horn pulls back (anticipation) -> double announcement blast
    with upward recoil, radial puff expansion, and inner speaker dome pump -> damped settle."""
    body = r["body"]
    recoil = r.get("recoil_deg", 16)
    lift = r.get("lift", 0.12)
    sq = r.get("squash", 0.08)
    out = [
        # Pitch up on blasts (negative rot_y lifts +X horn toward +Z)
        {"target": body, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.09, 0], [0.16, recoil * 0.4, "in_back"], [0.25, -recoil * 0.85, "out_back"],
            [0.36, recoil * 0.22, "inout"], [0.47, -recoil * 1.15, "out_back"],
            [0.62, -recoil * 0.9, "inout"], [0.74, recoil * 0.25, "inout"],
            [0.84, -recoil * 0.08, "inout"], [0.92, 0, "inout"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.16, 0], [0.25, lift * 0.7, "out"], [0.35, 0.02, "in"],
            [0.47, lift, "out"], [0.60, lift * 0.7, "inout"], [0.73, 0, "in"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.10, 0], [0.17, -0.05, "inout"], [0.25, 0.07, "out_back"],
            [0.36, -0.03, "inout"], [0.47, 0.10, "out_back"], [0.62, 0.06, "inout"],
            [0.76, -0.02, "inout"], [0.88, 0, "inout"], [1, 0]])},
        # Radial puff expansion on blasts (along cone cross-section Y & Z) + settle squash
        {"target": body, "arch": "keys", "channel": "scale_y", "keys": _k(cycle, [
            [0, 1], [0.16, 1], [0.23, 1 + sq, "out_back"], [0.33, 0.97, "inout"],
            [0.45, 1 + sq * 1.35, "out_back"], [0.60, 1 + sq * 0.6, "inout"],
            [0.74, 0.96, "inout"], [0.85, 1, "inout"], [1, 1]])},
        {"target": body, "arch": "keys", "channel": "scale_z", "keys": _k(cycle, [
            [0, 1], [0.10, 1], [0.16, 1 - sq * 0.7, "inout"], [0.23, 1 + sq, "out_back"],
            [0.33, 0.97, "inout"], [0.45, 1 + sq * 1.35, "out_back"], [0.60, 1 + sq * 0.6, "inout"],
            [0.74, 1 - sq * 0.8, "out"], [0.82, 1 + sq * 0.35, "inout"], [0.90, 1, "inout"], [1, 1]])},
    ]
    if r.get("trigger"):  # finger squeezes trigger inward before each blast
        press = r.get("press", 0.08)
        out.append({"target": r["trigger"], "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.11, 0], [0.17, -press, "out"], [0.27, -press], [0.33, -press * 0.2, "inout"],
            [0.39, -press * 1.1, "out"], [0.58, -press * 1.1], [0.68, 0, "out_back"], [1, 0]])})
    if r.get("dome"):  # inner speaker dome pulses forward on each blast
        out.append({"target": r["dome"], "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 1], [0.17, 1], [0.24, 1.32, "out_back"], [0.34, 0.95, "inout"],
            [0.46, 1.42, "out_back"], [0.60, 1.15, "inout"], [0.72, 1, "inout"], [1, 1]])})
        out.append({"target": r["dome"], "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.17, 0], [0.24, 0.09, "out_back"], [0.34, 0, "inout"],
            [0.46, 0.12, "out_back"], [0.60, 0.05, "inout"], [0.72, 0, "inout"], [1, 0]])})
    return out


def recipe_toggle_flip(r, cycle):
    """Rest OFF (knob left) -> anticipation -> knob snaps right to ON with body recoil & ON
    indicator pop -> holds ON -> knob snaps back left to OFF with recoil -> settles."""
    body, knob = r["body"], r["knob"]
    travel = r.get("travel", 0.84)
    sq = r.get("squash", 0.08)
    out = [
        {"target": knob, "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.11, 0], [0.16, 0], [0.30, travel, "out"],
            [0.58, travel], [0.63, travel], [0.77, 0, "out"], [1, 0]])},
        # Anticipation compress -> stretch mid-slide -> compress against the hard wall -> settle
        {"target": knob, "arch": "keys", "channel": "scale_x", "keys": _k(cycle, [
            [0, 1], [0.11, 1], [0.16, 0.92, "inout"], [0.23, 1.12, "out"], [0.30, 0.89, "out"],
            [0.36, 1.03, "inout"], [0.42, 1, "inout"],
            [0.58, 1], [0.63, 0.92, "inout"], [0.70, 1.12, "out"], [0.77, 0.89, "out"],
            [0.83, 1.03, "inout"], [0.89, 1, "inout"], [1, 1]])},
        {"target": knob, "arch": "keys", "channel": "scale_z", "keys": _k(cycle, [
            [0, 1], [0.11, 1], [0.16, 1.05, "inout"], [0.23, 0.92, "out"], [0.30, 1.07, "out"],
            [0.36, 0.98, "inout"], [0.42, 1, "inout"],
            [0.58, 1], [0.63, 1.05, "inout"], [0.70, 0.92, "out"], [0.77, 1.07, "out"],
            [0.83, 0.98, "inout"], [0.89, 1, "inout"], [1, 1]])},
        # Housing recoils subtly with the mechanical click
        {"target": body, "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.26, 0], [0.32, 0.075, "out"], [0.40, -0.02, "inout"], [0.47, 0, "inout"],
            [0.72, 0], [0.78, -0.075, "out"], [0.86, 0.02, "inout"], [0.93, 0, "inout"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.14, 0], [0.20, -4, "inout"], [0.32, 7.5, "out"], [0.42, -2, "inout"], [0.50, 0, "inout"],
            [0.60, 0], [0.66, 4, "inout"], [0.78, -7.5, "out"], [0.88, 2, "inout"], [0.95, 0, "inout"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.28, 1], [0.32, 1 - sq, "out"], [0.38, 1 + sq * 0.45, "inout"], [0.45, 1, "inout"],
            [0.74, 1], [0.78, 1 - sq, "out"], [0.84, 1 + sq * 0.45, "inout"], [0.92, 1, "inout"], [1, 1]])},
    ]
    if r.get("ind_on"):
        out.append({"target": r["ind_on"], "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 0.001], [0.27, 0.001], [0.36, 1.0, "out_back"], [0.65, 1.0],
            [0.70, 0.001, "in"], [1, 0.001]])})
    if r.get("ind_off"):
        out.append({"target": r["ind_off"], "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 1.0], [0.18, 1.0], [0.23, 0.001, "in"], [0.73, 0.001],
            [0.82, 1.0, "out_back"], [1, 1.0]])})
    return out


def recipe_plant_grow(r, cycle):
    """Rest as young sprout (readable at frame 0) -> pot squashes with anticipation -> stem shoots
    upward, leaves unfold staggered with overshoot, young center leaf pops up -> gentle breeze sway ->
    smoothly folds back to young sprout for seamless loop."""
    pot, stem, node = r["pot"], r["stem"], r["node"]
    leaf_l, leaf_r = r["leaf_l"], r["leaf_r"]
    rise = r.get("rise", 0.30)
    sq = r.get("squash", 0.10)
    fold = r.get("fold_deg", 32)
    out = [
        # Pot anticipation squash -> pop stretch -> settle -> gentle closing settle
        {"target": pot, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.07, 1], [0.15, 1 - sq, "inout"], [0.23, 1 + sq * 0.75, "out"],
            [0.32, 1 - sq * 0.2, "inout"], [0.40, 1, "inout"],
            [0.74, 1], [0.83, 1 - sq * 0.55, "inout"], [0.91, 1 + sq * 0.2, "inout"],
            [0.97, 1, "inout"], [1, 1]])},
        # Stem grows from young height (0.55) to full height (1.0)
        {"target": stem, "arch": "keys", "channel": "scale_z", "keys": _k(cycle, [
            [0, 0.55], [0.13, 0.55], [0.17, 0.48, "inout"], [0.33, 1.0, "out_back"],
            [0.70, 1.0], [0.86, 0.55, "inout"], [1, 0.55]])},
        {"target": stem, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.34, 0], [0.46, 5.0, "inout"], [0.58, -4.5, "inout"],
            [0.70, 0, "inout"], [1, 0]])},
        # Leaf crown tracks top of stem without distorting child leaves
        {"target": node, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, -rise], [0.13, -rise], [0.17, -rise - 0.04, "inout"], [0.33, 0, "out_back"],
            [0.70, 0], [0.86, -rise, "inout"], [1, -rise]])},
        {"target": node, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.34, 0], [0.46, 6.5, "inout"], [0.58, -6.0, "inout"],
            [0.70, 0, "inout"], [1, 0]])},
        # Left leaf (growing toward -X): +rot_y folds upward toward +Z, 0 unfolds outward
        {"target": leaf_l, "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 0.62], [0.16, 0.62], [0.34, 1.0, "out_back"], [0.70, 1.0],
            [0.85, 0.62, "inout"], [1, 0.62]])},
        {"target": leaf_l, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, fold], [0.16, fold], [0.35, 0, "out_back"], [0.48, -6, "inout"],
            [0.60, 5, "inout"], [0.70, 0, "inout"], [0.85, fold, "inout"], [1, fold]])},
        # Right leaf (growing toward +X): -rot_y folds upward toward +Z, 0 unfolds outward (staggered)
        {"target": leaf_r, "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 0.62], [0.20, 0.62], [0.38, 1.0, "out_back"], [0.72, 1.0],
            [0.87, 0.62, "inout"], [1, 0.62]])},
        {"target": leaf_r, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, -fold], [0.20, -fold], [0.39, 0, "out_back"], [0.50, 6, "inout"],
            [0.62, -5, "inout"], [0.72, 0, "inout"], [0.87, -fold, "inout"], [1, -fold]])},
    ]
    if r.get("bud"):  # young center shoot leaf emerging between the main leaves
        out.append({"target": r["bud"], "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 0.001], [0.25, 0.001], [0.42, 1.0, "out_back"], [0.68, 1.0],
            [0.79, 0.001, "in_back"], [1, 0.001]])})
        out.append({"target": r["bud"], "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, -18], [0.25, -18], [0.43, 0, "out_back"], [0.54, 7, "inout"],
            [0.66, -4, "inout"], [0.79, -18, "in"], [1, -18]])})
    return out


def recipe_mug_stir(r, cycle):
    """Rest -> spoon dips slightly and orbits cleanly 2 full turns around the inside of the mug
    to stir coffee -> mug sways gently with the stir and settles with a soft cozy squash."""
    mug, spoon = r["mug"], r["spoon"]
    turns = int(r.get("turns", 2))
    sway = r.get("sway_deg", 4.5)
    sq = r.get("squash", 0.05)
    end_deg = 360 * turns
    return [
        {"target": spoon, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.09, 0], [0.15, -16, "in_back"], [0.76, end_deg + 14, "inout"],
            [0.86, end_deg, "inout"], [1, end_deg]])},
        {"target": spoon, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.09, 0], [0.16, -0.04, "inout"], [0.74, -0.04],
            [0.84, 0.03, "out"], [0.92, 0, "inout"], [1, 0]])},
        {"target": mug, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.14, 0], [0.30, sway, "inout"], [0.46, -sway, "inout"],
            [0.62, sway * 0.85, "inout"], [0.78, -sway * 0.4, "inout"], [0.90, 0, "inout"], [1, 0]])},
        {"target": mug, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.10, 1], [0.16, 1 - sq, "inout"], [0.24, 1 + sq * 0.5, "out"], [0.34, 1, "inout"],
            [0.78, 1], [0.84, 1 - sq * 0.7, "inout"], [0.91, 1 + sq * 0.3, "inout"], [0.97, 1, "inout"], [1, 1]])},
    ]


def recipe_dice_toss(r, cycle):
    """Rest -> crouch anticipation -> tossed high spinning 360 on X and Z simultaneously ->
    lands with double bounce and squash -> settles cleanly."""
    die = r["die"]
    jump = r.get("jump", 0.62)
    sq = r.get("squash", 0.14)
    return [
        {"target": die, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.36, jump, "out"], [0.54, 0, "in"],
            [0.62, jump * 0.22, "out"], [0.70, 0, "in"], [1, 0]])},
        {"target": die, "arch": "keys", "channel": "rot_x", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.54, 360, "inout"], [0.62, 372, "out"],
            [0.70, 360, "inout"], [1, 360]])},
        {"target": die, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.54, 360, "inout"], [1, 360]])},
        {"target": die, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.10, 1], [0.17, 1 - sq, "inout"], [0.22, 1 + sq * 0.7, "out"], [0.30, 1, "inout"],
            [0.54, 1], [0.57, 1 - sq, "out"], [0.62, 1 + sq * 0.45, "inout"],
            [0.70, 1], [0.73, 1 - sq * 0.5, "out"], [0.79, 1 + sq * 0.2, "inout"],
            [0.86, 1, "inout"], [1, 1]])},
    ]


def recipe_headphones_groove(r, cycle):
    """Rest -> two rhythmic bass beats: earcups pump outward/inward on the beat while the
    headband rocks left-right and does a joyful mini-hop on beat 2 -> settles cleanly."""
    band, ear_l, ear_r = r["band"], r["ear_l"], r["ear_r"]
    rock = r.get("rock_deg", 12)
    pump = r.get("pump", 0.055)
    hop = r.get("hop", 0.14)
    sq = r.get("squash", 0.08)
    return [
        # Headband rock + mini-hop on beat 2
        {"target": band, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.09, 0], [0.16, -rock * 0.4, "in_back"], [0.27, rock, "out_back"],
            [0.42, -rock * 1.1, "inout"], [0.58, rock * 0.7, "inout"],
            [0.72, -rock * 0.25, "inout"], [0.84, 0, "inout"], [1, 0]])},
        {"target": band, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.20, 0], [0.27, hop * 0.45, "out"], [0.34, 0, "in"],
            [0.45, 0], [0.54, hop, "out"], [0.64, 0, "in"], [1, 0]])},
        {"target": band, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.12, 1], [0.19, 1 - sq * 0.8, "inout"], [0.25, 1 + sq * 0.6, "out"],
            [0.34, 1 - sq * 0.7, "out"], [0.43, 1 - sq * 0.9, "inout"], [0.50, 1 + sq * 0.7, "out"],
            [0.64, 1]] + _land(0.64, sq)[1:] + [[1, 1]])},
        # Earcups pump out/in with bass thump
        {"target": ear_l, "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.25, -pump, "out_back"], [0.35, pump * 0.35, "inout"],
            [0.44, 0, "inout"], [0.52, -pump * 1.25, "out_back"], [0.64, pump * 0.4, "inout"],
            [0.76, 0, "inout"], [1, 0]])},
        {"target": ear_r, "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.25, pump, "out_back"], [0.35, -pump * 0.35, "inout"],
            [0.44, 0, "inout"], [0.52, pump * 1.25, "out_back"], [0.64, -pump * 0.4, "inout"],
            [0.76, 0, "inout"], [1, 0]])},
        {"target": ear_l, "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 1], [0.18, 1], [0.25, 1.09, "out_back"], [0.35, 0.96, "inout"],
            [0.44, 1, "inout"], [0.52, 1.12, "out_back"], [0.65, 0.95, "inout"],
            [0.76, 1, "inout"], [1, 1]])},
        {"target": ear_r, "arch": "keys", "channel": "scale", "keys": _k(cycle, [
            [0, 1], [0.18, 1], [0.25, 1.09, "out_back"], [0.35, 0.96, "inout"],
            [0.44, 1, "inout"], [0.52, 1.12, "out_back"], [0.65, 0.95, "inout"],
            [0.76, 1, "inout"], [1, 1]])},
    ]


def recipe_dumbbell_press(r, cycle):
    """Rest on ground -> heavy crouch anticipation -> 2 weighted press lifts with slight human
    tilt -> heavy drop landing with bounce squash -> settles."""
    bar = r["bar"]
    lift = r.get("lift", 0.42)
    tilt = r.get("tilt_deg", 7)
    sq = r.get("squash", 0.10)
    return [
        {"target": bar, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.15, 0], [0.30, lift * 0.85, "out_back"], [0.42, lift * 0.25, "inout"],
            [0.57, lift, "out_back"], [0.66, lift], [0.75, 0, "in"],
            [0.80, lift * 0.08, "out"], [0.85, 0, "in"], [1, 0]])},
        {"target": bar, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.15, 0], [0.30, -tilt, "inout"], [0.42, tilt * 0.5, "inout"],
            [0.57, tilt, "inout"], [0.66, tilt * 0.6, "inout"], [0.75, 0, "in"], [1, 0]])},
        {"target": bar, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.08, 1], [0.14, 1 - sq * 0.8, "inout"], [0.20, 1 + sq * 0.5, "out"], [0.28, 1, "inout"],
            [0.75, 1], [0.78, 1 - sq, "out"], [0.83, 1 + sq * 0.45, "inout"],
            [0.88, 1 - sq * 0.25, "inout"], [0.94, 1, "inout"], [1, 1]])},
    ]


def recipe_key_turn(r, cycle):
    """Rest -> slight pullback -> pushes forward into lock -> crisp 180 deg turn (click hold) ->
    completes 360 turn -> pulls cleanly back to rest."""
    key = r["key"]
    push = r.get("push", 0.26)
    sq = r.get("squash", 0.06)
    return [
        {"target": key, "arch": "keys", "channel": "loc_x", "keys": _k(cycle, [
            [0, 0], [0.08, 0], [0.14, -0.07, "in_back"], [0.24, push, "out_back"],
            [0.74, push], [0.86, 0, "inout"], [1, 0]])},
        {"target": key, "arch": "keys", "channel": "rot_x", "keys": _k(cycle, [
            [0, 0], [0.26, 0], [0.41, 180, "out_back"], [0.56, 180],
            [0.71, 360, "out_back"], [1, 360]])},
        {"target": key, "arch": "keys", "channel": "scale_x", "keys": _k(cycle, [
            [0, 1], [0.22, 1], [0.25, 1 - sq, "out"], [0.30, 1, "inout"],
            [0.40, 1], [0.43, 1 + sq * 0.6, "out"], [0.48, 1, "inout"],
            [0.70, 1], [0.73, 1 + sq * 0.6, "out"], [0.78, 1, "inout"], [1, 1]])},
    ]


def recipe_mic_broadcast(r, cycle):
    """Rest -> REC button clicks in -> capsule tilts/nods smoothly on the U-yoke hinge while
    pulsing with spoken rhythm (2 phrases) -> settles upright cleanly."""
    stand, head = r["stand"], r["head"]
    nod = r.get("nod_deg", 14)
    sq = r.get("squash", 0.06)
    out = [
        {"target": head, "arch": "keys", "channel": "rot_x", "keys": _k(cycle, [
            [0, 0], [0.10, 0], [0.17, nod * 0.5, "in_back"], [0.28, -nod, "out_back"],
            [0.42, nod * 0.65, "inout"], [0.56, -nod * 0.85, "out_back"],
            [0.72, nod * 0.25, "inout"], [0.84, 0, "inout"], [1, 0]])},
        {"target": head, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.18, 1], [0.25, 1 + sq, "out_back"], [0.33, 1 - sq * 0.5, "inout"],
            [0.41, 1 + sq * 0.8, "out_back"], [0.50, 1 - sq * 0.5, "inout"],
            [0.58, 1 + sq * 1.1, "out_back"], [0.68, 1 - sq * 0.3, "inout"],
            [0.78, 1, "inout"], [1, 1]])},
        {"target": stand, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.11, 1], [0.16, 1 - sq * 0.6, "inout"], [0.23, 1 + sq * 0.3, "out"],
            [0.32, 1, "inout"], [0.78, 1], [0.84, 1 - sq * 0.4, "inout"], [0.92, 1, "inout"], [1, 1]])},
    ]
    if r.get("btn"):
        out.append({"target": r["btn"], "arch": "keys", "channel": "loc_y", "keys": _k(cycle, [
            [0, 0], [0.08, 0], [0.13, 0.035, "out"], [0.19, 0, "out_back"], [1, 0]])})
    return out


def recipe_wallet_pay(r, cycle):
    """Rest closed -> clasp lifts slightly & wallet squashes -> two banknotes fan out upward
    staggered -> hold clearly -> bills slide back inside -> clasp clicks shut with squash."""
    wallet, bill1, bill2 = r["wallet"], r["bill1"], r["bill2"]
    rise = r.get("rise", 0.34)
    sq = r.get("squash", 0.08)
    out = [
        {"target": wallet, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.08, 1], [0.15, 1 - sq, "inout"], [0.23, 1 + sq * 0.65, "out"],
            [0.32, 1, "inout"], [0.76, 1], [0.82, 1 - sq * 0.8, "out"],
            [0.89, 1 + sq * 0.35, "inout"], [0.96, 1, "inout"], [1, 1]])},
        {"target": wallet, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.15, 0], [0.28, -5, "inout"], [0.58, -5], [0.78, 3, "inout"], [0.90, 0, "inout"], [1, 0]])},
        {"target": bill1, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.16, 0], [0.33, rise, "out_back"], [0.64, rise], [0.78, 0, "in"], [1, 0]])},
        {"target": bill1, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.16, 0], [0.34, -10, "out_back"], [0.64, -10], [0.78, 0, "inout"], [1, 0]])},
        {"target": bill2, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.21, 0], [0.38, rise * 1.18, "out_back"], [0.66, rise * 1.18], [0.80, 0, "in"], [1, 0]])},
        {"target": bill2, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.21, 0], [0.39, 9, "out_back"], [0.66, 9], [0.80, 0, "inout"], [1, 0]])},
    ]
    if r.get("clasp"):
        out.append({"target": r["clasp"], "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.10, 0], [0.20, 36, "out_back"], [0.72, 36], [0.82, 0, "in"], [1, 0]])})
    return out


def recipe_grad_toss(r, cycle):
    """Rest -> crouch anticipation -> joyous graduation toss upward with lively tilt & 360 spin ->
    tassel swings wide outward and stays clamped inward (never clips cap/board) -> lands & settles."""
    cap, tassel = r["cap"], r["tassel"]
    jump = r.get("jump", 0.48)
    sq = r.get("squash", 0.11)
    sw = r.get("swing_deg", 36)
    sw_in = r.get("swing_in_deg", 10)  # asymmetric inward clamp so tassel never clips the cap
    return [
        {"target": cap, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.36, jump, "out"], [0.54, 0, "in"], [1, 0]])},
        {"target": cap, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.30, -14, "out"], [0.46, 10, "inout"], [0.54, 0, "in"], [1, 0]])},
        {"target": cap, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.19, 0], [0.53, 360, "inout"], [1, 360]])},
        {"target": cap, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.10, 1], [0.17, 1 - sq, "inout"], [0.23, 1 + sq * 0.65, "out"], [0.32, 1, "inout"]]
            + _land(0.54, sq) + [[1, 1]])},
        {"target": tassel, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.28, -sw * 0.9, "out"], [0.42, sw_in, "inout"],
            [0.56, -sw * 0.75, "inout"], [0.68, sw_in * 0.65, "inout"],
            [0.79, -sw * 0.25, "inout"], [0.89, sw_in * 0.2, "inout"], [0.96, 0, "inout"], [1, 0]])},
    ]


def recipe_microscope_focus(r, cycle):
    """Rest -> focus knob turns to raise stage toward objective lens -> fine-focus back-and-forth
    adjustment -> locks in sharp focus (gentle nod) -> returns cleanly to rest."""
    base, stage, knob = r["base"], r["stage"], r["knob"]
    travel = r.get("travel", 0.16)
    sq = r.get("squash", 0.05)
    out = [
        {"target": knob, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.09, 0], [0.34, 240, "inout"], [0.45, 195, "inout"],
            [0.56, 220, "out_back"], [0.72, 220], [0.90, 0, "inout"], [1, 0]])},
        {"target": stage, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.09, 0], [0.34, travel, "inout"], [0.45, travel * 0.72, "inout"],
            [0.56, travel * 0.88, "out_back"], [0.72, travel * 0.88], [0.90, 0, "inout"], [1, 0]])},
        {"target": base, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.54, 1], [0.58, 1 - sq, "out"], [0.64, 1 + sq * 0.45, "inout"],
            [0.71, 1, "inout"], [1, 1]])},
    ]
    if r.get("head"):
        out.append({"target": r["head"], "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.12, 0], [0.34, 5, "inout"], [0.56, 2, "inout"],
            [0.72, 2], [0.90, 0, "inout"], [1, 0]])})
    return out


def recipe_parcel_unbox(r, cycle):
    """Rest sealed -> crouch anticipation -> box hops while hinged flaps swing wide open (~115 deg) ->
    holds open showing hollow interior -> flaps fold shut staggered (left then right) -> clunk settle."""
    box, flap_l, flap_r = r["box"], r["flap_l"], r["flap_r"]
    open_deg = r.get("open_deg", 112)
    hop = r.get("hop", 0.18)
    sq = r.get("squash", 0.09)
    return [
        {"target": box, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.16, 0], [0.27, hop, "out"], [0.38, 0, "in"], [1, 0]])},
        {"target": box, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.08, 1], [0.15, 1 - sq * 0.8, "inout"], [0.21, 1 + sq * 0.6, "out"],
            [0.28, 1, "inout"], [0.38, 1]] + _land(0.38, sq)[1:]
            + [[0.76, 1], [0.80, 1 - sq * 0.6, "out"], [0.87, 1 + sq * 0.25, "inout"], [0.94, 1, "inout"], [1, 1]])},
        {"target": flap_l, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.17, 0], [0.34, -open_deg, "out_back"], [0.62, -open_deg],
            [0.76, 0, "in"], [0.80, -8, "out"], [0.84, 0, "in"], [1, 0]])},
        {"target": flap_r, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.19, 0], [0.36, open_deg, "out_back"], [0.66, open_deg],
            [0.80, 0, "in"], [0.84, 8, "out"], [0.88, 0, "in"], [1, 0]])},
    ]


def recipe_controller_play(r, cycle):
    """Rest -> eager lift & gameplay lean -> left thumbstick steers smoothly while ABXY buttons
    and shoulder triggers click in a lively combo -> playful tilt-pop -> settle cleanly to rest."""
    body = r["body"]
    lift = r.get("lift", 0.16)
    tilt = r.get("tilt_deg", 11)
    sq = r.get("squash", 0.08)
    press = r.get("press", 0.042)
    stick_deg = r.get("stick_deg", 24)
    out = [
        {"target": body, "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.11, 0], [0.22, lift, "out"], [0.38, lift * 0.72, "inout"],
            [0.54, lift * 1.15, "out"], [0.68, lift * 0.65, "inout"], [0.80, 0, "in"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "rot_y", "keys": _k(cycle, [
            [0, 0], [0.10, 0], [0.24, -tilt, "inout"], [0.42, tilt * 0.9, "inout"],
            [0.58, -tilt * 0.65, "inout"], [0.74, tilt * 0.3, "inout"], [0.86, 0, "inout"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "rot_x", "keys": _k(cycle, [
            [0, 0], [0.10, 0], [0.20, -5, "inout"], [0.52, 6, "inout"],
            [0.72, -3, "inout"], [0.84, 0, "inout"], [1, 0]])},
        {"target": body, "arch": "keys", "channel": "squash", "keys": _k(cycle, [
            [0, 1], [0.06, 1], [0.11, 1 - sq * 0.7, "inout"], [0.17, 1 + sq * 0.55, "out"],
            [0.26, 1, "inout"], [0.80, 1]] + _land(0.80, sq)[1:] + [[1, 1]])},
    ]
    if r.get("stick_l"):
        sl = r["stick_l"]
        out.append({"target": sl, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.14, 0], [0.26, stick_deg, "inout"], [0.42, -stick_deg, "inout"],
            [0.58, stick_deg * 0.8, "inout"], [0.72, 0, "inout"], [1, 0]])})
        out.append({"target": sl, "arch": "keys", "channel": "rot_x", "keys": _k(cycle, [
            [0, 0], [0.18, 0], [0.34, stick_deg * 0.85, "inout"], [0.50, -stick_deg * 0.75, "inout"],
            [0.68, 0, "inout"], [1, 0]])})
    if r.get("stick_r"):
        sr = r["stick_r"]
        out.append({"target": sr, "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.24, 0], [0.38, -stick_deg * 0.85, "inout"], [0.56, stick_deg * 0.7, "inout"],
            [0.72, 0, "inout"], [1, 0]])})
    # Staggered tactile button presses along local +Y (inward into gamepad front face)
    btn_timings = [
        ("btn_a", [(0.18, 0.28), (0.50, 0.60)]),
        ("btn_b", [(0.28, 0.38)]),
        ("btn_x", [(0.39, 0.49)]),
        ("btn_y", [(0.56, 0.67)]),
    ]
    for key, windows in btn_timings:
        if r.get(key):
            ks = [[0, 0]]
            for t0, t1 in windows:
                tm = (t0 + t1) / 2
                ks += [[t0, 0], [tm, press, "out"], [t1, 0, "out_back"]]
            ks.append([1, 0])
            out.append({"target": r[key], "arch": "keys", "channel": "loc_y", "keys": _k(cycle, ks)})
    if r.get("bump_l"):
        out.append({"target": r["bump_l"], "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.22, 0], [0.27, -0.04, "out"], [0.34, 0, "out_back"], [1, 0]])})
    if r.get("bump_r"):
        out.append({"target": r["bump_r"], "arch": "keys", "channel": "loc_z", "keys": _k(cycle, [
            [0, 0], [0.46, 0], [0.51, -0.04, "out"], [0.58, 0, "out_back"], [1, 0]])})
    if r.get("dpad"):
        out.append({"target": r["dpad"], "arch": "keys", "channel": "rot_z", "keys": _k(cycle, [
            [0, 0], [0.20, 0], [0.26, 9, "out"], [0.34, -9, "inout"], [0.42, 0, "inout"], [1, 0]])})
    return out


RECIPES = {"padlock_unlock": recipe_padlock_unlock, "bell_ring": recipe_bell_ring,
           "trophy_win": recipe_trophy_win, "piggy_coin": recipe_piggy_coin,
           "battery_charge": recipe_battery_charge, "compass_seek": recipe_compass_seek,
           "megaphone_blast": recipe_megaphone_blast, "toggle_flip": recipe_toggle_flip,
           "plant_grow": recipe_plant_grow, "mug_stir": recipe_mug_stir,
           "dice_toss": recipe_dice_toss, "headphones_groove": recipe_headphones_groove,
           "dumbbell_press": recipe_dumbbell_press, "key_turn": recipe_key_turn,
           "mic_broadcast": recipe_mic_broadcast, "wallet_pay": recipe_wallet_pay,
           "grad_toss": recipe_grad_toss, "microscope_focus": recipe_microscope_focus,
           "parcel_unbox": recipe_parcel_unbox, "controller_play": recipe_controller_play}


def expand(motions, cycle):
    """Replace {"recipe": ...} entries by their concrete motion list."""
    out = []
    for m in motions:
        if "recipe" in m:
            if m["recipe"] not in RECIPES:
                raise ValueError(f"unknown recipe '{m['recipe']}' (have {sorted(RECIPES)})")
            out += RECIPES[m["recipe"]](m, cycle)
        else:
            out.append(m)
    return out


# ---------------------------------------------------------------- evaluation

def _keys_value(m, t):
    ks = m["keys"]
    for i in range(len(ks) - 1):
        t0, v0 = ks[i][0], ks[i][1]
        t1, v1 = ks[i + 1][0], ks[i + 1][1]
        if t0 <= t <= t1:
            if t1 == t0:
                return v1
            ease = EASE[ks[i + 1][2] if len(ks[i + 1]) > 2 else "inout"]
            return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0))
    return ks[-1][1]


def _apply_channel(ch, v, loc, rot, scl):
    if ch.startswith("loc_"):
        loc[AXES[ch[-1]]] += v
    elif ch.startswith("rot_"):
        rot[AXES[ch[-1]]] += v
    elif ch == "scale":
        scl[0] *= v; scl[1] *= v; scl[2] *= v
    elif ch.startswith("scale_"):
        scl[AXES[ch[-1]]] *= v
    elif ch == "squash":  # volume preserving: v = Z scale
        sxy = 1 / math.sqrt(v)
        scl[0] *= sxy; scl[1] *= sxy; scl[2] *= v


def evaluate(m, f, loc, rot, scl, cycle):
    """Accumulate one motion entry at frame f into loc/rot(deg)/scl lists."""
    a = m["arch"]
    if a == "keys":
        t = (f - 1 - m.get("delay", 0)) % cycle
        _apply_channel(m["channel"], _keys_value(m, t), loc, rot, scl)
        return
    ph = (f - 1 - m.get("delay", 0)) / m["period"]
    s = math.sin(2 * math.pi * ph)
    ax = AXES[m.get("axis", {"swing": "y", "pendulum_follow": "y"}.get(a, "z"))]
    if a == "bob":
        loc[ax] += m["amp"] * s
    elif a == "float":
        loc[ax] += m["amp"] * s
        tilt = m.get("tilt_deg", 3.0)
        rot[1] += tilt * math.sin(2 * math.pi * ph + math.pi / 2)
        rot[0] += tilt * 0.5 * math.sin(2 * math.pi * ph + math.pi)
    elif a in ("swing", "pendulum_follow"):
        rot[ax] += m["amp_deg"] * s
    elif a == "pulse":
        k = 1 + m["amp"] * s
        scl[0] *= k; scl[1] *= k; scl[2] *= k
    elif a == "squash":
        _apply_channel("squash", 1 + m["amp"] * s, loc, rot, scl)
    elif a == "pop":
        w = max(min(m.get("width", 0.35), 1.0), 0.05)
        x = ph % 1.0
        g = 1 + m["amp"] * (math.sin(math.pi * x / w) ** 2 if x < w else 0.0)
        scl[0] *= g; scl[1] *= g; scl[2] *= g
    elif a == "spin":
        rot[ax] += 360.0 * m.get("turns", 1) * ph
    elif a == "wobble":
        rot[0] += m["amp_deg"] * s
        rot[1] += m["amp_deg"] * math.cos(2 * math.pi * ph)
    else:
        raise ValueError(f"unknown motion arch '{a}'")


def validate(motions, cycle):
    errs = []
    for m in motions:
        a = m.get("arch")
        tgt = m.get("target", "?")
        if a == "keys":
            ks = m.get("keys", [])
            if m.get("channel") not in CHANNELS:
                errs.append(f"{tgt}: channel {m.get('channel')} not in {CHANNELS}")
            if len(ks) < 2 or ks[0][0] != 0 or ks[-1][0] != cycle:
                errs.append(f"{tgt}:{m.get('channel')} keys must start at 0 and end at {cycle}")
            else:
                d = abs(ks[0][1] - ks[-1][1])
                if str(m.get("channel")).startswith("rot_"):
                    d = abs(d - 360 * round(d / 360))  # full turns are seamless
                if d > 1e-9:
                    errs.append(f"{tgt}:{m.get('channel')} first and last key values differ (loop pop)")
            if any(ks[i][0] > ks[i + 1][0] for i in range(len(ks) - 1)):
                errs.append(f"{tgt}:{m.get('channel')} keys not in time order")
            for k in ks:
                if len(k) > 2 and k[2] not in EASE:
                    errs.append(f"{tgt}: unknown ease {k[2]} (have {sorted(EASE)})")
            continue
        if a not in PERIODIC:
            errs.append(f"{tgt}: unknown arch {a}")
            continue
        p = m.get("period", cycle)
        m["period"] = p
        if cycle % p:
            errs.append(f"{tgt}:{a} period {p} does not divide {cycle}")
        if a == "spin" and float(m.get("turns", 1)) != int(m.get("turns", 1)):
            errs.append(f"{tgt}: spin turns must be integer")
    return errs


def bake(rigs, motions, cycle):
    """rigs: {part_name: empty}. Bakes frames 1..cycle+1. Returns loop error (max abs diff)."""
    by_target = {}
    for m in motions:
        if m["target"] not in rigs:
            raise ValueError(f"motion target '{m['target']}' is not a part")
        by_target.setdefault(m["target"], []).append(m)
    loop_err = 0.0
    for name, ms in by_target.items():
        rig = rigs[name]
        base_l = list(rig.location)
        base_r = [math.degrees(v) for v in rig.rotation_euler]
        base_s = list(rig.scale)
        samples = {}
        for f in range(1, cycle + 2):
            loc, rot, scl = base_l[:], base_r[:], base_s[:]
            for m in ms:
                evaluate(m, f, loc, rot, scl, cycle)
            samples[f] = (loc, rot, scl)
            rig.location = loc
            rig.rotation_euler = [math.radians(v) for v in rot]
            rig.scale = scl
            for path in ("location", "rotation_euler", "scale"):
                rig.keyframe_insert(path, frame=f)
        a, b = samples[1], samples[cycle + 1]
        diffs = [abs(x - y) for u, v in zip(a, b) for x, y in zip(u, v)]
        diffs = [d for d in diffs if abs(d - 360 * round(d / 360)) > 1e-6]  # full turns are seamless
        loop_err = max(loop_err, max(diffs, default=0.0))
        ad = rig.animation_data
        if ad and ad.action:
            _linear(ad.action)
    return loop_err


def _linear(action):
    curves = getattr(action, "fcurves", None)
    if curves is None:  # Blender 5 layered actions
        curves = [fc for layer in action.layers for strip in layer.strips
                  for bag in strip.channelbags for fc in bag.fcurves]
    for fc in curves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
