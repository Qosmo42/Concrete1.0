"""Differential equivalence, cost-monotonicity, and idempotence tests for canonicalize."""

from __future__ import annotations

import random

from compositional_grid_synth import (
    Grid,
    GridShapeError,
    Program,
    ast_cost,
    canonicalize,
    crop_nonzero_bbox,
    eval_program,
    flip_h,
    flip_v,
    format_program,
    id_prog,
    is_canonical,
    mask_color,
    overlay_nonzero,
    recolor,
    rot90,
    rot180,
    rot270,
    seq,
    step_count,
    tile_2x2,
    transpose,
)


def test_canonicalizer_exact_lean_rewrite_rules() -> None:
    assert canonicalize(seq(rot90(), rot90())) == rot180()
    assert canonicalize(seq(rot90(), rot90(), rot90(), rot90())) == id_prog()
    assert canonicalize(seq(flip_h(), flip_h())) == id_prog()
    assert canonicalize(seq(flip_v(), flip_v())) == id_prog()
    assert canonicalize(seq(transpose(), transpose())) == id_prog()
    assert canonicalize(seq(flip_h(), rot90())) == seq(rot270(), flip_h())
    assert canonicalize(seq(rot90(), flip_h())) == transpose()
    assert canonicalize(seq(id_prog(), rot90(), id_prog())) == rot90()
    assert canonicalize(recolor(3, 3)) == id_prog()
    assert canonicalize(seq(mask_color(2), mask_color(2))) == mask_color(2)
    assert canonicalize(seq(mask_color(1), mask_color(2))) == mask_color(0)
    assert canonicalize(seq(mask_color(2), recolor(3, 4))) == mask_color(2)
    assert canonicalize(seq(recolor(1, 2), recolor(1, 3))) == recolor(1, 2)
    assert canonicalize(seq(rot90(), recolor(1, 2), rot90())) == seq(rot180(), recolor(1, 2))


def test_ast_cost_strictly_positive_on_non_id() -> None:
    assert ast_cost(id_prog()) == 0
    assert step_count(id_prog()) == 0

    non_id_programs: list[Program] = [
        rot90(),
        rot180(),
        rot270(),
        flip_h(),
        flip_v(),
        transpose(),
        recolor(1, 1),
        mask_color(1),
        crop_nonzero_bbox(),
        tile_2x2(),
        seq(id_prog(), id_prog()),
        overlay_nonzero(id_prog(), id_prog()),
    ]
    for p in non_id_programs:
        assert ast_cost(p) > 0


def _random_program(rng: random.Random, max_depth: int) -> Program:
    primitives: list[Program] = [
        id_prog(),
        rot90(),
        rot180(),
        rot270(),
        flip_h(),
        flip_v(),
        transpose(),
        crop_nonzero_bbox(),
        tile_2x2(),
        recolor(rng.randint(0, 3), rng.randint(0, 3)),
        mask_color(rng.randint(0, 3)),
    ]
    if max_depth <= 1 or rng.random() < 0.35:
        return rng.choice(primitives)
    choice = rng.random()
    if choice < 0.72:
        left = _random_program(rng, max_depth - 1)
        right = _random_program(rng, max_depth - 1)
        return seq(left, right)
    front = _random_program(rng, max_depth - 1)
    back = _random_program(rng, max_depth - 1)
    return overlay_nonzero(front, back)


def _eval_or_shape_error(prog: Program, grid: Grid) -> Grid | str:
    try:
        return eval_program(prog, grid)
    except GridShapeError:
        return "SHAPE_ERROR"


def test_randomized_differential_canonicalizer_equivalence() -> None:
    rng = random.Random(20261220)
    test_grids = [
        Grid.from_rows([[0, 1, 2], [2, 3, 0], [1, 0, 3]]),
        Grid.from_rows([[1, 2, 0, 3], [0, 1, 2, 0]]),
        Grid.from_rows([[0, 0, 0, 0], [0, 2, 1, 0], [0, 0, 0, 0]]),
        Grid.from_rows([[0, 0, 0], [0, 0, 0]]),
        Grid.from_rows([[1, 1], [1, 1]]),
        Grid.from_rows([[3]]),
        Grid.from_rows([], width=3),
        Grid.from_rows([], width=0),
    ]

    for _ in range(400):
        prog = _random_program(rng, max_depth=4)
        canon = canonicalize(prog)

        assert ast_cost(canon) <= ast_cost(prog)
        assert step_count(canon) <= step_count(prog)
        assert canonicalize(canon) == canon
        assert is_canonical(canon)

        for grid in test_grids:
            raw_out = _eval_or_shape_error(prog, grid)
            canon_out = _eval_or_shape_error(canon, grid)
            assert canon_out == raw_out


def test_overlay_canonicalization_preserves_rectangular_shape_checks() -> None:
    rect = Grid.from_rows([[1, 2, 0], [0, 1, 2]])
    bad_overlay = overlay_nonzero(mask_color(0), rot90())
    canon = canonicalize(bad_overlay)
    assert _eval_or_shape_error(bad_overlay, rect) == "SHAPE_ERROR"
    assert _eval_or_shape_error(canon, rect) == "SHAPE_ERROR"


def test_format_program_output() -> None:
    p = seq(crop_nonzero_bbox(), overlay_nonzero(id_prog(), flip_h()), tile_2x2())
    assert format_program(p) == "seq(crop_nonzero_bbox, overlay_nonzero(id, flip_h), tile_2x2)"


def test_overloaded_dsl_builders_grid_vs_program() -> None:
    g = Grid.from_rows([[0, 1, 2], [0, 0, 1]])
    p = seq(crop_nonzero_bbox(), flip_v(), recolor(1, 3))
    direct = recolor(1, 3, flip_v(crop_nonzero_bbox(g)))
    assert eval_program(p, g) == direct
