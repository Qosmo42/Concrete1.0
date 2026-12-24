"""Compositional 2D-grid program AST, evaluation, D4 algebra, and canonical normalizer."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import TypeAlias, overload

from compositional_grid_synth.grid import (
    Grid,
    crop_nonzero_bbox_grid,
    flip_h_grid,
    flip_v_grid,
    mask_color_grid,
    overlay_nonzero_grid,
    recolor_grid,
    rot90_grid,
    rot180_grid,
    rot270_grid,
    tile_2x2_grid,
    transpose_grid,
)


class D4Op(Enum):
    """8-element dihedral symmetry group D4 matching CompositionalGridSynth.D4Op in Lean 4."""

    ID = (False, False, False)
    FLIP_H = (False, False, True)
    FLIP_V = (False, True, False)
    ROT180 = (False, True, True)
    TRANSPOSE = (True, False, False)
    ROT270 = (True, False, True)
    ROT90 = (True, True, False)
    ANTI_TRANSPOSE = (True, True, True)

    @property
    def code(self) -> tuple[bool, bool, bool]:
        """Return (swap, neg_r, neg_c) semi-direct product representation."""
        return self.value

    @classmethod
    def from_code(cls, swap: bool, neg_r: bool, neg_c: bool) -> D4Op:
        """Lookup D4Op from its unique 3-bit code."""
        return _CODE_TO_D4[(swap, neg_r, neg_c)]

    def compose(self, nxt: D4Op) -> D4Op:
        """Pipeline composition (self followed by nxt), matching Lean D4Op.seq."""
        s1, nr1, nc1 = self.code
        s2, nr2, nc2 = nxt.code
        swap_out = s1 ^ s2
        neg_r_out = (nr1 ^ nc2) if s1 else (nr1 ^ nr2)
        neg_c_out = (nc1 ^ nr2) if s1 else (nc1 ^ nc2)
        return D4Op.from_code(swap_out, neg_r_out, neg_c_out)


_CODE_TO_D4: dict[tuple[bool, bool, bool], D4Op] = {op.value: op for op in D4Op}


@dataclass(frozen=True, slots=True)
class IdProg:
    """Identity grid program."""


@dataclass(frozen=True, slots=True)
class Rot90Prog:
    """Clockwise 90-degree rotation program."""


@dataclass(frozen=True, slots=True)
class Rot180Prog:
    """180-degree rotation program."""


@dataclass(frozen=True, slots=True)
class Rot270Prog:
    """Clockwise 270-degree rotation program."""


@dataclass(frozen=True, slots=True)
class FlipHProg:
    """Horizontal left-right reflection program."""


@dataclass(frozen=True, slots=True)
class FlipVProg:
    """Vertical top-bottom reflection program."""


@dataclass(frozen=True, slots=True)
class TransposeProg:
    """Main-diagonal transpose program."""


@dataclass(frozen=True, slots=True)
class RecolorProg:
    """Pointwise color replacement program."""

    src: int
    dst: int

    def __post_init__(self) -> None:
        if self.src < 0 or self.dst < 0:
            raise ValueError("Recolor colors must be non-negative integers.")


@dataclass(frozen=True, slots=True)
class MaskColorProg:
    """Pointwise single-color foreground mask program."""

    color: int

    def __post_init__(self) -> None:
        if self.color < 0:
            raise ValueError("Mask color must be a non-negative integer.")


@dataclass(frozen=True, slots=True)
class CropNonzeroBboxProg:
    """Minimal nonzero bounding-box crop program."""


@dataclass(frozen=True, slots=True)
class Tile2x2Prog:
    """2x2 spatial tiling program."""


@dataclass(frozen=True, slots=True)
class OverlayNonzeroProg:
    """Foreground-priority overlay combinator over two subprograms."""

    front: Program
    back: Program


@dataclass(frozen=True, slots=True)
class SeqProg:
    """Sequential composition executing first then second."""

    first: Program
    second: Program


Program: TypeAlias = (
    IdProg
    | Rot90Prog
    | Rot180Prog
    | Rot270Prog
    | FlipHProg
    | FlipVProg
    | TransposeProg
    | RecolorProg
    | MaskColorProg
    | CropNonzeroBboxProg
    | Tile2x2Prog
    | OverlayNonzeroProg
    | SeqProg
)


def id_prog() -> IdProg:
    """Construct identity program."""
    return IdProg()


@overload
def rot90() -> Rot90Prog: ...


@overload
def rot90(grid: Grid) -> Grid: ...


def rot90(grid: Grid | None = None) -> Rot90Prog | Grid:
    """Construct rot90 program or apply rot90 directly to a Grid."""
    if grid is None:
        return Rot90Prog()
    return rot90_grid(grid)


@overload
def rot180() -> Rot180Prog: ...


@overload
def rot180(grid: Grid) -> Grid: ...


def rot180(grid: Grid | None = None) -> Rot180Prog | Grid:
    """Construct rot180 program or apply rot180 directly to a Grid."""
    if grid is None:
        return Rot180Prog()
    return rot180_grid(grid)


@overload
def rot270() -> Rot270Prog: ...


@overload
def rot270(grid: Grid) -> Grid: ...


def rot270(grid: Grid | None = None) -> Rot270Prog | Grid:
    """Construct rot270 program or apply rot270 directly to a Grid."""
    if grid is None:
        return Rot270Prog()
    return rot270_grid(grid)


@overload
def flip_h() -> FlipHProg: ...


@overload
def flip_h(grid: Grid) -> Grid: ...


def flip_h(grid: Grid | None = None) -> FlipHProg | Grid:
    """Construct flip_h program or apply flip_h directly to a Grid."""
    if grid is None:
        return FlipHProg()
    return flip_h_grid(grid)


@overload
def flip_v() -> FlipVProg: ...


@overload
def flip_v(grid: Grid) -> Grid: ...


def flip_v(grid: Grid | None = None) -> FlipVProg | Grid:
    """Construct flip_v program or apply flip_v directly to a Grid."""
    if grid is None:
        return FlipVProg()
    return flip_v_grid(grid)


@overload
def transpose() -> TransposeProg: ...


@overload
def transpose(grid: Grid) -> Grid: ...


def transpose(grid: Grid | None = None) -> TransposeProg | Grid:
    """Construct transpose program or apply transpose directly to a Grid."""
    if grid is None:
        return TransposeProg()
    return transpose_grid(grid)


@overload
def recolor(src: int, dst: int) -> RecolorProg: ...


@overload
def recolor(src: int, dst: int, grid: Grid) -> Grid: ...


def recolor(src: int, dst: int, grid: Grid | None = None) -> RecolorProg | Grid:
    """Construct recolor(src, dst) program or apply it directly to a Grid."""
    if grid is None:
        return RecolorProg(src=src, dst=dst)
    return recolor_grid(grid, src=src, dst=dst)


@overload
def mask_color(color: int) -> MaskColorProg: ...


@overload
def mask_color(color: int, grid: Grid) -> Grid: ...


def mask_color(color: int, grid: Grid | None = None) -> MaskColorProg | Grid:
    """Construct mask_color(color) program or apply it directly to a Grid."""
    if grid is None:
        return MaskColorProg(color=color)
    return mask_color_grid(grid, color=color)


@overload
def crop_nonzero_bbox() -> CropNonzeroBboxProg: ...


@overload
def crop_nonzero_bbox(grid: Grid) -> Grid: ...


def crop_nonzero_bbox(grid: Grid | None = None) -> CropNonzeroBboxProg | Grid:
    """Construct crop_nonzero_bbox program or apply it directly to a Grid."""
    if grid is None:
        return CropNonzeroBboxProg()
    return crop_nonzero_bbox_grid(grid)


@overload
def tile_2x2() -> Tile2x2Prog: ...


@overload
def tile_2x2(grid: Grid) -> Grid: ...


def tile_2x2(grid: Grid | None = None) -> Tile2x2Prog | Grid:
    """Construct tile_2x2 program or apply it directly to a Grid."""
    if grid is None:
        return Tile2x2Prog()
    return tile_2x2_grid(grid)


@overload
def overlay_nonzero(front: Program, back: Program) -> OverlayNonzeroProg: ...


@overload
def overlay_nonzero(front: Grid, back: Grid) -> Grid: ...


def overlay_nonzero(front: Program | Grid, back: Program | Grid) -> OverlayNonzeroProg | Grid:
    """Construct overlay_nonzero combinator program or overlay two Grids directly."""
    if isinstance(front, Grid) and isinstance(back, Grid):
        return overlay_nonzero_grid(front, back)
    if not isinstance(front, Grid) and not isinstance(back, Grid):
        return OverlayNonzeroProg(front=front, back=back)
    raise TypeError("overlay_nonzero arguments must both be Grid or both be Program.")


def seq(*programs: Program) -> Program:
    """Build a right-associated sequential program (IdProg if empty)."""
    if not programs:
        return IdProg()
    acc = programs[-1]
    for prog in reversed(programs[:-1]):
        acc = SeqProg(first=prog, second=acc)
    return acc


def eval_program(prog: Program, grid: Grid) -> Grid:
    """Evaluate a compositional grid program on an input Grid."""
    if isinstance(prog, IdProg):
        return grid
    if isinstance(prog, Rot90Prog):
        return rot90_grid(grid)
    if isinstance(prog, Rot180Prog):
        return rot180_grid(grid)
    if isinstance(prog, Rot270Prog):
        return rot270_grid(grid)
    if isinstance(prog, FlipHProg):
        return flip_h_grid(grid)
    if isinstance(prog, FlipVProg):
        return flip_v_grid(grid)
    if isinstance(prog, TransposeProg):
        return transpose_grid(grid)
    if isinstance(prog, RecolorProg):
        return recolor_grid(grid, prog.src, prog.dst)
    if isinstance(prog, MaskColorProg):
        return mask_color_grid(grid, prog.color)
    if isinstance(prog, CropNonzeroBboxProg):
        return crop_nonzero_bbox_grid(grid)
    if isinstance(prog, Tile2x2Prog):
        return tile_2x2_grid(grid)
    if isinstance(prog, OverlayNonzeroProg):
        front_grid = eval_program(prog.front, grid)
        back_grid = eval_program(prog.back, grid)
        return overlay_nonzero_grid(front_grid, back_grid)
    if isinstance(prog, SeqProg):
        mid = eval_program(prog.first, grid)
        return eval_program(prog.second, mid)
    raise TypeError(f"Unsupported program node: {prog!r}")


def ast_cost(prog: Program) -> int:
    """Description-length AST cost matching Lean CompositionalGridSynth.cost.

    Strictly positive on every non-IdProg program.
    """
    if isinstance(prog, IdProg):
        return 0
    if isinstance(prog, SeqProg):
        return ast_cost(prog.first) + ast_cost(prog.second) + 1
    if isinstance(prog, OverlayNonzeroProg):
        return ast_cost(prog.front) + ast_cost(prog.back) + 1
    return 1


def step_count(prog: Program) -> int:
    """MDL primitive/combinator step depth (0 for IdProg, additive across SeqProg)."""
    if isinstance(prog, IdProg):
        return 0
    if isinstance(prog, SeqProg):
        return step_count(prog.first) + step_count(prog.second)
    if isinstance(prog, OverlayNonzeroProg):
        return step_count(prog.front) + step_count(prog.back) + 1
    return 1


def format_program(prog: Program) -> str:
    """Format a Program into a compact human-readable expression."""
    if isinstance(prog, IdProg):
        return "id"
    if isinstance(prog, Rot90Prog):
        return "rot90"
    if isinstance(prog, Rot180Prog):
        return "rot180"
    if isinstance(prog, Rot270Prog):
        return "rot270"
    if isinstance(prog, FlipHProg):
        return "flip_h"
    if isinstance(prog, FlipVProg):
        return "flip_v"
    if isinstance(prog, TransposeProg):
        return "transpose"
    if isinstance(prog, RecolorProg):
        return f"recolor({prog.src}, {prog.dst})"
    if isinstance(prog, MaskColorProg):
        return f"mask_color({prog.color})"
    if isinstance(prog, CropNonzeroBboxProg):
        return "crop_nonzero_bbox"
    if isinstance(prog, Tile2x2Prog):
        return "tile_2x2"
    if isinstance(prog, OverlayNonzeroProg):
        return f"overlay_nonzero({format_program(prog.front)}, {format_program(prog.back)})"
    steps = _flatten_seq_raw(prog)
    return "seq(" + ", ".join(format_program(s) for s in steps) + ")"


def _prog_to_d4(prog: Program) -> D4Op | None:
    if isinstance(prog, IdProg):
        return D4Op.ID
    if isinstance(prog, Rot90Prog):
        return D4Op.ROT90
    if isinstance(prog, Rot180Prog):
        return D4Op.ROT180
    if isinstance(prog, Rot270Prog):
        return D4Op.ROT270
    if isinstance(prog, FlipHProg):
        return D4Op.FLIP_H
    if isinstance(prog, FlipVProg):
        return D4Op.FLIP_V
    if isinstance(prog, TransposeProg):
        return D4Op.TRANSPOSE
    return None


def _d4_to_tokens(op: D4Op) -> list[Program]:
    """Emit canonical token sequence for D4Op matching Lean D4Op.toProgs."""
    if op is D4Op.ID:
        return []
    if op is D4Op.ROT90:
        return [Rot90Prog()]
    if op is D4Op.ROT180:
        return [Rot180Prog()]
    if op is D4Op.ROT270:
        return [Rot270Prog()]
    if op is D4Op.FLIP_H:
        return [FlipHProg()]
    if op is D4Op.FLIP_V:
        return [FlipVProg()]
    if op is D4Op.TRANSPOSE:
        return [TransposeProg()]
    return [Rot270Prog(), FlipHProg()]


_ColorToken: TypeAlias = RecolorProg | MaskColorProg


def _insert_color_op(rest: list[_ColorToken], op: _ColorToken) -> list[_ColorToken]:
    """Prepend op onto reduced ColorOp suffix, matching Lean insertColorOp."""
    if not rest:
        if isinstance(op, RecolorProg) and op.src == op.dst:
            return []
        return [op]
    head = rest[0]
    tail = rest[1:]
    if isinstance(op, RecolorProg):
        if op.src == op.dst:
            return rest
        if isinstance(head, RecolorProg) and op.src == head.src:
            return _insert_color_op(tail, op)
        return [op, *rest]
    if isinstance(head, MaskColorProg):
        if op.color == head.color:
            return [op, *tail]
        return _insert_color_op(tail, MaskColorProg(0))
    if head.src != op.color and head.src != 0:
        return _insert_color_op(tail, op)
    return [op, *rest]


def _reduce_color_ops(ops: list[_ColorToken]) -> list[_ColorToken]:
    """Right-to-left algebraic reduction matching Lean reduceColorOps."""
    acc: list[_ColorToken] = []
    for op in reversed(ops):
        acc = _insert_color_op(acc, op)
    return acc


def _flatten_seq_raw(prog: Program) -> list[Program]:
    if isinstance(prog, IdProg):
        return []
    if isinstance(prog, SeqProg):
        return _flatten_seq_raw(prog.first) + _flatten_seq_raw(prog.second)
    return [prog]


def _canonicalize_overlay(front: Program, back: Program) -> Program:
    c_front = canonicalize(front)
    c_back = canonicalize(back)
    if isinstance(c_front, OverlayNonzeroProg):
        return _canonicalize_overlay(
            c_front.front,
            _canonicalize_overlay(c_front.back, c_back),
        )
    if c_front == c_back:
        return c_front
    if isinstance(c_back, OverlayNonzeroProg) and c_front == c_back.front:
        return c_back
    return OverlayNonzeroProg(front=c_front, back=c_back)


def _reduce_segment_without_overlay(tokens: list[Program]) -> list[Program]:
    """Normalize a maximal overlay-free sequential segment.

    Commutes all D4 symmetries to the left of pointwise color maps, crops,
    and 2x2 tilings; reduces consecutive color maps via Lean's exact normalizer;
    and collapses adjacent crop_nonzero_bbox operations.
    """
    current = list(tokens)
    while True:
        d4_acc = D4Op.ID
        non_d4: list[Program] = []
        for tok in current:
            maybe_d4 = _prog_to_d4(tok)
            if maybe_d4 is not None:
                d4_acc = d4_acc.compose(maybe_d4)
            else:
                non_d4.append(tok)

        rebuilt: list[Program] = []
        color_buf: list[_ColorToken] = []
        for tok in non_d4:
            if isinstance(tok, (RecolorProg, MaskColorProg)):
                color_buf.append(tok)
            else:
                if color_buf:
                    rebuilt.extend(_reduce_color_ops(color_buf))
                    color_buf = []
                if (
                    isinstance(tok, CropNonzeroBboxProg)
                    and rebuilt
                    and isinstance(rebuilt[-1], CropNonzeroBboxProg)
                ):
                    continue
                rebuilt.append(tok)
        if color_buf:
            rebuilt.extend(_reduce_color_ops(color_buf))

        candidate = _d4_to_tokens(d4_acc) + rebuilt
        if candidate == current:
            return candidate
        current = candidate


def canonicalize(prog: Program) -> Program:
    """Rewrite any Program into its sound, cost-nonincreasing algebraic normal form."""
    if isinstance(prog, OverlayNonzeroProg):
        return _canonicalize_overlay(prog.front, prog.back)
    if not isinstance(prog, SeqProg):
        if isinstance(prog, RecolorProg) and prog.src == prog.dst:
            return IdProg()
        return prog

    raw_steps = _flatten_seq_raw(prog)
    normalized_steps: list[Program] = []
    segment_buf: list[Program] = []

    for step in raw_steps:
        c_step = canonicalize(step)
        if isinstance(c_step, IdProg):
            continue
        if isinstance(c_step, SeqProg):
            for sub in _flatten_seq_raw(c_step):
                if isinstance(sub, OverlayNonzeroProg):
                    if segment_buf:
                        normalized_steps.extend(_reduce_segment_without_overlay(segment_buf))
                        segment_buf = []
                    normalized_steps.append(sub)
                else:
                    segment_buf.append(sub)
        elif isinstance(c_step, OverlayNonzeroProg):
            if segment_buf:
                normalized_steps.extend(_reduce_segment_without_overlay(segment_buf))
                segment_buf = []
            normalized_steps.append(c_step)
        else:
            segment_buf.append(c_step)

    if segment_buf:
        normalized_steps.extend(_reduce_segment_without_overlay(segment_buf))

    return seq(*normalized_steps)


def is_canonical(prog: Program) -> bool:
    """Check whether prog is already in canonical normal form."""
    return canonicalize(prog) == prog
