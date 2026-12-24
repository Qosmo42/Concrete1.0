# compositional-grid-synth

Compositional 2D-grid program synthesis in Python with Lean 4.36.0 completeness-proved algebraic and observational search pruning.

Enumerative and tree-search synthesizers over discrete 2D grid DSLs suffer severe combinatorial blowup from redundant compositions: dihedral spatial symmetries form 49 length-2 pairs and 343 length-3 chains for only 8 distinct group elements in $D_4$, spatial isometries commute past pointwise color maps (`rot90` followed by `recolor(1, 2)` and `rot90` equals `rot180` followed by `recolor(1, 2)`), masked color channels shadow subsequent recolors, and distinct prefixes frequently evaluate to identical intermediate grids on training demonstrations. Conversely, ad-hoc syntactic pruning rules easily drop valid minimum-description-length (MDL) programs when observational state merging interacts with non-canonical extension prefixes (for example, when cropping an asymmetrically padded input produces a symmetric intermediate core whose extensions rewrite under $D_4$ commutation to prefixes of different depth-1 states).

This package pairs a typed Python compositional 2D-grid synthesizer (`unpruned_bfs`, `pruned_mdl`, and `pucb_mcts`) with a standalone zero-Mathlib Lean 4.36.0 proof kernel (`158` public constructive theorems, `0` `sorryAx`, `0` `Classical.choice`) proving that algebraic normal-form rewriting, shape/palette invariant filtering, and minimum-MDL observational state deduplication introduce zero false prunes.

## Quickstart

```bash
pip install -e ".[dev]"
lake build
lake env lean CompositionalGridSynth/AxiomAudit.lean
pytest -v
compositional-grid-synth --benchmark all --mode pruned_mdl
compositional-grid-synth --benchmark all --mode pucb_mcts --no-baseline
```

## Mathematical Mechanism

1. **Semi-Direct Product Dihedral Normalizer (`CompositionalGridSynth/DSL.lean`, `src/compositional_grid_synth/dsl.py`)**
   Every symmetry in $D_4 = \{e, r_{90}, r_{180}, r_{270}, s_H, s_V, T, T_{\text{anti}}\}$ is encoded bijectively as a 3-bit semi-direct product code $(\text{swap}, \text{neg}_r, \text{neg}_c) \in \{0, 1\}^3$ with group law
   $$(\text{s}_1, \text{nr}_1, \text{nc}_1) \cdot (\text{s}_2, \text{nr}_2, \text{nc}_2) = \bigl(\text{s}_1 \oplus \text{s}_2,\; \text{s}_1 ? (\text{nr}_1 \oplus \text{nc}_2) : (\text{nr}_1 \oplus \text{nr}_2),\; \text{s}_1 ? (\text{nc}_1 \oplus \text{nr}_2) : (\text{nc}_1 \oplus \text{nc}_2)\bigr).$$
   Because every $d \in D_4$ commutes past pointwise color maps, bounding-box crops, and $2 \times 2$ tilings, `canonicalize` extracts all spatial symmetries to the front of each overlay-free pipeline segment and collapses arbitrary $D_4$ chains into at most one primitive (`0` for `id`, `1` for the six single-token symmetries, and `seq(rot270, flip_h)` for anti-diagonal reflection), while reducing self-recolors (`recolor(c, c) -> id`), shadowed recolors, idempotent or conflicting masks (`mask_color(c1)` followed by `mask_color(c2)`), and duplicate crops.

2. **Completeness Under Observational Collisions (`CompositionalGridSynth/Pruning.lean`, `src/compositional_grid_synth/search.py`)**
   Algebraic equivalence and demonstration-level observational equivalence play distinct mathematical roles:
   - **Algebraic canonicalization (`pruned_search_complete`):** For any program $p$ satisfying all demonstration pairs in `demos`, `canonicalize p` satisfies `cost (canonicalize p) <= cost p`, satisfies all pairs in `demos`, is a canonical fixed point (`canonicalize (canonicalize p) = canonicalize p`), and evaluates identically to $p$ on **every unseen test grid** (`eval (canonicalize p) g_test = eval p g_test`).
   - **Observational deduplication (`obsEquiv_prune_complete`):** If two prefixes $p_{\text{rep}}$ and $p_{\text{dup}}$ produce identical outputs on all demonstration inputs and $\text{cost}(p_{\text{rep}}) \le \text{cost}(p_{\text{dup}})$, any suffix completion of $p_{\text{dup}}$ that satisfies `demos` is matched on `demos` by `canonicalize (seq p_rep suffix)` at equal or lower MDL cost. To prevent symmetry-collision false prunes when $p_{\text{dup}}$ was the syntactic parent of a canonical depth-$c$ term, `pruned_mdl` and `pucb_mcts` canonicalize each extension `seq(p_rep, op)` and discard it only if its canonical MDL cost drops strictly below $c$ (already reached in an earlier cost layer) or its canonical AST was already evaluated at cost $c$.

