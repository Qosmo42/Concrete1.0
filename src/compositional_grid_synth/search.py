"""MDL best-first, invariant + D4-canonical + obs-equiv pruned, and PUCB/MCTS search."""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

from compositional_grid_synth.dsl import (
    CropNonzeroBboxProg,
    FlipHProg,
    FlipVProg,
    IdProg,
    MaskColorProg,
    OverlayNonzeroProg,
    Program,
    RecolorProg,
    Rot90Prog,
    Rot180Prog,
    Rot270Prog,
    SeqProg,
    Tile2x2Prog,
    TransposeProg,
    ast_cost,
    canonicalize,
    eval_program,
    is_canonical,
    seq,
    step_count,
)
from compositional_grid_synth.grid import (
    Grid,
    GridShapeError,
    color_histogram,
    distinct_colors,
    overlay_nonzero_grid,
)

SearchMode = Literal["unpruned_bfs", "pruned_mdl", "pucb_mcts"]


@dataclass(frozen=True, slots=True)
class DemoPair:
    """Single (input, output) demonstration or test grid pair."""

    inp: Grid
    out: Grid


@dataclass(frozen=True, slots=True)
class SynthesisResult:
    """Output of a compositional program synthesis run."""

    program: Program | None
    mode: SearchMode
    candidates_evaluated: int
    states_expanded: int
    unique_states: int

    @property
    def solved(self) -> bool:
        """Return True if a demonstration-consistent program was synthesized."""
        return self.program is not None

    @property
    def mdl_cost(self) -> int | None:
        """Return step_count MDL cost of synthesized program, or None if unsolved."""
        return None if self.program is None else step_count(self.program)


def extract_active_colors(demos: Sequence[DemoPair]) -> tuple[int, ...]:
    """Extract sorted palette of colors appearing across demonstration inputs and outputs."""
    colors: set[int] = {0}
    for pair in demos:
        colors.update(distinct_colors(pair.inp))
        colors.update(distinct_colors(pair.out))
    return tuple(sorted(colors))


def build_atomic_primitives(colors: Sequence[int]) -> tuple[Program, ...]:
    """Construct the deterministic atomic unary primitive set for a task palette."""
    ops: list[Program] = [
        Rot90Prog(),
        Rot180Prog(),
        Rot270Prog(),
        FlipHProg(),
        FlipVProg(),
        TransposeProg(),
        CropNonzeroBboxProg(),
        Tile2x2Prog(),
    ]
    sorted_colors = sorted(set(colors))
    for c in sorted_colors:
        if c != 0:
            ops.append(MaskColorProg(c))
    for src in sorted_colors:
        for dst in sorted_colors:
            if src != dst:
                ops.append(RecolorProg(src, dst))
    return tuple(ops)


_ShapePred = tuple[int, int] | Literal["dynamic"] | None


def predict_output_shape(prog: Program, in_shape: tuple[int, int]) -> _ShapePred:
    """Exact static output-shape transfer function (None if provably shape-invalid)."""
    h, w = in_shape
    if isinstance(
        prog,
        (IdProg, Rot180Prog, FlipHProg, FlipVProg, RecolorProg, MaskColorProg),
    ):
        return (h, w)
    if isinstance(prog, (Rot90Prog, Rot270Prog, TransposeProg)):
        return (w, h)
    if isinstance(prog, Tile2x2Prog):
        return (2 * h, 2 * w)
    if isinstance(prog, CropNonzeroBboxProg):
        return "dynamic"
    if isinstance(prog, SeqProg):
        mid = predict_output_shape(prog.first, in_shape)
        if mid is None or mid == "dynamic":
            return mid
        return predict_output_shape(prog.second, mid)
    sf = predict_output_shape(prog.front, in_shape)
    if sf is None:
        return None
    sb = predict_output_shape(prog.back, in_shape)
    if sb is None:
        return None
    if sf != "dynamic" and sb != "dynamic":
        return sf if sf == sb else None
    return sb if sf == "dynamic" else sf


def _predict_shapes_on_batch(
    prog: Program, in_shapes: tuple[tuple[int, int], ...]
) -> tuple[_ShapePred, ...] | None:
    preds: list[_ShapePred] = []
    for sh in in_shapes:
        p = predict_output_shape(prog, sh)
        if p is None:
            return None
        preds.append(p)
    return tuple(preds)


def _preds_compatible_with_targets(
    preds: tuple[_ShapePred, ...], targets: tuple[tuple[int, int], ...]
) -> bool:
    for pred, tgt in zip(preds, targets, strict=True):
        if pred is None:
            return False
        if pred != "dynamic" and pred != tgt:
            return False
    return True


def _satisfies_all(outputs: tuple[Grid, ...], targets: tuple[Grid, ...]) -> bool:
    return outputs == targets


def _eval_on_grids(prog: Program, inputs: tuple[Grid, ...]) -> tuple[Grid, ...] | None:
    out: list[Grid] = []
    try:
        for g in inputs:
            out.append(eval_program(prog, g))
    except GridShapeError:
        return None
    return tuple(out)


def _overlay_outputs(
    front_out: tuple[Grid, ...], back_out: tuple[Grid, ...]
) -> tuple[Grid, ...] | None:
    out: list[Grid] = []
    try:
        for fg, bg in zip(front_out, back_out, strict=True):
            out.append(overlay_nonzero_grid(fg, bg))
    except GridShapeError:
        return None
    return tuple(out)


