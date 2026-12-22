"""W-method conformance probes from a learned Mealy hypothesis, plus a hidden-machine mutation suite."""
import random
from probe import Tool

SINK = -1

def _step(h, s, a):  # partial hypotheses: missing transition -> output "?" into a sink
    return h[s][a] if s != SINK and a in h[s] else ("?", SINK)

def complete(h, alphabet):
    """True if every state reachable in h defines every input."""
    seen, todo = {0}, [0]
    while todo:
        s = todo.pop()
        for a in alphabet:
            if a not in h[s]:
                return False
            t = h[s][a][1]
            if t not in seen:
                seen.add(t); todo.append(t)
    return True

def state_cover(h, alphabet):
    """{state: shortest access word} by BFS from the start state (state 0)."""
    acc, todo = {0: ()}, [0]
    for s in todo:
        for a in alphabet:
            if a in h[s] and h[s][a][1] not in acc:
                acc[h[s][a][1]] = acc[s] + (a,); todo.append(h[s][a][1])
    return acc

def transition_cover(h, alphabet):
    """Access word of every defined transition: state cover extended by one input."""
    return {acc + (a,) for s, acc in state_cover(h, alphabet).items() for a in alphabet if a in h[s]}

def char_set(h, alphabet):
    """Characterising set W by partition refinement: for every pair of reachable states that
    are inequivalent, one distinguishing word. Missing transitions count as output '?'."""
    states = sorted(state_cover(h, alphabet))
    cls = [{s: tuple(_step(h, s, a)[0] for a in alphabet) for s in states + [SINK]}]
    cls[0][SINK] = tuple("?" for _ in alphabet)
    while True:  # refine until the number of blocks stops growing
        c = cls[-1]
        nxt = {s: (c[s], tuple(c[_step(h, s, a)[1]] for a in alphabet)) for s in c}
        if len(set(nxt.values())) == len(set(c.values())):
            break
        cls.append(nxt)

    def dist(s, t, k):  # shortest-by-construction word separating s,t, which differ at round k
        if k == 0:
            return next((a,) for a in alphabet if _step(h, s, a)[0] != _step(h, t, a)[0])
        for a in alphabet:
            s2, t2 = _step(h, s, a)[1], _step(h, t, a)[1]
            if cls[k - 1][s2] != cls[k - 1][t2]:
                return (a,) + dist(s2, t2, k - 1)
        # same successor classes at k-1 but different at k only via outputs: impossible by construction
        raise AssertionError

    W = set()
    for i, s in enumerate(states):
        for t in states[i + 1:]:
            k = next((k for k, c in enumerate(cls) if c[s] != c[t]), None)
            if k is not None:
                W.add(dist(s, t, k))
    return sorted(W, key=lambda w: (len(w), w))

def w_suite(h, alphabet, k=0):
    """W-method suite P . A^{<=k} . W, ordered shortest first. k = tolerated extra hidden states."""
    W = char_set(h, alphabet) or [()]
    P = transition_cover(h, alphabet) | set(state_cover(h, alphabet).values())
    mids = [()]; layer = [()]
    for _ in range(k):
        layer = [m + (a,) for m in layer for a in alphabet]; mids += layer
    suite = {p + m + z for p in P for m in mids for z in W}
    return sorted((w for w in suite if w), key=lambda w: (len(w), w))

# ---------- mutation suite --------------------------------------------------
def _copy(tool):
    return {s: dict(r) for s, r in tool.table.items()}

def flip_mutants(tool):
    """One mutant per (state, input): that output replaced by another output the tool can emit."""
    outs = sorted({o for r in tool.table.values() for o, _ in r.values()})
    for s in sorted(tool.table):
        for a in tool.alphabet:
            o, t = tool.table[s][a]
            m = _copy(tool); m[s][a] = (outs[(outs.index(o) + 1) % len(outs)], t)
            yield Tool(f"{tool.name}+flip({s},{a})", m, tool.start)

def extra_state_mutants(tool):
    """One extra hidden state: clone the target of (p,a), route only that edge to the clone,
    and flip output b in the clone."""
    outs = sorted({o for r in tool.table.values() for o, _ in r.values()})
    for p in sorted(tool.table):
        for a in tool.alphabet:
            o0, s = tool.table[p][a]
            for b in tool.alphabet:
                m = _copy(tool); n = max(m) + 1
                m[n] = dict(m[s]); ob, tb = m[s][b]
                m[n][b] = (outs[(outs.index(ob) + 1) % len(outs)], tb)
                m[p][a] = (o0, n)
                yield Tool(f"{tool.name}+extra({p},{a},{b})", m, tool.start)

def first_detection(spec, mutant, words):
    """1-based index of the first probe word on which mutant and spec outputs differ, else None."""
    for i, w in enumerate(words, 1):
        if spec.run(w) != mutant.run(w):
            return i
    return None
