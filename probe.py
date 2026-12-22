"""Infer a black-box tool's contract (a Mealy machine) from probes only.

Learner: blue-fringe state merging (RPNI-style) over a prefix tree of probe traces.
Strategies for choosing the next probe: random vs. query-by-committee disagreement.
"""
import random

# ---------- sandboxed black boxes -------------------------------------------
class Tool:
    """Hidden Mealy machine. The learner may only call run(); it is reset per probe."""
    def __init__(self, name, table, start=0):
        self.name, self.table, self.start = name, table, start
        self.alphabet = sorted({a for s in table.values() for a in s})
        self.calls = 0  # probes (words) sent

    def run(self, word):
        self.calls += 1
        s, out = self.start, []
        for a in word:
            o, s = self.table[s][a]
            out.append(o)
        return tuple(out)

def file_tool():
    C, R, W, D = range(4)
    t = {C: {"open_r": ("ok", R), "open_w": ("ok", W), "read": ("err_closed", C),
             "write": ("err_closed", C), "flush": ("err_closed", C), "close": ("err_closed", C)},
         R: {"open_r": ("err_busy", R), "open_w": ("err_busy", R), "read": ("data", R),
             "write": ("err_mode", R), "flush": ("ok", R), "close": ("ok", C)},
         W: {"open_r": ("err_busy", W), "open_w": ("err_busy", W), "read": ("err_mode", W),
             "write": ("ok", D), "flush": ("ok", W), "close": ("ok", C)},
         D: {"open_r": ("err_busy", D), "open_w": ("err_busy", D), "read": ("err_mode", D),
             "write": ("ok", D), "flush": ("ok", W), "close": ("ok_flushed", C)}}
    return Tool("file_handle", t)

def login_tool():  # 3 bad passwords lock the account until admin_reset
    # states: 0,1,2 = failures so far, 3 = locked, 4 = logged in
    t = {}
    for f in range(3):
        nxt = f + 1 if f < 2 else 3
        t[f] = {"good": ("welcome", 4), "bad": ("denied" if f < 2 else "locked", nxt),
                "logout": ("err", f), "query": ("err_auth", f), "admin_reset": ("ok", 0)}
    t[3] = {"good": ("locked", 3), "bad": ("locked", 3), "logout": ("err", 3),
            "query": ("err_auth", 3), "admin_reset": ("ok", 0)}
    t[4] = {"good": ("already", 4), "bad": ("already", 4), "logout": ("bye", 0),
            "query": ("rows", 4), "admin_reset": ("ok", 4)}
    return Tool("login_lockout", t)

def stack_tool(cap=6):  # bounded stack; outputs never reveal depth directly
    t = {}
    for d in range(cap + 1):
        t[d] = {"push": ("ok", d + 1) if d < cap else ("err_full", d),
                "pop": ("ok", d - 1) if d > 0 else ("err_empty", d),
                "peek": ("val", d) if d > 0 else ("err_empty", d),
                "clear": ("ok", 0)}
    return Tool("bounded_stack6", t)

TOOLS = {"file_handle": file_tool, "login_lockout": login_tool, "bounded_stack6": stack_tool}

# ---------- learner ----------------------------------------------------------
def learn(traces, alphabet, rng=None):
    """traces: {word: outputs}. Returns hyp {state: {a: (out, next)}}, start=0.
    rng=None -> canonical (lowest id) blue order; else random blue order."""
    trans, n = {0: {}}, 1
    for w, outs in traces.items():
        s = 0
        for a, o in zip(w, outs):
            if a not in trans[s]:
                trans[s][a] = (o, n); trans[n] = {}; n += 1
            s = trans[s][a][1]
    red = [0]

    def fold(t, r, b):  # fold b's subtree into r; False on output conflict
        for a, (ob, tb) in list(t[b].items()):
            if a in t[r]:
                orr, tr = t[r][a]
                if orr != ob or (tr != tb and not fold(t, tr, tb)):
                    return False
            else:
                t[r][a] = (ob, tb)
        return True

    while True:
        rs = set(red)
        blue = [(s, a, tg) for r in red for a, (_, tg) in trans[r].items()
                for s in [r] if tg not in rs]
        if not blue:
            break
        p, a, b = rng.choice(blue) if rng else min(blue, key=lambda x: x[2])
        for r in red:
            cand = {k: dict(v) for k, v in trans.items()}
            cand[p][a] = (cand[p][a][0], r)
            if fold(cand, r, b):
                trans = cand; break
        else:
            red.append(b)
    keep = {s: {a: (o, t) for a, (o, t) in trans[s].items()} for s in red}
    return keep