def _build_unpruned_overlay_ast_catalog(
    atomic_ops: Sequence[Program], max_ov_cost: int
) -> dict[int, list[OverlayNonzeroProg]]:
    """Build unpruned OverlayNonzeroProg ASTs by step_count up to max_ov_cost."""
    if max_ov_cost < 2:
        return {}
    all_by_cost: dict[int, list[Program]] = {
        0: [IdProg()],
        1: list(atomic_ops) + [OverlayNonzeroProg(IdProg(), IdProg())],
    }
    ov_by_cost: dict[int, list[OverlayNonzeroProg]] = {}
    for cost in range(2, max_ov_cost + 1):
        progs_c: list[Program] = []
        ovs_c: list[OverlayNonzeroProg] = []
        if cost < max_ov_cost:
            for base in all_by_cost[cost - 1]:
                for op in atomic_ops:
                    progs_c.append(seq(base, op))
        for cf in range(cost):
            cb = cost - 1 - cf
            for fp in all_by_cost.get(cf, []):
                for bp in all_by_cost.get(cb, []):
                    ov = OverlayNonzeroProg(front=fp, back=bp)
                    ovs_c.append(ov)
                    progs_c.append(ov)
        ov_by_cost[cost] = ovs_c
        if cost < max_ov_cost:
            all_by_cost[cost] = progs_c
    return ov_by_cost


def _build_canonical_overlay_catalog(
    atomic_ops: Sequence[Program], max_ov_cost: int
) -> dict[int, tuple[OverlayNonzeroProg, ...]]:
    """Build deduplicated canonical OverlayNonzeroProg step operators up to max_ov_cost."""
    if max_ov_cost < 2:
        return {}
    canon_by_cost: dict[int, list[Program]] = {
        0: [IdProg()],
        1: [op for op in atomic_ops if is_canonical(op)],
    }
    ov_catalog: dict[int, tuple[OverlayNonzeroProg, ...]] = {}
    seen_all: set[Program] = set(canon_by_cost[0]) | set(canon_by_cost[1])

    for cost in range(2, max_ov_cost + 1):
        progs_c: list[Program] = []
        ovs_c: list[OverlayNonzeroProg] = []

        if cost < max_ov_cost:
            for base in canon_by_cost[cost - 1]:
                for op in canon_by_cost[1]:
                    c_seq = canonicalize(seq(base, op))
                    if step_count(c_seq) == cost and c_seq not in seen_all:
                        seen_all.add(c_seq)
                        progs_c.append(c_seq)

        for cf in range(cost):
            cb = cost - 1 - cf
            for fp in canon_by_cost.get(cf, []):
                for bp in canon_by_cost.get(cb, []):
                    if fp == bp:
                        continue
                    # Overlay with MaskColor and Id collapses observationally to Id
                    if isinstance(fp, IdProg) and isinstance(bp, MaskColorProg):
                        continue
                    if isinstance(bp, IdProg) and isinstance(fp, MaskColorProg):
                        continue
                    if isinstance(fp, IdProg) and isinstance(bp, RecolorProg) and bp.src != 0:
                        continue
                    c_ov = canonicalize(OverlayNonzeroProg(front=fp, back=bp))
                    if (
                        isinstance(c_ov, OverlayNonzeroProg)
                        and step_count(c_ov) == cost
                        and c_ov not in seen_all
                    ):
                        seen_all.add(c_ov)
                        ovs_c.append(c_ov)
                        progs_c.append(c_ov)

        ovs_c.sort(key=ast_cost)
        ov_catalog[cost] = tuple(ovs_c)
        if cost < max_ov_cost:
            canon_by_cost[cost] = progs_c

    return ov_catalog


