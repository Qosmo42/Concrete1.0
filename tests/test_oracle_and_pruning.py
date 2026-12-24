"""Brute-force depth-3 oracle tests proving zero false prunes and MDL optimality."""

from __future__ import annotations

from compositional_grid_synth import (
    DemoPair,
    Grid,
    GridShapeError,
    IdProg,
    OverlayNonzeroProg,
    Program,
    SearchMode,
    eval_program,
    flip_h,
    is_canonical,
    pruned_mdl_search,
    pucb_mcts_search,
    rot270,
    seq,
    synthesize_program,
)
from compositional_grid_synth.search import build_atomic_primitives


def _enumerate_bruteforce_oracle(
    inputs: tuple[Grid, ...],
    palette: tuple[int, ...],
    max_cost: int = 3,
) -> dict[tuple[Grid, ...], tuple[int, Program]]:
    """Exhaustively enumerate all programs of step_count <= max_cost without pruning."""
    atomic_ops = build_atomic_primitives(palette)
    id_p: Program = IdProg()
    by_cost: dict[int, list[tuple[Program, tuple[Grid, ...]]]] = {0: [(id_p, inputs)]}
    best_for_behavior: dict[tuple[Grid, ...], tuple[int, Program]] = {inputs: (0, id_p)}

    for cost in range(1, max_cost + 1):
        bucket: list[tuple[Program, tuple[Grid, ...]]] = []

        for base_p, base_out in by_cost[cost - 1]:
            for op in atomic_ops:
                cand = op if isinstance(base_p, IdProg) else seq(base_p, op)
                try:
                    out = tuple(eval_program(op, g) for g in base_out)
                except GridShapeError:
                    continue
                bucket.append((cand, out))
                if out not in best_for_behavior:
                    best_for_behavior[out] = (cost, cand)

        for c_f in range(cost):
            c_b = cost - 1 - c_f
            for fp, _fout in by_cost[c_f]:
                for bp, _bout in by_cost[c_b]:
                    cand_ov: Program = OverlayNonzeroProg(front=fp, back=bp)
                    try:
                        out = tuple(eval_program(cand_ov, x) for x in inputs)
                    except GridShapeError:
                        continue
                    bucket.append((cand_ov, out))
                    if out not in best_for_behavior:
                        best_for_behavior[out] = (cost, cand_ov)

        for base_cost in range(1, cost - 1):
            ov_cost = cost - base_cost
            ov_only = [p for p, _ in by_cost[ov_cost] if isinstance(p, OverlayNonzeroProg)]
            for base_p, base_out in by_cost[base_cost]:
                for ov_step in ov_only:
                    cand_seq = seq(base_p, ov_step)
                    try:
                        out = tuple(eval_program(ov_step, g) for g in base_out)
                    except GridShapeError:
                        continue
                    bucket.append((cand_seq, out))
                    if out not in best_for_behavior:
                        best_for_behavior[out] = (cost, cand_seq)

        by_cost[cost] = bucket

    return best_for_behavior


def test_zero_false_prunes_against_bruteforce_depth3_oracle() -> None:
    inputs = (
        Grid.from_rows([[0, 1, 2], [0, 1, 0], [0, 0, 0]]),
        Grid.from_rows([[2, 0, 1], [1, 2, 0]]),
    )
    palette = (0, 1, 2)
    oracle = _enumerate_bruteforce_oracle(inputs, palette=palette, max_cost=3)

    # Sanity check: rich set of distinct depth 0..3 input-output behaviors
    assert len(oracle) >= 120

    false_prunes = 0
    suboptimal_costs = 0
    for target_outputs, (oracle_min_cost, _) in oracle.items():
        demos = [DemoPair(inp=x, out=y) for x, y in zip(inputs, target_outputs, strict=True)]
        res = pruned_mdl_search(demos, max_cost=3, colors=palette)
        if not res.solved or res.program is None:
            false_prunes += 1
            continue
        assert is_canonical(res.program)
        for pair in demos:
            assert eval_program(res.program, pair.inp) == pair.out
        if res.mdl_cost != oracle_min_cost:
            suboptimal_costs += 1

    assert false_prunes == 0
    assert suboptimal_costs == 0


def test_pucb_mcts_zero_false_prunes_across_sampled_depth3_oracle() -> None:
    inputs = (
        Grid.from_rows([[0, 1, 2], [0, 1, 0], [0, 0, 0]]),
        Grid.from_rows([[2, 0, 1], [1, 2, 0]]),
    )
    palette = (0, 1, 2)
    oracle = _enumerate_bruteforce_oracle(inputs, palette=palette, max_cost=3)

    # Stratified sample across costs 0, 1, 2, 3 (every 4th behavior)
    items = list(oracle.items())[::4]
    assert len(items) >= 30

    for target_outputs, (oracle_min_cost, _) in items:
        demos = [DemoPair(inp=x, out=y) for x, y in zip(inputs, target_outputs, strict=True)]
        res = pucb_mcts_search(demos, max_cost=3, colors=palette)
        assert res.solved and res.program is not None
        assert res.mdl_cost is not None and res.mdl_cost <= max(3, oracle_min_cost)
        for pair in demos:
            assert eval_program(res.program, pair.inp) == pair.out


def test_symmetry_collision_and_d4_commutation_completeness() -> None:
    # 1. On a rot180-invariant grid, anti-transpose coincides with cost-1 transpose.
    sym_inp = Grid.from_rows(
        [
            [1, 2, 0],
            [0, 2, 1],
        ]
    )
    anti_tr = seq(rot270(), flip_h())
    target_sym = eval_program(anti_tr, sym_inp)
    pruned_modes: tuple[SearchMode, ...] = ("pruned_mdl", "pucb_mcts")
    for mode in pruned_modes:
        res_sym = synthesize_program([(sym_inp, target_sym)], mode=mode, max_cost=2)
        assert res_sym.solved and res_sym.program is not None
        assert eval_program(res_sym.program, sym_inp) == target_sym
        assert res_sym.mdl_cost == 1

    # 2. Asymmetric zero border around a rot180-symmetric 2x2 core requires cost 2
    # while rot90, rot270, flip_h, and flip_v all collide on the cropped 2x2 core.
    padded_inp = Grid.from_rows(
        [
            [0, 0, 0],
            [0, 1, 2],
            [0, 2, 1],
        ]
    )
    target_cropped = Grid.from_rows([[2, 1], [1, 2]])
    for mode in pruned_modes:
        res = synthesize_program([(padded_inp, target_cropped)], mode=mode, max_cost=2)
        assert res.solved and res.program is not None
        assert eval_program(res.program, padded_inp) == target_cropped
        assert res.mdl_cost == 2


def test_unreachable_task_returns_unsolved_cleanly() -> None:
    inp = Grid.from_rows([[1, 0], [0, 1]])
    unreachable_out = Grid.from_rows([[1, 2, 3], [4, 5, 6], [7, 8, 9]])
    all_modes: tuple[SearchMode, ...] = ("unpruned_bfs", "pruned_mdl", "pucb_mcts")
    for mode in all_modes:
        res = synthesize_program([(inp, unreachable_out)], mode=mode, max_cost=2)
        assert not res.solved
        assert res.program is None
        assert res.mdl_cost is None


def test_tuple_pairs_input_api() -> None:
    g_in = Grid.from_rows([[1, 2, 0], [0, 1, 0]])
    g_out = eval_program(seq(rot270(), flip_h()), g_in)
    res = synthesize_program([(g_in, g_out)], mode="pruned_mdl", max_cost=3)
    assert res.solved and res.program is not None
    assert eval_program(res.program, g_in) == g_out
