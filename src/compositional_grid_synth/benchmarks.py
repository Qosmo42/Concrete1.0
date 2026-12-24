"""16-task compositional 2D-grid program synthesis benchmark suite (depths 2 to 4)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from compositional_grid_synth.dsl import (
    Program,
    crop_nonzero_bbox,
    eval_program,
    flip_h,
    flip_v,
    format_program,
    id_prog,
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
from compositional_grid_synth.grid import Grid, GridShapeError
from compositional_grid_synth.search import DemoPair, SearchMode, synthesize_program


@dataclass(frozen=True, slots=True)
class BenchmarkTask:
    """Compositional grid synthesis task with train demonstrations and held-out test grids."""

    name: str
    description: str
    target_depth: int
    reference_program: Program
    train_demos: tuple[DemoPair, ...]
    test_pairs: tuple[DemoPair, ...]


@dataclass(frozen=True, slots=True)
class TaskBenchmarkResult:
    """Per-task synthesis and held-out generalization metrics."""

    name: str
    target_depth: int
    solved_train: bool
    exact_test_match: bool
    synthesized_program: str | None
    synthesized_cost: int | None
    pruned_evaluations: int
    unpruned_evaluations: int | None
    reduction_factor: float | None


@dataclass(frozen=True, slots=True)
class BenchmarkSuiteReport:
    """Aggregate benchmark report across all tasks."""

    mode: SearchMode
    include_unpruned_baseline: bool
    tasks: tuple[TaskBenchmarkResult, ...]
    train_solved_count: int
    test_exact_count: int
    total_tasks: int
    total_pruned_evaluations: int
    total_unpruned_evaluations: int | None
    overall_reduction_factor: float | None


def _make_task(
    name: str,
    description: str,
    ref_prog: Program,
    train_raw: Sequence[Sequence[Sequence[int]]],
    test_raw: Sequence[Sequence[Sequence[int]]],
) -> BenchmarkTask:
    train_demos = tuple(
        DemoPair(inp=Grid.from_rows(rows), out=eval_program(ref_prog, Grid.from_rows(rows)))
        for rows in train_raw
    )
    test_pairs = tuple(
        DemoPair(inp=Grid.from_rows(rows), out=eval_program(ref_prog, Grid.from_rows(rows)))
        for rows in test_raw
    )
    return BenchmarkTask(
        name=name,
        description=description,
        target_depth=step_count(ref_prog),
        reference_program=ref_prog,
        train_demos=train_demos,
        test_pairs=test_pairs,
    )


def get_benchmark_suite() -> tuple[BenchmarkTask, ...]:
    """Return the 16-task compositional 2D-grid benchmark suite (depths 2 to 4)."""
    tasks: list[BenchmarkTask] = [
        # --- Depth 2 (5 tasks) ---
        _make_task(
            name="bbox_extract_and_rotate",
            description="Extract nonzero bounding box and rotate 90 degrees clockwise.",
            ref_prog=seq(crop_nonzero_bbox(), rot90()),
            train_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 1, 2, 2, 0],
                    [0, 1, 0, 0, 0],
                    [0, 0, 0, 0, 0],
                ],
                [
                    [0, 0, 2, 1],
                    [0, 0, 2, 0],
                    [0, 0, 1, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [0, 0, 0, 0],
                    [1, 1, 2, 0],
                    [0, 2, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 0, 0, 0, 0, 0],
                    [0, 0, 2, 1, 1, 0],
                    [0, 0, 0, 0, 2, 0],
                    [0, 0, 0, 0, 0, 0],
                ],
                [
                    [1, 2, 0],
                    [0, 1, 0],
                    [0, 2, 0],
                    [0, 0, 0],
                ],
            ],
        ),
        _make_task(
            name="color_isolate_and_tile",
            description="Mask target color 2 from multi-color input and tile 2x2.",
            ref_prog=seq(mask_color(2), tile_2x2()),
            train_raw=[
                [
                    [1, 2, 0],
                    [0, 2, 1],
                ],
                [
                    [2, 1],
                    [1, 0],
                    [0, 2],
                ],
                [
                    [0, 1, 2],
                    [2, 2, 1],
                    [1, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [2, 0, 1],
                    [1, 2, 2],
                ],
                [
                    [1, 2],
                    [2, 1],
                ],
            ],
        ),
        _make_task(
            name="bilateral_mirror_overlay",
            description="Overlay foreground over its horizontal reflection.",
            ref_prog=overlay_nonzero(id_prog(), flip_h()),
            train_raw=[
                [
                    [1, 2, 0, 0],
                    [1, 0, 0, 0],
                    [0, 2, 0, 0],
                ],
                [
                    [2, 0, 0, 1],
                    [2, 1, 0, 0],
                    [0, 0, 2, 0],
                ],
                [
                    [0, 1, 0, 0, 2],
                    [1, 2, 0, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [2, 1, 0, 0],
                    [0, 2, 0, 1],
                    [1, 0, 0, 0],
                ],
                [
                    [1, 0, 2, 0, 0],
                    [0, 1, 0, 0, 2],
                ],
            ],
        ),
        _make_task(
            name="transpose_and_recolor",
            description="Transpose rectangular grid and remap color 1 to 3.",
            ref_prog=seq(transpose(), recolor(1, 3)),
            train_raw=[
                [
                    [1, 2, 0],
                    [0, 1, 2],
                ],
                [
                    [2, 1],
                    [1, 0],
                    [0, 2],
                ],
                [
                    [1, 0, 2, 1],
                    [2, 1, 0, 0],
                    [0, 2, 1, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 1, 2],
                    [1, 2, 0],
                    [2, 0, 1],
                    [1, 0, 0],
                ],
                [
                    [1, 1, 2],
                    [0, 2, 1],
                ],
            ],
        ),
        _make_task(
            name="diagonal_reflection_overlay",
            description="Overlay square motif with priority over its main-diagonal transpose.",
            ref_prog=overlay_nonzero(id_prog(), transpose()),
            train_raw=[
                [
                    [1, 2, 0],
                    [0, 1, 2],
                    [0, 0, 0],
                ],
                [
                    [0, 1, 2, 0],
                    [2, 0, 0, 1],
                    [0, 0, 1, 0],
                    [0, 0, 0, 2],
                ],
                [
                    [2, 1, 0],
                    [0, 0, 1],
                    [1, 0, 2],
                ],
            ],
            test_raw=[
                [
                    [1, 0, 2],
                    [2, 1, 0],
                    [0, 0, 1],
                ],
                [
                    [0, 2, 1, 0],
                    [0, 1, 0, 2],
                    [0, 0, 2, 0],
                    [1, 0, 0, 0],
                ],
            ],
        ),
        # --- Depth 3 (7 tasks) ---
        _make_task(
            name="anti_transpose_and_recolor",
            description="Reflect across anti-diagonal (rot270 then flip_h) and remap color 2 to 3.",
            ref_prog=seq(rot270(), flip_h(), recolor(2, 3)),
            train_raw=[
                [
                    [1, 2, 0],
                    [0, 2, 1],
                ],
                [
                    [2, 0],
                    [1, 2],
                    [0, 1],
                ],
                [
                    [2, 1, 2, 0],
                    [0, 1, 0, 2],
                    [1, 0, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 2, 1],
                    [2, 1, 0],
                    [0, 0, 2],
                    [1, 0, 0],
                ],
                [
                    [2, 2, 1],
                    [0, 1, 2],
                ],
            ],
        ),
        _make_task(
            name="isolate_crop_and_flip",
            description="Isolate color 2, crop to tight bounding box, and flip vertically.",
            ref_prog=seq(mask_color(2), crop_nonzero_bbox(), flip_v()),
            train_raw=[
                [
                    [1, 0, 0, 0],
                    [0, 2, 2, 1],
                    [0, 2, 0, 0],
                    [0, 0, 1, 0],
                ],
                [
                    [0, 1, 0, 0, 0],
                    [0, 0, 2, 0, 1],
                    [0, 2, 2, 2, 0],
                ],
                [
                    [2, 0, 1],
                    [2, 2, 0],
                    [0, 2, 1],
                    [1, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 1, 0, 0],
                    [0, 2, 0, 1],
                    [0, 2, 2, 0],
                    [1, 0, 2, 0],
                ],
                [
                    [1, 0, 0, 0, 1],
                    [0, 2, 2, 0, 0],
                    [0, 0, 2, 2, 0],
                    [0, 0, 0, 1, 0],
                ],
            ],
        ),
        _make_task(
            name="crop_rotate180_and_tile",
            description="Crop sparse polyomino, rotate 180 degrees, and tile 2x2.",
            ref_prog=seq(crop_nonzero_bbox(), rot180(), tile_2x2()),
            train_raw=[
                [
                    [0, 0, 0, 0],
                    [0, 1, 2, 0],
                    [0, 1, 0, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [2, 1, 1, 0],
                    [0, 0, 2, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [0, 0, 1, 0],
                    [0, 2, 1, 0],
                    [0, 2, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 1, 1, 2, 0],
                    [0, 0, 2, 0, 0],
                ],
                [
                    [0, 2, 0],
                    [0, 1, 2],
                    [0, 0, 0],
                ],
            ],
        ),
        _make_task(
            name="shadow_reflection_overlay",
            description="Overlay foreground 1 over its horizontally flipped shadow in color 2.",
            ref_prog=overlay_nonzero(id_prog(), seq(flip_h(), recolor(1, 2))),
            train_raw=[
                [
                    [1, 1, 0, 0],
                    [1, 0, 0, 0],
                    [0, 1, 0, 0],
                ],
                [
                    [0, 1, 0, 0],
                    [1, 1, 1, 0],
                    [0, 0, 1, 0],
                ],
                [
                    [1, 0, 0, 0, 0],
                    [1, 1, 0, 1, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 0, 1, 1],
                    [0, 1, 1, 0],
                    [0, 0, 0, 1],
                ],
                [
                    [1, 0, 1, 0, 0],
                    [1, 1, 0, 0, 0],
                ],
            ],
        ),
        _make_task(
            name="selective_layer_flip_composite",
            description="Flip color-2 layer vertically and composite it over the original grid.",
            ref_prog=overlay_nonzero(seq(mask_color(2), flip_v()), id_prog()),
            train_raw=[
                [
                    [2, 2, 0],
                    [1, 0, 1],
                    [0, 1, 0],
                ],
                [
                    [0, 1, 0, 2],
                    [1, 0, 2, 0],
                    [0, 1, 1, 0],
                ],
                [
                    [1, 0, 2],
                    [0, 1, 2],
                    [1, 0, 0],
                    [0, 1, 0],
                ],
            ],
            test_raw=[
                [
                    [2, 0, 1, 0],
                    [2, 2, 0, 1],
                    [0, 1, 1, 0],
                ],
                [
                    [0, 1, 0],
                    [1, 0, 1],
                    [2, 2, 0],
                    [0, 2, 1],
                ],
            ],
        ),
        _make_task(
            name="crop_and_vertical_symmetrize",
            description="Crop sparse motif to tight bounding box and overlay over vertical flip.",
            ref_prog=seq(crop_nonzero_bbox(), overlay_nonzero(id_prog(), flip_v())),
            train_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 1, 2, 0, 0],
                    [0, 1, 0, 2, 0],
                    [0, 0, 1, 0, 0],
                    [0, 0, 0, 0, 0],
                ],
                [
                    [2, 1, 0, 0],
                    [0, 2, 1, 0],
                    [0, 0, 1, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [0, 0, 0, 0],
                    [0, 1, 0, 2],
                    [0, 2, 1, 0],
                    [0, 0, 2, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 2, 1, 1, 0],
                    [0, 0, 2, 0, 0],
                    [0, 1, 0, 0, 0],
                ],
                [
                    [1, 0, 2, 0],
                    [1, 2, 0, 0],
                    [0, 1, 0, 0],
                ],
            ],
        ),
        _make_task(
            name="rot270_chained_palette_shift",
            description="Rotate 270 degrees clockwise, shift color 2 to 3, then color 1 to 2.",
            ref_prog=seq(rot270(), recolor(2, 3), recolor(1, 2)),
            train_raw=[
                [
                    [1, 2, 0],
                    [0, 1, 2],
                ],
                [
                    [2, 0],
                    [1, 2],
                    [0, 1],
                ],
                [
                    [1, 1, 2, 0],
                    [0, 2, 1, 0],
                ],
            ],
            test_raw=[
                [
                    [2, 1, 0],
                    [1, 0, 2],
                    [0, 2, 1],
                    [1, 0, 0],
                ],
                [
                    [0, 1, 2],
                    [2, 2, 1],
                ],
            ],
        ),
        # --- Depth 4 (4 tasks) ---
        _make_task(
            name="mask_crop_rotate_tile",
            description=(
                "Isolate color 1, crop tight bounding box, rotate 90 degrees, and tile 2x2."
            ),
            ref_prog=seq(mask_color(1), crop_nonzero_bbox(), rot90(), tile_2x2()),
            train_raw=[
                [
                    [2, 0, 0, 0],
                    [0, 1, 1, 2],
                    [0, 1, 0, 0],
                    [0, 0, 2, 0],
                ],
                [
                    [0, 2, 0, 0, 0],
                    [0, 1, 1, 1, 0],
                    [0, 0, 0, 1, 2],
                ],
                [
                    [1, 0, 2],
                    [1, 1, 0],
                    [0, 1, 2],
                    [2, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 2, 0, 0],
                    [0, 1, 0, 2],
                    [0, 1, 1, 0],
                    [2, 0, 0, 0],
                ],
                [
                    [2, 0, 0, 0, 2],
                    [0, 1, 1, 0, 0],
                    [0, 0, 1, 1, 0],
                ],
            ],
        ),
        _make_task(
            name="crop_symmetrize_and_tile",
            description="Crop sparse seed, complete horizontal mirror symmetry, and tile 2x2.",
            ref_prog=seq(crop_nonzero_bbox(), overlay_nonzero(id_prog(), flip_h()), tile_2x2()),
            train_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 1, 2, 0, 0],
                    [0, 1, 0, 2, 0],
                    [0, 0, 0, 0, 0],
                ],
                [
                    [2, 0, 1, 0],
                    [2, 1, 0, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [0, 0, 0, 0],
                    [0, 1, 0, 2],
                    [0, 0, 1, 0],
                    [0, 2, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 2, 1, 0, 0],
                    [0, 0, 2, 1, 0],
                ],
                [
                    [1, 2, 0, 0],
                    [0, 1, 0, 2],
                    [0, 0, 0, 0],
                ],
            ],
        ),
        _make_task(
            name="fourfold_rotational_closure",
            description="Complete 4-fold C4 rotational symmetry by composing 90 and 180 overlays.",
            ref_prog=seq(
                overlay_nonzero(id_prog(), rot90()),
                overlay_nonzero(id_prog(), rot180()),
            ),
            train_raw=[
                [
                    [1, 2, 0, 0],
                    [0, 0, 0, 0],
                    [0, 0, 0, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [0, 1, 0, 0],
                    [2, 1, 0, 0],
                    [0, 0, 0, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [1, 0, 2, 0, 0],
                    [0, 2, 0, 0, 0],
                    [0, 0, 0, 0, 0],
                    [0, 0, 0, 0, 0],
                    [0, 0, 0, 0, 0],
                ],
            ],
            test_raw=[
                [
                    [2, 1, 1, 0],
                    [0, 2, 0, 0],
                    [0, 0, 0, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [0, 2, 1, 0, 0],
                    [1, 0, 0, 0, 0],
                    [0, 0, 1, 0, 0],
                    [0, 0, 0, 0, 0],
                    [0, 0, 0, 0, 0],
                ],
            ],
        ),
        _make_task(
            name="cropped_rot180_shadow_composite",
            description=(
                "Crop sparse motif and overlay original color 1 over rot180 recolored to 2."
            ),
            ref_prog=seq(
                crop_nonzero_bbox(),
                overlay_nonzero(id_prog(), seq(rot180(), recolor(1, 2))),
            ),
            train_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 1, 1, 0, 0],
                    [0, 1, 0, 1, 0],
                    [0, 0, 1, 0, 0],
                    [0, 0, 0, 0, 0],
                ],
                [
                    [1, 1, 1, 0],
                    [1, 0, 0, 0],
                    [0, 1, 0, 0],
                    [0, 0, 0, 0],
                ],
                [
                    [0, 0, 0, 0],
                    [0, 1, 0, 1],
                    [0, 1, 1, 0],
                    [0, 0, 1, 0],
                ],
            ],
            test_raw=[
                [
                    [0, 0, 0, 0, 0],
                    [0, 1, 0, 1, 0],
                    [0, 1, 1, 1, 0],
                    [0, 1, 0, 0, 0],
                ],
                [
                    [1, 1, 0, 0],
                    [0, 1, 1, 0],
                    [1, 0, 0, 0],
                ],
            ],
        ),
    ]
    return tuple(tasks)


def _evaluate_test_pairs(prog: Program | None, test_pairs: Sequence[DemoPair]) -> bool:
    if prog is None:
        return False
    try:
        return all(eval_program(prog, pair.inp) == pair.out for pair in test_pairs)
    except GridShapeError:
        return False


def run_benchmark(
    *,
    mode: SearchMode = "pruned_mdl",
    include_unpruned_baseline: bool = True,
    task_names: Sequence[str] | None = None,
    max_cost: int = 4,
) -> BenchmarkSuiteReport:
    """Run the 16-task compositional benchmark suite and report accuracy and pruning speedup."""
    suite = get_benchmark_suite()
    if task_names is not None:
        wanted = set(task_names)
        suite = tuple(t for t in suite if t.name in wanted)
        if not suite:
            raise ValueError(f"No matching benchmark tasks found for {task_names!r}.")

    task_results: list[TaskBenchmarkResult] = []
    total_pruned_evals = 0
    total_unpruned_evals = 0

    for task in suite:
        budget = max(max_cost, task.target_depth)
        res = synthesize_program(task.train_demos, mode=mode, max_cost=budget)
        exact_test = _evaluate_test_pairs(res.program, task.test_pairs)
        total_pruned_evals += res.candidates_evaluated

        unpruned_evals: int | None = None
        reduction: float | None = None
        if include_unpruned_baseline:
            base_res = synthesize_program(
                task.train_demos, mode="unpruned_bfs", max_cost=task.target_depth
            )
            unpruned_evals = base_res.candidates_evaluated
            total_unpruned_evals += unpruned_evals
            reduction = unpruned_evals / max(1, res.candidates_evaluated)

        task_results.append(
            TaskBenchmarkResult(
                name=task.name,
                target_depth=task.target_depth,
                solved_train=res.solved,
                exact_test_match=exact_test,
                synthesized_program=(None if res.program is None else format_program(res.program)),
                synthesized_cost=res.mdl_cost,
                pruned_evaluations=res.candidates_evaluated,
                unpruned_evaluations=unpruned_evals,
                reduction_factor=reduction,
            )
        )

    train_solved = sum(1 for r in task_results if r.solved_train)
    test_exact = sum(1 for r in task_results if r.exact_test_match)
    overall_reduction: float | None = None
    agg_unpruned: int | None = None
    if include_unpruned_baseline:
        agg_unpruned = total_unpruned_evals
        overall_reduction = total_unpruned_evals / max(1, total_pruned_evals)

    return BenchmarkSuiteReport(
        mode=mode,
        include_unpruned_baseline=include_unpruned_baseline,
        tasks=tuple(task_results),
        train_solved_count=train_solved,
        test_exact_count=test_exact,
        total_tasks=len(task_results),
        total_pruned_evaluations=total_pruned_evals,
        total_unpruned_evaluations=agg_unpruned,
        overall_reduction_factor=overall_reduction,
    )