def unpruned_mdl_search(
    demos: Sequence[DemoPair],
    *,
    max_cost: int = 4,
    colors: Sequence[int] | None = None,
    max_evaluations: int | None = None,
) -> SynthesisResult:
    """Baseline unpruned MDL best-first enumerator in non-decreasing step_count order."""
    if not demos:
        raise ValueError("At least one demonstration pair is required.")
    demo_inputs = tuple(d.inp for d in demos)
    target_outputs = tuple(d.out for d in demos)
    palette = extract_active_colors(demos) if colors is None else tuple(sorted(set(colors)))
    atomic_ops = build_atomic_primitives(palette)
    ov_steps_by_cost = _build_unpruned_overlay_ast_catalog(atomic_ops, max_cost - 1)

    candidates_evaluated = 0
    states_expanded = 0

    id_p: Program = IdProg()
    candidates_evaluated += 1
    if _satisfies_all(demo_inputs, target_outputs):
        return SynthesisResult(
            program=id_p,
            mode="unpruned_bfs",
            candidates_evaluated=candidates_evaluated,
            states_expanded=0,
            unique_states=1,
        )

    layers: dict[int, list[tuple[Program, tuple[Grid, ...]]]] = {0: [(id_p, demo_inputs)]}

    for cost in range(1, max_cost + 1):
        current_layer: list[tuple[Program, tuple[Grid, ...]]] = []

        # 1. Sequential unary extensions Seq(base, op) of step_count == cost
        for base_prog, base_out in layers.get(cost - 1, []):
            states_expanded += 1
            for op in atomic_ops:
                if max_evaluations is not None and candidates_evaluated >= max_evaluations:
                    return SynthesisResult(
                        program=None,
                        mode="unpruned_bfs",
                        candidates_evaluated=candidates_evaluated,
                        states_expanded=states_expanded,
                        unique_states=sum(len(v) for v in layers.values()) + len(current_layer),
                    )
                cand = op if isinstance(base_prog, IdProg) else seq(base_prog, op)
                candidates_evaluated += 1
                next_out = _eval_on_grids(op, base_out)
                if next_out is None:
                    continue
                if _satisfies_all(next_out, target_outputs):
                    return SynthesisResult(
                        program=cand,
                        mode="unpruned_bfs",
                        candidates_evaluated=candidates_evaluated,
                        states_expanded=states_expanded,
                        unique_states=sum(len(v) for v in layers.values()) + len(current_layer) + 1,
                    )
                if cost < max_cost:
                    current_layer.append((cand, next_out))

        # 2. Top-level OverlayNonzero(front, back) with c_f + c_b + 1 == cost
        for c_front in range(cost):
            c_back = cost - 1 - c_front
            front_bucket = layers.get(c_front, [])
            back_bucket = layers.get(c_back, [])
            for front_prog, front_out in front_bucket:
                for back_prog, back_out in back_bucket:
                    if max_evaluations is not None and candidates_evaluated >= max_evaluations:
                        return SynthesisResult(
                            program=None,
                            mode="unpruned_bfs",
                            candidates_evaluated=candidates_evaluated,
                            states_expanded=states_expanded,
                            unique_states=sum(len(v) for v in layers.values()) + len(current_layer),
                        )
                    cand_ov: Program = OverlayNonzeroProg(front=front_prog, back=back_prog)
                    candidates_evaluated += 1
                    ov_out = _overlay_outputs(front_out, back_out)
                    if ov_out is None:
                        continue
                    if _satisfies_all(ov_out, target_outputs):
                        return SynthesisResult(
                            program=cand_ov,
                            mode="unpruned_bfs",
                            candidates_evaluated=candidates_evaluated,
                            states_expanded=states_expanded,
                            unique_states=sum(len(v) for v in layers.values())
                            + len(current_layer)
                            + 1,
                        )
                    if cost < max_cost:
                        current_layer.append((cand_ov, ov_out))

        # 3. Sequential overlay extensions Seq(base, ov_step) with base_cost >= 1, ov_cost >= 2
        for base_cost in range(1, cost - 1):
            ov_cost = cost - base_cost
            ov_candidates = ov_steps_by_cost.get(ov_cost, [])
            if not ov_candidates:
                continue
            for base_prog, base_out in layers.get(base_cost, []):
                for ov_step in ov_candidates:
                    if max_evaluations is not None and candidates_evaluated >= max_evaluations:
                        return SynthesisResult(
                            program=None,
                            mode="unpruned_bfs",
                            candidates_evaluated=candidates_evaluated,
                            states_expanded=states_expanded,
                            unique_states=sum(len(v) for v in layers.values()) + len(current_layer),
                        )
                    cand_seq_ov = seq(base_prog, ov_step)
                    candidates_evaluated += 1
                    seq_ov_out = _eval_on_grids(ov_step, base_out)
                    if seq_ov_out is None:
                        continue
                    if _satisfies_all(seq_ov_out, target_outputs):
                        return SynthesisResult(
                            program=cand_seq_ov,
                            mode="unpruned_bfs",
                            candidates_evaluated=candidates_evaluated,
                            states_expanded=states_expanded,
                            unique_states=sum(len(v) for v in layers.values())
                            + len(current_layer)
                            + 1,
                        )
                    if cost < max_cost:
                        current_layer.append((cand_seq_ov, seq_ov_out))

        if cost < max_cost:
            layers[cost] = current_layer

    return SynthesisResult(
        program=None,
        mode="unpruned_bfs",
        candidates_evaluated=candidates_evaluated,
        states_expanded=states_expanded,
        unique_states=sum(len(v) for v in layers.values()),
    )


@dataclass(frozen=True, slots=True)
class _StateEntry:
    prog: Program
    outputs: tuple[Grid, ...]
    shapes: tuple[tuple[int, int], ...]
    union_colors: frozenset[int]
    has_zero: bool
    has_nonzero: bool
    is_constant_per_demo: bool


def _make_state_entry(prog: Program, outputs: tuple[Grid, ...]) -> _StateEntry:
    shapes = tuple(g.shape for g in outputs)
    colors: set[int] = set()
    is_const = True
    for g in outputs:
        dc = distinct_colors(g)
        colors.update(dc)
        if len(dc) > 1:
            is_const = False
    union_colors = frozenset(colors)
    has_zero = 0 in union_colors
    has_nonzero = any(c != 0 for c in union_colors)
    return _StateEntry(
        prog=prog,
        outputs=outputs,
        shapes=shapes,
        union_colors=union_colors,
        has_zero=has_zero,
        has_nonzero=has_nonzero,
        is_constant_per_demo=is_const,
    )


@dataclass(frozen=True, slots=True)
class _TargetMeta:
    outputs: tuple[Grid, ...]
    shapes: tuple[tuple[int, int], ...]
    swapped_shapes: tuple[tuple[int, int], ...]
    colors_per_demo: tuple[frozenset[int], ...]
    union_colors: frozenset[int]
    has_multi_color_demo: bool
    histograms: tuple[dict[int, int], ...]