def predict(h, word):
    s, out = 0, []
    for a in word:
        if a not in h[s]:
            out.append("?"); break
        o, s = h[s][a]; out.append(o)
    return tuple(out)

def equivalent(h, tool, depth_cap=60):
    """Exact check: h defined and agrees with tool on every reachable product state."""
    seen, todo = {(0, tool.start)}, [(0, tool.start)]
    while todo:
        s, t = todo.pop()
        for a in tool.alphabet:
            if a not in h[s]:
                return False
            o, s2 = h[s][a]; ot, t2 = tool.table[t][a]
            if o != ot:
                return False
            if (s2, t2) not in seen:
                seen.add((s2, t2)); todo.append((s2, t2))
    return True

# ---------- probing strategies ----------------------------------------------
def rand_word(rng, alphabet, maxlen):
    return tuple(rng.choice(alphabet) for _ in range(rng.randint(1, maxlen)))

def pick_random(ctx):
    return [rand_word(ctx.rng, ctx.tool.alphabet, ctx.maxlen) for _ in range(ctx.batch)]

def pick_disagree(ctx):
    rng, tool = ctx.rng, ctx.tool
    com = [learn(ctx.traces, tool.alphabet, random.Random(rng.random())) for _ in range(ctx.committee)]
    cands = {rand_word(rng, tool.alphabet, ctx.maxlen) for _ in range(ctx.pool)}
    cands = sorted(w for w in cands if w not in ctx.prefixes)
    score = lambda w: len({predict(h, w) for h in com})
    rng.shuffle(cands); cands.sort(key=score, reverse=True)
    return cands[:ctx.batch]

def pick_conformance(ctx):
    """W-method words (one extra state tolerated) from the current hypothesis; committee disagreement
    while the hypothesis is incomplete or its suite is exhausted."""
    from conformance import complete, w_suite
    h = ctx.hyp
    if h is not None and complete(h, ctx.tool.alphabet):
        words = [w for w in w_suite(h, ctx.tool.alphabet, 1) if w not in ctx.prefixes]
        if words:
            return words[:ctx.batch]
    return pick_disagree(ctx)

# the first pick on an empty trace set is always random (nothing to learn from yet)
STRATEGIES = {"random": pick_random, "disagree": pick_disagree, "conformance": pick_conformance}

class _Ctx:
    def __init__(self, **kw): self.__dict__.update(kw)

def run_strategy(tool, strategy, budget, seed, maxlen=12, batch=3, committee=5, pool=300, info=None):
    """Returns per-probe-count curve: list of (probes, exact, heldout_word_acc).
    info (dict, optional) receives first_cex: probe count at which the previous hypothesis,
    defined on a probe word, first predicted its output wrongly (None if never)."""
    rng = random.Random(seed)
    held = [rand_word(random.Random(10_000 + i), tool.alphabet, maxlen) for i in range(300)]
    truth = {w: tool.run(w) for w in held}; tool.calls = 0
    traces, prefixes, curve, h = {}, set(), [], None
    if info is not None: info["first_cex"] = None
    def ask(w):
        out = tool.run(w)
        if info is not None and info["first_cex"] is None and h is not None:
            p = predict(h, w)
            if "?" not in p and p != out: info["first_cex"] = tool.calls
        traces[w] = out
        for i in range(1, len(w) + 1): prefixes.add(w[:i])
    ctx = _Ctx(tool=tool, rng=rng, traces=traces, prefixes=prefixes, maxlen=maxlen,
               batch=batch, committee=committee, pool=pool, hyp=None)
    while tool.calls < budget:
        picks = pick_random(ctx) if not traces else STRATEGIES[strategy](ctx)
        for w in picks:
            if w not in traces: ask(w)
        h = ctx.hyp = learn(traces, tool.alphabet)
        acc = sum(predict(h, w) == truth[w] for w in held) / len(held)
        curve.append((tool.calls, equivalent(h, tool), acc))
    return curve
