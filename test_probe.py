import random
from probe import *

def test_tools_deterministic_and_reset():
    t = stack_tool(); w = ("push", "push", "pop", "peek")
    assert t.run(w) == t.run(w) == ("ok", "ok", "ok", "val")

def test_learner_exact_from_exhaustive_short_traces():
    t = file_tool(); import itertools
    traces = {w: t.run(w) for n in range(1, 6) for w in itertools.product(t.alphabet, repeat=n)}
    assert equivalent(learn(traces, t.alphabet), t)

def test_wrong_machine_rejected():
    t = login_tool(); h = learn({("bad",): t.run(("bad",))}, t.alphabet)
    assert not equivalent(h, t)

def test_learner_never_contradicts_data():
    t = stack_tool(); r = random.Random(1)
    traces = {w: t.run(w) for w in (rand_word(r, t.alphabet, 10) for _ in range(80))}
    h = learn(traces, t.alphabet, random.Random(2))
    assert all(predict(h, w) == o for w, o in traces.items())

def test_strategies_run_and_learn_something():
    for s in ("random", "disagree"):
        c = run_strategy(login_tool(), s, 60, 0)
        assert c[-1][0] >= 60 and c[-1][2] > 0.3


# ---------- conformance aspect ----------
from conformance import (char_set, w_suite, state_cover, transition_cover, complete,
                         flip_mutants, extra_state_mutants, first_detection)

def _h(t): return {s: dict(r) for s, r in t.table.items()}

def _run_h(h, s, w):
    out = []
    for a in w:
        o, s = h[s][a]; out.append(o)
    return tuple(out)

def test_char_set_separates_all_states_of_known_machines():
    for mk in (file_tool, login_tool, stack_tool):
        t = mk(); h = _h(t); W = char_set(h, t.alphabet)
        assert complete(h, t.alphabet)
        assert len(state_cover(h, t.alphabet)) == len(h)
        for s in h:
            for u in h:
                if s < u:
                    assert any(_run_h(h, s, w) != _run_h(h, u, w) for w in W), (t.name, s, u)

def test_covers_cover_every_transition():
    t = file_tool(); h = _h(t); tc = transition_cover(h, t.alphabet)
    assert len(tc) == len(h) * len(t.alphabet)  # file_tool: all 24 edge access words are distinct
    assert all(len(w) >= 1 for w in tc)

def test_w_suite_detects_every_single_output_mutant():
    t = file_tool(); suite = w_suite(_h(t), t.alphabet, 0)
    muts = list(flip_mutants(t)); assert len(muts) == 24
    assert all(first_detection(t, m, suite) for m in muts)

def test_w_suite_k1_detects_every_extra_state_mutant():
    t = file_tool(); suite = w_suite(_h(t), t.alphabet, 1)
    muts = list(extra_state_mutants(t)); assert muts
    assert all(first_detection(t, m, suite) for m in muts)
    assert not all(first_detection(t, m, w_suite(_h(t), t.alphabet, 0)) for m in muts)  # k=0 misses some

def test_conformance_strategy_deterministic_under_seed():
    runs = []
    for _ in range(2):
        info = {}; c = run_strategy(login_tool(), "conformance", 45, 3, info=info); runs.append((c, info))
    assert runs[0] == runs[1] and runs[0][0][-1][0] >= 45