def _make_target_meta(targets: tuple[Grid, ...]) -> _TargetMeta:
    shapes = tuple(g.shape for g in targets)
    swapped = tuple((g.width, g.height) for g in targets)
    colors_per_demo = tuple(distinct_colors(g) for g in targets)
    union_colors: frozenset[int] = frozenset().union(*colors_per_demo)
    has_multi = any(len(dc) > 1 for dc in colors_per_demo)
    hists = tuple(color_histogram(g) for g in targets)
    return _TargetMeta(
        outputs=targets,
        shapes=shapes,
        swapped_shapes=swapped,
        colors_per_demo=colors_per_demo,
        union_colors=union_colors,
        has_multi_color_demo=has_multi,
        histograms=hists,
    )


def _is_noop_color_op(entry: _StateEntry, op: Program) -> bool:
    """Return True if op is provably an identity map on all grids in entry.outputs."""
    if isinstance(op, RecolorProg):
        return op.src == op.dst or (op.src not in entry.union_colors)
    if isinstance(op, MaskColorProg):
        return entry.union_colors <= frozenset({0, op.color})
    return False


def _can_match_target_in_one_unary_step(
    entry: _StateEntry, op: Program, target: _TargetMeta
) -> bool:
    """Exact 1-step necessary invariant check for eval(op, entry.outputs) == target.outputs."""
    if isinstance(op, (Rot180Prog, FlipHProg, FlipVProg)):
        return entry.shapes == target.shapes and (entry.union_colors == target.union_colors)
    if isinstance(op, (Rot90Prog, Rot270Prog, TransposeProg)):
        return entry.shapes == target.swapped_shapes and (entry.union_colors == target.union_colors)
    if isinstance(op, RecolorProg):
        if entry.shapes != target.shapes:
            return False
        remapped = frozenset(op.dst if c == op.src else c for c in entry.union_colors)
        return remapped == target.union_colors
    if isinstance(op, MaskColorProg):
        if entry.shapes != target.shapes:
            return False
        allowed = frozenset({0, op.color})
        return all(dc <= allowed for dc in target.colors_per_demo)
    if isinstance(op, Tile2x2Prog):
        tiled_shapes = tuple((2 * h, 2 * w) for h, w in entry.shapes)
        return tiled_shapes == target.shapes and (entry.union_colors == target.union_colors)
    if isinstance(op, CropNonzeroBboxProg):
        return all(
            eh >= th and ew >= tw
            for (eh, ew), (th, tw) in zip(entry.shapes, target.shapes, strict=True)
        )
    return True


def _can_match_target_in_one_overlay(
    front: _StateEntry, back: _StateEntry, target: _TargetMeta
) -> bool:
    """Exact 1-step necessary invariant check for overlay_nonzero(front, back) == target."""
    if front.shapes != target.shapes or back.shapes != target.shapes:
        return False
    combined_colors = front.union_colors | back.union_colors
    return target.union_colors <= combined_colors


