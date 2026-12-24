"""Tests for 2D discrete Grid representation, D4 dihedral laws, and invariants."""

from __future__ import annotations

import pytest

from compositional_grid_synth import (
    D4Op,
    Grid,
    GridShapeError,
    color_histogram,
    crop_nonzero_bbox,
    distinct_colors,
    flip_h,
    flip_v,
    mask_color,
    nonzero_count,
    overlay_nonzero,
    palette_bound,
    recolor,
    rot90,
    rot180,
    rot270,
    shape_compatible,
    tile_2x2,
    transpose,
)
from compositional_grid_synth.grid import apply_d4_code


def test_grid_validation_and_out_of_bounds_padding() -> None:
    g = Grid.from_rows([[1, 2, 0], [0, 3, 4]])
    assert g.shape == (2, 3)
    assert g.area == 6
    assert g.cell(0, 1) == 2
    assert g.cell(-1, 0) == 0
    assert g.cell(2, 0) == 0
    assert g.cell(0, 3) == 0
    assert g.to_rows() == [[1, 2, 0], [0, 3, 4]]

    empty_rect = Grid.from_rows([], width=4)
    assert empty_rect.shape == (0, 4)
    assert rot90(empty_rect).shape == (4, 0)
    assert rot90(rot90(rot90(rot90(empty_rect)))) == empty_rect

    with pytest.raises(GridShapeError):
        Grid.from_rows([[1, 2], [3]])

    with pytest.raises(ValueError):
        Grid.from_rows([[1, -1]])


def test_d4_involution_and_order_laws() -> None:
    grids = [
        Grid.from_rows([[1, 2, 3], [4, 0, 5]]),
        Grid.from_rows([[1, 0, 2], [3, 4, 0], [0, 5, 1]]),
        Grid.from_rows([], width=3),
    ]
    for g in grids:
        assert rot90(rot90(g)) == rot180(g)
        assert rot90(rot180(g)) == rot270(g)
        assert rot90(rot90(rot90(rot90(g)))) == g
        assert rot180(rot180(g)) == g
        assert flip_h(flip_h(g)) == g
        assert flip_v(flip_v(g)) == g
        assert transpose(transpose(g)) == g
        assert rot90(flip_h(g)) == flip_h(rot270(g))
        assert flip_h(rot90(g)) == transpose(g)
        assert rot180(flip_h(g)) == flip_v(g)


def test_d4_group_algebra_isomorphism() -> None:
    g = Grid.from_rows(
        [
            [1, 2, 3, 0],
            [4, 0, 5, 2],
            [0, 6, 1, 7],
        ]
    )
    outcomes = {op: apply_d4_code(g, *op.code) for op in D4Op}
    assert len(set(outcomes.values())) == 8

    for a in D4Op:
        for b in D4Op:
            composed = a.compose(b)
            lhs = apply_d4_code(g, *composed.code)
            rhs = apply_d4_code(apply_d4_code(g, *a.code), *b.code)
            assert lhs == rhs


def test_d4_preserves_area_histogram_and_nonzero_count() -> None:
    g = Grid.from_rows([[0, 1, 2, 2], [3, 0, 1, 4], [2, 2, 0, 1]])
    base_hist = color_histogram(g)
    base_nz = nonzero_count(g)
    base_colors = distinct_colors(g)

    for op in D4Op:
        transformed = apply_d4_code(g, *op.code)
        assert transformed.area == g.area
        assert color_histogram(transformed) == base_hist
        assert nonzero_count(transformed) == base_nz
        assert distinct_colors(transformed) == base_colors
        assert shape_compatible(g, transformed)
        assert palette_bound(g, transformed)


def test_recolor_and_mask_color_identities() -> None:
    g = Grid.from_rows([[0, 1, 2], [2, 3, 1]])
    assert recolor(2, 2, g) == g
    assert recolor(1, 4, recolor(1, 2, g)) == recolor(1, 2, g)
    assert mask_color(2, mask_color(2, g)) == mask_color(2, g)
    assert mask_color(3, mask_color(2, g)) == mask_color(0, g)
    assert recolor(3, 5, mask_color(2, g)) == mask_color(2, g)

    for c in range(5):
        masked = mask_color(c, g)
        assert nonzero_count(masked) <= nonzero_count(g)
        assert palette_bound(g, masked)


def test_crop_nonzero_bbox_idempotence_and_d4_commutation() -> None:
    g = Grid.from_rows(
        [
            [0, 0, 0, 0, 0],
            [0, 1, 2, 0, 0],
            [0, 0, 3, 4, 0],
            [0, 0, 0, 0, 0],
        ]
    )
    cropped = crop_nonzero_bbox(g)
    assert cropped == Grid.from_rows([[1, 2, 0], [0, 3, 4]])
    assert crop_nonzero_bbox(cropped) == cropped

    zero_grid = Grid.from_rows([[0, 0, 0], [0, 0, 0]])
    assert crop_nonzero_bbox(zero_grid) == zero_grid

    for op in D4Op:
        lhs = apply_d4_code(crop_nonzero_bbox(g), *op.code)
        rhs = crop_nonzero_bbox(apply_d4_code(g, *op.code))
        assert lhs == rhs


def test_tile_2x2_dimensions_and_d4_commutation() -> None:
    g = Grid.from_rows([[1, 2, 0], [0, 3, 1]])
    tiled = tile_2x2(g)
    assert tiled.shape == (4, 6)
    assert tiled.area == 4 * g.area
    assert nonzero_count(tiled) == 4 * nonzero_count(g)

    for op in D4Op:
        lhs = apply_d4_code(tile_2x2(g), *op.code)
        rhs = tile_2x2(apply_d4_code(g, *op.code))
        assert lhs == rhs


def test_overlay_nonzero_priority_associativity_and_shape_mismatch() -> None:
    a = Grid.from_rows([[1, 0, 2], [0, 0, 3]])
    b = Grid.from_rows([[4, 5, 0], [0, 6, 7]])
    c = Grid.from_rows([[8, 0, 9], [2, 1, 0]])

    ab = overlay_nonzero(a, b)
    assert ab == Grid.from_rows([[1, 5, 2], [0, 6, 3]])
    assert overlay_nonzero(a, a) == a
    assert overlay_nonzero(overlay_nonzero(a, b), c) == overlay_nonzero(a, overlay_nonzero(b, c))

    with pytest.raises(GridShapeError):
        overlay_nonzero(a, rot90(a))