3. **Two-Phase Target-Invariant Filtering and PUCB/MCTS Guidance (`src/compositional_grid_synth/search.py`)**
   At each MDL depth $c$, `pruned_mdl` partitions surviving canonical extensions using exact 1-step output-shape, color-image, and mask-subset necessary conditions against the target demonstrations, evaluating goal-compatible candidates before populating intermediate bank states for depth $c + 1$. `pucb_mcts` searches the same pruned canonical DAG using Predictor + Upper Confidence Bound selection:
   $$a^* = \arg\max_{a \in \mathcal{A}_{\text{canon}}(s)} \left[ Q(s, a) + c_{\text{puct}} \, P(s, a) \, \frac{\sqrt{1 + N(s)}}{1 + N(s, a)} \right]$$
   guided by a shape, color-histogram $L_1$, and cellwise accuracy reward together with domain action priors and exact subtree-exhaustion tracking.

4. **Constructive Lean 4.36.0 Proof Kernel (`CompositionalGridSynth/`)**
   - `CompositionalGridSynth/Grid.lean`: zero-padded finite 2D `Grid` representation, decidable extensional equality, full $D_4$ dihedral group laws, and color-map identities (`51` theorems).
   - `CompositionalGridSynth/Invariants.lean`: discrete Fubini and index-reversal sum theorems, exact color-histogram and area preservation across $D_4$, foreground mass bounds (`maskColor_nonzero_le`), and constructive distinct-palette reachability bounds (`40` theorems).
   - `CompositionalGridSynth/DSL.lean`: `D4Op` group algebra, compositional `Prog` AST, strictly positive non-`id` description-length `cost`, and global evaluation invariants `shapeCompatible_eval` and `paletteBound_eval` (`18` theorems).
   - `CompositionalGridSynth/Canonical.lean`: normal-form compiler `canonicalize` with proofs of `canonicalize_sound`, `canonicalize_cost_le`, `canonicalize_stepCount_le`, and `canonicalize_idempotent` (`38` theorems).
   - `CompositionalGridSynth/Pruning.lean`: `shapeCompatible_prune_sound`, `paletteBound_prune_sound`, `obsEquiv_prune_complete`, and `pruned_search_complete` (`11` theorems).

## 16-Task Compositional Benchmark (Depths 2 to 4)

Each task provides 3 training demonstration pairs and 2 held-out test pairs with varying grid dimensions, positions, and motifs.