def pruned_mdl_search(
    demos: Sequence[DemoPair],
    *,
    max_cost: int = 4,
    colors: Sequence[int] | None = None,
) -> SynthesisResult:
    """Completeness-preserving invariant + D4-canonical + obs-equiv MDL best-first search."""
    if not demos:
        raise ValueError("At least one demonstration pair is required.")
    demo_inputs = tuple(d.inp for d in demos)
    target_outputs = tuple(d.out for d in demos)
    target_meta = _make_target_meta(target_outputs)
    palette = extract_active_colors(demos) if colors is None else tuple(sorted(set(colors)))
    atomic_ops = build_atomic_primitives(palette)
    ov_catalog = _build_canonical_overlay_catalog(atomic_ops, max_cost - 1)

    candidates_evaluated = 0
    states_expanded = 0

    id_p: Program = IdProg()
    candidates_evaluated += 1
    if _satisfies_all(demo_inputs, target_outputs):
        return SynthesisResult(
            program=id_p,
            mode="pruned_mdl",
            candidates_evaluated=candidates_evaluated,
            states_expanded=0,
            unique_states=1,
        )

    id_entry = _make_state_entry(id_p, demo_inputs)
    seen_states: dict[tuple[Grid, ...], Program] = {demo_inputs: id_p}
    bank: dict[int, list[_StateEntry]] = {0: [id_entry]}
    bank_by_shape: dict[int, dict[tuple[tuple[int, int], ...], list[_StateEntry]]] = {
        0: {id_entry.shapes: [id_entry]}
    }

    for cost in range(1, max_cost + 1):
        tried_canonical: set[Program] = set()
        goal_unary: list[tuple[Program, _StateEntry, Program]] = []
        inter_unary: list[tuple[Program, _StateEntry, Program]] = []

        # 1. Sequential unary steps Seq(base, op)
        for base_entry in bank.get(cost - 1, []):
            states_expanded += 1
            skip_non_goal_seq = base_entry.is_constant_per_demo and target_meta.has_multi_color_demo
            for op in atomic_ops:
                if _is_noop_color_op(base_entry, op):
                    continue
                raw_prog = op if isinstance(base_entry.prog, IdProg) else seq(base_entry.prog, op)
                canon_prog = canonicalize(raw_prog)
                if step_count(canon_prog) < cost or canon_prog in tried_canonical:
                    continue
                tried_canonical.add(canon_prog)

                if _can_match_target_in_one_unary_step(base_entry, op, target_meta):
                    goal_unary.append((canon_prog, base_entry, op))
                elif cost < max_cost and not skip_non_goal_seq:
                    inter_unary.append((canon_prog, base_entry, op))

        # 2. Sequential overlay steps Seq(base, ov_step) for base_cost >= 1, ov_cost >= 2
        for base_cost in range(1, cost - 1):
            ov_cost = cost - base_cost
            ov_steps = ov_catalog.get(ov_cost, ())
            if not ov_steps:
                continue
            for base_entry in bank.get(base_cost, []):
                if base_entry.is_constant_per_demo and target_meta.has_multi_color_demo:
                    continue
                for ov_step in ov_steps:
                    preds = _predict_shapes_on_batch(ov_step, base_entry.shapes)
                    if preds is None:
                        continue
                    canon_seq_ov = canonicalize(seq(base_entry.prog, ov_step))
                    if step_count(canon_seq_ov) < cost or canon_seq_ov in tried_canonical:
                        continue
                    tried_canonical.add(canon_seq_ov)

                    if _preds_compatible_with_targets(preds, target_meta.shapes):
                        goal_unary.append((canon_seq_ov, base_entry, ov_step))
                    elif cost < max_cost:
                        inter_unary.append((canon_seq_ov, base_entry, ov_step))

        goal_unary.sort(key=lambda item: ast_cost(item[0]))

        # 3. Top-level OverlayNonzero(front, back) across shape-compatible bank entries
        goal_overlays: list[tuple[Program, _StateEntry, _StateEntry]] = []
        inter_overlays: list[tuple[Program, _StateEntry, _StateEntry]] = []
        for c_front in range(cost):
            c_back = cost - 1 - c_front
            front_shape_map = bank_by_shape.get(c_front, {})
            back_shape_map = bank_by_shape.get(c_back, {})
            for shapes_key, front_entries in front_shape_map.items():
                back_entries = back_shape_map.get(shapes_key)
                if not back_entries:
                    continue
                for front_entry in front_entries:
                    if not front_entry.has_nonzero or not front_entry.has_zero:
                        continue
                    for back_entry in back_entries:
                        if front_entry.prog == back_entry.prog:
                            continue
                        canon_ov = canonicalize(
                            OverlayNonzeroProg(front=front_entry.prog, back=back_entry.prog)
                        )
                        if step_count(canon_ov) < cost or canon_ov in tried_canonical:
                            continue
                        tried_canonical.add(canon_ov)

                        if _can_match_target_in_one_overlay(front_entry, back_entry, target_meta):
                            goal_overlays.append((canon_ov, front_entry, back_entry))
                        elif cost < max_cost:
                            inter_overlays.append((canon_ov, front_entry, back_entry))

        goal_overlays.sort(key=lambda item: ast_cost(item[0]))

        new_entries: list[_StateEntry] = []

        # Phase 1: Evaluate goal-viable candidates at cost `cost`
        for canon_prog, base_entry, step_prog in goal_unary:
            candidates_evaluated += 1
            next_out = _eval_on_grids(step_prog, base_entry.outputs)
            if next_out is None:
                continue
            if _satisfies_all(next_out, target_outputs):
                return SynthesisResult(
                    program=canon_prog,
                    mode="pruned_mdl",
                    candidates_evaluated=candidates_evaluated,
                    states_expanded=states_expanded,
                    unique_states=len(seen_states) + 1,
                )
            if cost < max_cost and next_out not in seen_states:
                seen_states[next_out] = canon_prog
                new_entries.append(_make_state_entry(canon_prog, next_out))

        for canon_ov, front_entry, back_entry in goal_overlays:
            candidates_evaluated += 1
            ov_out = _overlay_outputs(front_entry.outputs, back_entry.outputs)
            if ov_out is None:
                continue
            if _satisfies_all(ov_out, target_outputs):
                return SynthesisResult(
                    program=canon_ov,
                    mode="pruned_mdl",
                    candidates_evaluated=candidates_evaluated,
                    states_expanded=states_expanded,
                    unique_states=len(seen_states) + 1,
                )
            if cost < max_cost and ov_out not in seen_states:
                seen_states[ov_out] = canon_ov
                new_entries.append(_make_state_entry(canon_ov, ov_out))

        if cost >= max_cost:
            break

        # Phase 2: Populate remaining intermediate canonical representatives for cost + 1
        inter_unary.sort(key=lambda item: ast_cost(item[0]))
        for canon_prog, base_entry, step_prog in inter_unary:
            candidates_evaluated += 1
            next_out = _eval_on_grids(step_prog, base_entry.outputs)
            if next_out is None or next_out in seen_states:
                continue
            seen_states[next_out] = canon_prog
            new_entries.append(_make_state_entry(canon_prog, next_out))

        inter_overlays.sort(key=lambda item: ast_cost(item[0]))
        for canon_ov, front_entry, back_entry in inter_overlays:
            candidates_evaluated += 1
            ov_out = _overlay_outputs(front_entry.outputs, back_entry.outputs)
            if ov_out is None or ov_out in seen_states:
                continue
            seen_states[ov_out] = canon_ov
            new_entries.append(_make_state_entry(canon_ov, ov_out))

        bank[cost] = new_entries
        shape_buckets: dict[tuple[tuple[int, int], ...], list[_StateEntry]] = {}
        for entry in new_entries:
            shape_buckets.setdefault(entry.shapes, []).append(entry)
        bank_by_shape[cost] = shape_buckets

    return SynthesisResult(
        program=None,
        mode="pruned_mdl",
        candidates_evaluated=candidates_evaluated,
        states_expanded=states_expanded,
        unique_states=len(seen_states),
    )


