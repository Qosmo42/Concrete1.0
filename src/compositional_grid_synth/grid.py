"""Immutable 2D discrete grids, spatial/color primitives, and reachability invariants."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass


class GridShapeError(ValueError):
    """Raised when a grid operation receives incompatible grid dimensions."""


@dataclass(frozen=True, slots=True)
class Grid:
    """Finite 2D discrete grid over non-negative integer colors."""

    height: int
    width: int
    cells: tuple[tuple[int, ...], ...]

    def __post_init__(self) -> None:
        if self.height < 0 or self.width < 0:
            raise GridShapeError(f"Negative grid dimensions: ({self.height}, {self.width})")
        if self.height == 0:
            if len(self.cells) != 0:
                raise GridShapeError("Zero-height grid must have an empty row tuple.")
            return
        if len(self.cells) != self.height:
            raise GridShapeError(f"Expected {self.height} rows, received {len(self.cells)} rows.")
        for row in self.cells:
            if len(row) != self.width:
                raise GridShapeError(f"Expected row width {self.width}, received width {len(row)}.")
            for val in row:
                if val < 0:
                    raise ValueError(f"Grid color values must be non-negative, got {val}.")

    @classmethod
    def from_rows(cls, rows: Sequence[Sequence[int]], *, width: int | None = None) -> Grid:
        """Construct a validated Grid from nested integer sequences."""
        height = len(rows)
        if height == 0:
            inferred_width = 0 if width is None else width
            return cls(height=0, width=inferred_width, cells=())
        row_tuples = tuple(tuple(int(v) for v in row) for row in rows)
        inferred_width = len(row_tuples[0]) if width is None else width
        return cls(height=height, width=inferred_width, cells=row_tuples)

    @classmethod
    def of_fn(cls, height: int, width: int, fn: Callable[[int, int], int]) -> Grid:
        """Construct a Grid of shape (height, width) from a coordinate function."""
        if height < 0 or width < 0:
            raise GridShapeError(f"Negative grid dimensions: ({height}, {width})")
        if height == 0:
            return cls(height=0, width=width, cells=())
        cells = tuple(tuple(int(fn(r, c)) for c in range(width)) for r in range(height))
        return cls(height=height, width=width, cells=cells)

    @property
    def shape(self) -> tuple[int, int]:
        """Return (height, width)."""
        return (self.height, self.width)

    @property
    def area(self) -> int:
        """Return total cell count height * width."""
        return self.height * self.width

    def cell(self, row: int, col: int) -> int:
        """Return cell color at (row, col), or 0 outside bounds (matching Lean Grid.oob)."""
        if 0 <= row < self.height and 0 <= col < self.width:
            return self.cells[row][col]
        return 0

    def to_rows(self) -> list[list[int]]:
        """Convert to mutable nested Python lists."""
        return [list(row) for row in self.cells]


def apply_d4_code(grid: Grid, swap: bool, neg_r: bool, neg_c: bool) -> Grid:
    """Apply semi-direct product D4 transformation (swap, neg_r, neg_c) matching Lean."""
    out_h = grid.width if swap else grid.height
    out_w = grid.height if swap else grid.width
    if out_h == 0:
        return Grid(height=0, width=out_w, cells=())
    h = grid.height
    w = grid.width
    src = grid.cells
    rows: list[tuple[int, ...]] = []
    for r in range(out_h):
        row_vals: list[int] = []
        for c in range(out_w):
            r0 = c if swap else r
            c0 = r if swap else c
            sr = (h - 1 - r0) if neg_r else r0
            sc = (w - 1 - c0) if neg_c else c0
            row_vals.append(src[sr][sc])
        rows.append(tuple(row_vals))
    return Grid(height=out_h, width=out_w, cells=tuple(rows))


def rot90_grid(grid: Grid) -> Grid:
    """Clockwise 90-degree rotation ((H, W) -> (W, H))."""
    return apply_d4_code(grid, swap=True, neg_r=True, neg_c=False)


def rot180_grid(grid: Grid) -> Grid:
    """180-degree rotation ((H, W) -> (H, W))."""
    return apply_d4_code(grid, swap=False, neg_r=True, neg_c=True)


def rot270_grid(grid: Grid) -> Grid:
    """Clockwise 270-degree rotation ((H, W) -> (W, H))."""
    return apply_d4_code(grid, swap=True, neg_r=False, neg_c=True)


def flip_h_grid(grid: Grid) -> Grid:
    """Horizontal left-right reflection ((H, W) -> (H, W))."""
    return apply_d4_code(grid, swap=False, neg_r=False, neg_c=True)


def flip_v_grid(grid: Grid) -> Grid:
    """Vertical top-bottom reflection ((H, W) -> (H, W))."""
    return apply_d4_code(grid, swap=False, neg_r=True, neg_c=False)


def transpose_grid(grid: Grid) -> Grid:
    """Main-diagonal matrix transpose ((H, W) -> (W, H))."""
    return apply_d4_code(grid, swap=True, neg_r=False, neg_c=False)


def recolor_grid(grid: Grid, src: int, dst: int) -> Grid:
    """Replace all cells equal to src with dst."""
    if src < 0 or dst < 0:
        raise ValueError("Colors must be non-negative integers.")
    if src == dst or grid.height == 0 or grid.width == 0:
        return grid
    cells = tuple(tuple(dst if v == src else v for v in row) for row in grid.cells)
    return Grid(height=grid.height, width=grid.width, cells=cells)


def mask_color_grid(grid: Grid, color: int) -> Grid:
    """Keep cells equal to color and zero out all other cells."""
    if color < 0:
        raise ValueError("Color must be a non-negative integer.")
    if grid.height == 0 or grid.width == 0:
        return grid
    cells = tuple(tuple(v if v == color else 0 for v in row) for row in grid.cells)
    return Grid(height=grid.height, width=grid.width, cells=cells)


def crop_nonzero_bbox_grid(grid: Grid) -> Grid:
    """Crop grid to minimal axis-aligned bounding box of nonzero cells.

    Returns the grid unchanged if no nonzero cells exist.
    """
    if grid.height == 0 or grid.width == 0:
        return grid
    r_min = grid.height
    r_max = -1
    c_min = grid.width
    c_max = -1
    for r, row in enumerate(grid.cells):
        for c, val in enumerate(row):
            if val != 0:
                if r < r_min:
                    r_min = r
                if r > r_max:
                    r_max = r
                if c < c_min:
                    c_min = c
                if c > c_max:
                    c_max = c
    if r_max < 0:
        return grid
    new_h = r_max - r_min + 1
    new_w = c_max - c_min + 1
    if new_h == grid.height and new_w == grid.width:
        return grid
    cropped = tuple(row[c_min : c_max + 1] for row in grid.cells[r_min : r_max + 1])
    return Grid(height=new_h, width=new_w, cells=cropped)


def tile_2x2_grid(grid: Grid) -> Grid:
    """Tile an H x W grid into a 2H x 2W 2x2 block."""
    out_h = 2 * grid.height
    out_w = 2 * grid.width
    if out_h == 0:
        return Grid(height=0, width=out_w, cells=())
    doubled_rows = tuple(row + row for row in grid.cells)
    return Grid(height=out_h, width=out_w, cells=doubled_rows + doubled_rows)


def overlay_nonzero_grid(front: Grid, back: Grid) -> Grid:
    """Overlay nonzero cells of front onto back (requires matching dimensions)."""
    if front.shape != back.shape:
        raise GridShapeError(
            f"overlay_nonzero requires equal grid shapes, got {front.shape} vs {back.shape}."
        )
    if front.height == 0 or front.width == 0:
        return front
    cells = tuple(
        tuple(fv if fv != 0 else bv for fv, bv in zip(frow, brow, strict=True))
        for frow, brow in zip(front.cells, back.cells, strict=True)
    )
    return Grid(height=front.height, width=front.width, cells=cells)


def color_histogram(grid: Grid) -> dict[int, int]:
    """Count exact occurrences of each color in grid."""
    counts: dict[int, int] = {}
    for row in grid.cells:
        for val in row:
            counts[val] = counts.get(val, 0) + 1
    return counts


def nonzero_count(grid: Grid) -> int:
    """Count nonzero foreground cells in grid."""
    return sum(1 for row in grid.cells for val in row if val != 0)


def distinct_colors(grid: Grid) -> frozenset[int]:
    """Return set of distinct cell values present in grid."""
    return frozenset(val for row in grid.cells for val in row)


def shape_compatible(src: Grid, dst: Grid) -> bool:
    """Check D4 orientation shape compatibility matching Lean shapeCompatible."""
    return (dst.height == src.height and dst.width == src.width) or (
        dst.height == src.width and dst.width == src.height
    )


def palette_bound(src: Grid, dst: Grid) -> bool:
    """Check distinct-color upper bound matching Lean paletteBound."""
    return len(distinct_colors(dst)) <= len(distinct_colors(src))