| Task | Depth | Synthesized Canonical Program (`pruned_mdl`) | Unpruned Evals | `pruned_mdl` Evals | `pucb_mcts` Evals | Held-Out Test |
| :--- | :---: | :--- | ---: | ---: | ---: | :---: |
| `bbox_extract_and_rotate` | 2 | `seq(rot90, crop_nonzero_bbox)` | 25 | 18 | 3 | `2/2` |
| `color_isolate_and_tile` | 2 | `seq(tile_2x2, mask_color(2))` | 140 | 19 | 3 | `2/2` |
| `bilateral_mirror_overlay` | 2 | `overlay_nonzero(id, flip_h)` | 293 | 29 | 15 | `2/2` |
| `transpose_and_recolor` | 2 | `seq(transpose, recolor(1, 3))` | 157 | 27 | 14 | `2/2` |
| `diagonal_reflection_overlay` | 2 | `overlay_nonzero(id, transpose)` | 297 | 37 | 150 | `2/2` |
| `anti_transpose_and_recolor` | 3 | `seq(rot270, flip_h, recolor(2, 3))` | 739 | 312 | 17 | `2/2` |
| `isolate_crop_and_flip` | 3 | `seq(flip_v, mask_color(2), crop_nonzero_bbox)` | 1,491 | 164 | 58 | `2/2` |
| `crop_rotate180_and_tile` | 3 | `seq(rot180, crop_nonzero_bbox, tile_2x2)` | 690 | 156 | 123 | `2/2` |
| `shadow_reflection_overlay` | 3 | `overlay_nonzero(id, seq(flip_h, recolor(1, 2)))` | 5,121 | 208 | 64 | `2/2` |
| `selective_layer_flip_composite` | 3 | `overlay_nonzero(seq(flip_v, mask_color(2)), id)` | 5,765 | 440 | 151 | `2/2` |
| `crop_and_vertical_symmetrize` | 3 | `seq(crop_nonzero_bbox, overlay_nonzero(id, flip_v))` | 6,265 | 178 | 10 | `2/2` |
| `rot270_chained_palette_shift` | 3 | `seq(rot270, recolor(2, 3), recolor(1, 2))` | 2,135 | 349 | 3,634 | `2/2` |
| `mask_crop_rotate_tile` | 4 | `seq(rot90, mask_color(1), crop_nonzero_bbox, tile_2x2)` | 8,620 | 1,134 | 585 | `2/2` |
| `crop_symmetrize_and_tile` | 4 | `seq(crop_nonzero_bbox, overlay_nonzero(id, flip_h), tile_2x2)` | 92,395 | 1,119 | 124 | `2/2` |
| `fourfold_rotational_closure` | 4 | `seq(overlay_nonzero(id, rot90), overlay_nonzero(id, rot180))` | 150,491 | 4,169 | 117 | `2/2` |
| `cropped_rot180_shadow_composite` | 4 | `seq(crop_nonzero_bbox, overlay_nonzero(id, seq(rot180, recolor(1, 2))))` | 131,548 | 1,029 | 322 | `2/2` |
| **Total / Aggregate** | **2-4** | **`16/16` solved (`0` false prunes vs depth-3 oracle)** | **406,172** | **9,388 (`43.27x`)** | **5,390 (`75.36x`)** | **`32/32` (`16/16` tasks)** |

## Programmatic API

```python
from compositional_grid_synth import Grid, eval_program, format_program, synthesize_program

demos = [
    (
        Grid.from_rows([[0, 0, 0], [0, 1, 2], [0, 1, 0]]),
        Grid.from_rows([[1, 1], [0, 2]]),
    ),
    (
        Grid.from_rows([[2, 1, 0], [0, 2, 0], [0, 0, 0]]),
        Grid.from_rows([[0, 2], [2, 1]]),
    ),
]

result = synthesize_program(demos, mode="pruned_mdl", max_cost=3)
assert result.program is not None
print(format_program(result.program))  # seq(rot90, crop_nonzero_bbox)

test_grid = Grid.from_rows([[0, 2, 1, 0], [0, 0, 2, 0]])
predicted = eval_program(result.program, test_grid)
```

## Development Checks

```bash
ruff check src tests
ruff format --check src tests
mypy --strict src tests
pytest -v
lake build
lake env lean CompositionalGridSynth/AxiomAudit.lean
```

## Scope and Limits

- The Lean 4.36.0 formalization (`CompositionalGridSynth/`) proves normal-form soundness, cost non-increase, idempotence, invariant reachability soundness, and pruning completeness on the core algebraic fragment (`id`, `rot90`, `rot180`, `rot270`, `flipH`, `flipV`, `transpose`, `recolor`, `maskColor`, `seq`). The extended Python structural and branching combinators (`crop_nonzero_bbox`, `tile_2x2`, `overlay_nonzero`) are verified empirically via 3,200 randomized differential canonicalizer trials and an exhaustive brute-force depth-3 oracle (`0` false prunes and exact MDL optimality across all achievable input-output behaviors).
- Observational-equivalence deduplication guarantees minimum-MDL consistency on the training demonstrations `demos`, whereas algebraic equivalence (`canonicalize`) guarantees identical semantics across all unseen test grids. When training demonstrations under-specify a task, two programs with different unseen-test semantics can share the same demonstration trace; providing diverse demonstration geometries resolves that ambiguity.

## License

MIT. See [LICENSE](LICENSE).