def _grid_similarity_reward(
    outputs: tuple[Grid, ...], target: _TargetMeta, prog_cost: int
) -> float:
    """Compute dense heuristic reward in [0, 1] for PUCB/MCTS rollouts."""
    n = len(outputs)
    total = 0.0
    for idx, (g, y) in enumerate(zip(outputs, target.outputs, strict=True)):
        if g == y:
            total += 1.0
            continue
        if g.shape == y.shape:
            shape_score = 0.30
        elif (g.width, g.height) == y.shape:
            shape_score = 0.18
        elif (2 * g.height, 2 * g.width) == y.shape or (
            g.height >= y.height and g.width >= y.width
        ):
            shape_score = 0.12
        else:
            shape_score = 0.0

        g_hist = color_histogram(g)
        y_hist = target.histograms[idx]
        g_area = max(1, g.area)
        y_area = max(1, y.area)
        all_c = set(g_hist) | set(y_hist)
        l1 = sum(abs(g_hist.get(c, 0) / g_area - y_hist.get(c, 0) / y_area) for c in all_c)
        hist_score = 0.25 * max(0.0, 1.0 - 0.5 * l1)

        cell_score = 0.0
        if g.shape == y.shape and g.area > 0:
            matches = sum(
                1 for r in range(g.height) for c in range(g.width) if g.cells[r][c] == y.cells[r][c]
            )
            cell_score = 0.45 * (matches / g.area)

        total += shape_score + hist_score + cell_score
    raw = total / n
    return max(0.0, min(0.99, raw - 0.015 * prog_cost))


def _action_prior_logit(entry: _StateEntry, op: Program, target: _TargetMeta) -> float:
    """Domain feature logit for PUCB prior policy P(s, a)."""
    logit = 0.0
    if isinstance(op, CropNonzeroBboxProg):
        if all(
            eh >= th and ew >= tw
            for (eh, ew), (th, tw) in zip(entry.shapes, target.shapes, strict=True)
        ) and any(
            eh > th or ew > tw
            for (eh, ew), (th, tw) in zip(entry.shapes, target.shapes, strict=True)
        ):
            logit += 2.2
        else:
            logit -= 0.8
    elif isinstance(op, Tile2x2Prog):
        if all(
            (2 * eh == th and 2 * ew == tw) or (2 * ew == th and 2 * eh == tw)
            for (eh, ew), (th, tw) in zip(entry.shapes, target.shapes, strict=True)
        ):
            logit += 2.4
        else:
            logit -= 1.2
    elif isinstance(op, (Rot90Prog, Rot270Prog, TransposeProg)):
        if entry.shapes == target.swapped_shapes and entry.shapes != target.shapes:
            logit += 1.6
        elif entry.shapes == target.shapes:
            logit += 0.3
    elif isinstance(op, (Rot180Prog, FlipHProg, FlipVProg)):
        if entry.shapes == target.shapes:
            logit += 0.5
    elif isinstance(op, MaskColorProg):
        if op.color in target.union_colors and len(entry.union_colors) > len(target.union_colors):
            logit += 1.3
    elif isinstance(op, RecolorProg):
        if op.dst in target.union_colors and op.src not in target.union_colors:
            logit += 1.5
        elif op.dst in target.union_colors:
            logit += 0.5
    elif isinstance(op, OverlayNonzeroProg):
        logit += 0.6 - 0.3 * step_count(op)
    return logit


@dataclass(slots=True)
class _MCTSEdge:
    action_kind: Literal["unary", "overlay_front", "overlay_back"]
    op_or_peer: Program | _StateEntry
    canon_prog: Program
    prior: float
    visits: int = 0
    q_value: float = 0.0
    child: _MCTSNode | None = None
    dead: bool = False


@dataclass(slots=True)
class _MCTSNode:
    entry: _StateEntry
    cost: int
    reward: float
    visits: int = 0
    edges: list[_MCTSEdge] = field(default_factory=list)
    initialized: bool = False
    synced_peer_count: int = 0


def pucb_mcts_search(
    demos: Sequence[DemoPair],
    *,
    max_cost: int = 4,
    colors: Sequence[int] | None = None,
    c_puct: float = 1.4,
    max_simulations: int = 30000,
) -> SynthesisResult:
    """PUCB/MCTS guided search over the D4-canonical, invariant-pruned state DAG."""
    if not demos:
        raise ValueError("At least one demonstration pair is required.")
    demo_inputs = tuple(d.inp for d in demos)
    target_outputs = tuple(d.out for d in demos)
    target_meta = _make_target_meta(target_outputs)
    palette = extract_active_colors(demos) if colors is None else tuple(sorted(set(colors)))
    atomic_ops = build_atomic_primitives(palette)
    ov_catalog = _build_canonical_overlay_catalog(atomic_ops, max_cost - 1)

    candidates_evaluated = 0
    states_expanded = 0

    id_p: Program = IdProg()
    candidates_evaluated += 1
    if _satisfies_all(demo_inputs, target_outputs):
        return SynthesisResult(
            program=id_p,
            mode="pucb_mcts",
            candidates_evaluated=candidates_evaluated,
            states_expanded=0,
            unique_states=1,
        )

    root_entry = _make_state_entry(id_p, demo_inputs)
    root = _MCTSNode(
        entry=root_entry,
        cost=0,
        reward=_grid_similarity_reward(demo_inputs, target_meta, 0),
    )

    state_table: dict[tuple[Grid, ...], _MCTSNode] = {demo_inputs: root}
    peers_by_shape: dict[tuple[tuple[int, int], ...], list[_StateEntry]] = {
        root_entry.shapes: [root_entry]
    }
    evaluated_canonical: set[Program] = {id_p}

    def _sync_node_edges(node: _MCTSNode) -> None:
        nonlocal states_expanded
        existing_progs = {e.canon_prog for e in node.edges}
        raw_edges: list[
            tuple[
                Literal["unary", "overlay_front", "overlay_back"],
                Program | _StateEntry,
                Program,
                float,
            ]
        ] = []

        if not node.initialized:
            node.initialized = True
            states_expanded += 1
            if node.cost < max_cost:
                next_cost = node.cost + 1
                skip_non_goal = node.entry.is_constant_per_demo and target_meta.has_multi_color_demo
                for op in atomic_ops:
                    if _is_noop_color_op(node.entry, op):
                        continue
                    raw_p = op if isinstance(node.entry.prog, IdProg) else seq(node.entry.prog, op)
                    canon_p = canonicalize(raw_p)
                    if (
                        step_count(canon_p) < next_cost
                        or canon_p in evaluated_canonical
                        or canon_p in existing_progs
                    ):
                        continue
                    can_goal = _can_match_target_in_one_unary_step(node.entry, op, target_meta)
                    if next_cost == max_cost and not can_goal:
                        continue
                    if not can_goal and skip_non_goal:
                        continue
                    existing_progs.add(canon_p)
                    logit = _action_prior_logit(node.entry, op, target_meta)
                    if can_goal:
                        logit += 1.0
                    raw_edges.append(("unary", op, canon_p, logit))

                # Sequential overlay step operators from non-root states
                if node.cost >= 1 and not skip_non_goal:
                    for ov_cost in range(2, max_cost - node.cost + 1):
                        total_c = node.cost + ov_cost
                        for ov_step in ov_catalog.get(ov_cost, ()):
                            preds = _predict_shapes_on_batch(ov_step, node.entry.shapes)
                            if preds is None:
                                continue
                            can_goal_ov = _preds_compatible_with_targets(preds, target_meta.shapes)
                            if total_c == max_cost and not can_goal_ov:
                                continue
                            canon_seq_ov = canonicalize(seq(node.entry.prog, ov_step))
                            if (
                                step_count(canon_seq_ov) < total_c
                                or canon_seq_ov in evaluated_canonical
                                or canon_seq_ov in existing_progs
                            ):
                                continue
                            existing_progs.add(canon_seq_ov)
                            logit_ov = _action_prior_logit(node.entry, ov_step, target_meta)
                            if can_goal_ov:
                                logit_ov += 1.2
                            raw_edges.append(("unary", ov_step, canon_seq_ov, logit_ov))

        same_shape_peers = peers_by_shape.get(node.entry.shapes, [])
        if node.synced_peer_count < len(same_shape_peers) and node.cost < max_cost:
            new_peers = same_shape_peers[node.synced_peer_count :]
            node.synced_peer_count = len(same_shape_peers)
            for peer in new_peers:
                if peer.prog == node.entry.prog:
                    continue
                ov_cost = node.cost + step_count(peer.prog) + 1
                if ov_cost > max_cost:
                    continue
                if node.entry.has_nonzero and node.entry.has_zero:
                    c_fb = canonicalize(OverlayNonzeroProg(front=node.entry.prog, back=peer.prog))
                    if (
                        step_count(c_fb) == ov_cost
                        and c_fb not in evaluated_canonical
                        and c_fb not in existing_progs
                    ):
                        can_g = _can_match_target_in_one_overlay(node.entry, peer, target_meta)
                        if ov_cost < max_cost or can_g:
                            existing_progs.add(c_fb)
                            raw_edges.append(("overlay_front", peer, c_fb, 1.4 if can_g else 0.4))
                if peer.has_nonzero and peer.has_zero:
                    c_bf = canonicalize(OverlayNonzeroProg(front=peer.prog, back=node.entry.prog))
                    if (
                        step_count(c_bf) == ov_cost
                        and c_bf not in evaluated_canonical
                        and c_bf not in existing_progs
                    ):
                        can_g = _can_match_target_in_one_overlay(peer, node.entry, target_meta)
                        if ov_cost < max_cost or can_g:
                            existing_progs.add(c_bf)
                            raw_edges.append(("overlay_back", peer, c_bf, 1.4 if can_g else 0.4))

        if raw_edges:
            max_logit = max(item[3] for item in raw_edges)
            exps = [math.exp(item[3] - max_logit) for item in raw_edges]
            denom = sum(exps)
            for (kind, payload, canon_p, _), weight in zip(raw_edges, exps, strict=True):
                node.edges.append(
                    _MCTSEdge(
                        action_kind=kind,
                        op_or_peer=payload,
                        canon_prog=canon_p,
                        prior=weight / denom,
                    )
                )
            active = [e for e in node.edges if not e.dead]
            if active:
                s_prior = sum(e.prior for e in active)
                if s_prior > 0:
                    for e in active:
                        e.prior /= s_prior

    def _is_node_exhausted(node: _MCTSNode, visiting: set[int]) -> bool:
        if node.cost >= max_cost:
            return True
        _sync_node_edges(node)
        nid = id(node)
        if nid in visiting:
            return True
        visiting.add(nid)
        for edge in node.edges:
            if edge.dead:
                continue
            if edge.visits == 0:
                visiting.remove(nid)
                return False
            if edge.child is not None and not _is_node_exhausted(edge.child, visiting):
                visiting.remove(nid)
                return False
            edge.dead = True
        visiting.remove(nid)
        return True

    for _ in range(max_simulations):
        if _is_node_exhausted(root, set()):
            break

        path: list[tuple[_MCTSNode, _MCTSEdge]] = []
        curr = root
        visited_in_rollout: set[int] = {id(root)}
        leaf_value = curr.reward

        while curr.cost < max_cost:
            _sync_node_edges(curr)
            best_edge: _MCTSEdge | None = None
            best_score = -1.0e9
            sqrt_parent = math.sqrt(1.0 + curr.visits)

            for edge in curr.edges:
                if edge.dead:
                    continue
                if edge.child is not None:
                    if id(edge.child) in visited_in_rollout:
                        continue
                    if _is_node_exhausted(edge.child, set(visited_in_rollout)):
                        edge.dead = True
                        continue
                u_score = c_puct * edge.prior * (sqrt_parent / (1.0 + edge.visits))
                q_est = curr.reward if edge.visits == 0 else edge.q_value
                score = q_est + u_score
                if score > best_score:
                    best_score = score
                    best_edge = edge

            if best_edge is None:
                break

            path.append((curr, best_edge))

            if best_edge.visits == 0:
                if best_edge.canon_prog in evaluated_canonical:
                    best_edge.dead = True
                    best_edge.visits = 1
                    break
                evaluated_canonical.add(best_edge.canon_prog)
                candidates_evaluated += 1
                if best_edge.action_kind == "unary":
                    assert not isinstance(best_edge.op_or_peer, _StateEntry)
                    new_out = _eval_on_grids(best_edge.op_or_peer, curr.entry.outputs)
                elif best_edge.action_kind == "overlay_front":
                    assert isinstance(best_edge.op_or_peer, _StateEntry)
                    new_out = _overlay_outputs(curr.entry.outputs, best_edge.op_or_peer.outputs)
                else:
                    assert isinstance(best_edge.op_or_peer, _StateEntry)
                    new_out = _overlay_outputs(best_edge.op_or_peer.outputs, curr.entry.outputs)

                if new_out is None:
                    best_edge.dead = True
                    best_edge.visits = 1
                    leaf_value = 0.0
                    break

                if _satisfies_all(new_out, target_outputs):
                    return SynthesisResult(
                        program=best_edge.canon_prog,
                        mode="pucb_mcts",
                        candidates_evaluated=candidates_evaluated,
                        states_expanded=states_expanded,
                        unique_states=len(state_table) + 1,
                    )

                new_cost = step_count(best_edge.canon_prog)
                existing = state_table.get(new_out)
                if existing is not None:
                    if new_cost < existing.cost:
                        new_entry = _make_state_entry(best_edge.canon_prog, new_out)
                        existing.entry = new_entry
                        existing.cost = new_cost
                        existing.initialized = False
                        existing.edges.clear()
                        existing.synced_peer_count = 0
                        peers_by_shape.setdefault(new_entry.shapes, []).append(new_entry)
                        best_edge.child = existing
                        leaf_value = existing.reward
                    else:
                        best_edge.dead = True
                        best_edge.visits = 1
                        leaf_value = existing.reward
                    break

                if new_cost >= max_cost:
                    best_edge.dead = True
                    best_edge.visits = 1
                    leaf_value = _grid_similarity_reward(new_out, target_meta, new_cost)
                    break

                child_entry = _make_state_entry(best_edge.canon_prog, new_out)
                child_node = _MCTSNode(
                    entry=child_entry,
                    cost=new_cost,
                    reward=_grid_similarity_reward(new_out, target_meta, new_cost),
                )
                state_table[new_out] = child_node
                peers_by_shape.setdefault(child_entry.shapes, []).append(child_entry)
                best_edge.child = child_node
                leaf_value = child_node.reward
                break

            assert best_edge.child is not None
            curr = best_edge.child
            visited_in_rollout.add(id(curr))
            leaf_value = curr.reward

        root.visits += 1
        for parent_node, edge in reversed(path):
            edge.visits += 1
            if edge.child is not None:
                edge.child.visits += 1
            mean_update = edge.q_value + (leaf_value - edge.q_value) / edge.visits
            edge.q_value = max(mean_update, 0.7 * leaf_value + 0.3 * mean_update)
            parent_node.reward = max(parent_node.reward, 0.95 * leaf_value)

    return SynthesisResult(
        program=None,
        mode="pucb_mcts",
        candidates_evaluated=candidates_evaluated,
        states_expanded=states_expanded,
        unique_states=len(state_table),
    )


def synthesize_program(
    demos: Sequence[DemoPair] | Sequence[tuple[Grid, Grid]],
    *,
    mode: SearchMode = "pruned_mdl",
    max_cost: int = 4,
    colors: Sequence[int] | None = None,
) -> SynthesisResult:
    """Synthesize a compositional 2D grid program from input-output demonstration pairs."""
    normalized_demos = [
        d if isinstance(d, DemoPair) else DemoPair(inp=d[0], out=d[1]) for d in demos
    ]
    if mode == "unpruned_bfs":
        return unpruned_mdl_search(normalized_demos, max_cost=max_cost, colors=colors)
    if mode == "pruned_mdl":
        return pruned_mdl_search(normalized_demos, max_cost=max_cost, colors=colors)
    if mode == "pucb_mcts":
        return pucb_mcts_search(normalized_demos, max_cost=max_cost, colors=colors)
    raise ValueError(f"Unsupported search mode: {mode!r}")
