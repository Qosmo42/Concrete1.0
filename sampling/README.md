# Multi-hop question generation

The sampler builds questions from directed graph relations with document and passage identifiers. It searches backward from a possible answer, then solves the question forward to check that its clues identify exactly one entity. Each output record provides the proof and its supporting passages.

## Run the sampler

Use Python 3.10 or later from the repository root. The example uses the standard library and a [bundled graph](example.json) based on a systematic review of community-acquired bloodstream infections in children. The graph labels and question templates are in Chinese.

```bash
python -m sampling --difficulty all --limit 12 --seed 13 --output runs/qa.jsonl
python -m sampling --graph sampling/example.json --difficulty hard --limit 3
python -m unittest discover -s sampling/tests -v
```

The first command generates 36 questions for the [trainer](../training/README.md). The second command prints up to three hard questions to standard output. Counts by difficulty go to standard error.

## Trace an example to the source

The graph adapts [Droz et al. (2019)](https://doi.org/10.1186/s13756-019-0673-5) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The authors reviewed 17 observational cohorts. The 154 directed edges describe the cohorts, reported clinical variables, publication details and pooled estimates. The graph uses the review's reference numbers 17–33 in the study labels. All questions about a journal or year refer only to studies in this review.

The `articles` object gives the authors, title, DOI and license. Look up any proof's `chunk_id` in the graph's `evidence` object to see the English source excerpts. The Chinese labels summarize those passages. For example, the review reports a pooled blood culture positivity rate of 15.5% for the African studies in passage `0013`. Passage `0019` contains the rows from Table 1 used for study counts and the proportion of Gram-negative bacteria.

## Reproduce the downloadable examples

Download `gpas_train_samples` from [Google Drive](https://drive.google.com/drive/folders/1SzQNZY3S9SlPiSh5Bc-duICx9hvEr3-o) and set `TRAIN_SAMPLES` to that folder's local path. Run the sampler on the bundled graph and compare its output with the downloaded `benchmark_demo.jsonl`. The comparison exits successfully without printing a message when the files match.

```bash
python -m sampling --difficulty all --limit 12 --seed 13 --output runs/demo.jsonl
cmp runs/demo.jsonl "$TRAIN_SAMPLES/benchmark_demo.jsonl"
```

## Input graph

To sample a custom graph, pass its file path to `--graph`. Supply one UTF-8 JSON object with an `edges` array. Each edge represents a directed relation supported by one passage.

| Edge field | Meaning |
| --- | --- |
| `subject`, `predicate`, `object` | Required nonempty strings identifying the source entity, relation, and target entity. |
| `article_id`, `chunk_id` | Required nonempty document and passage identifiers. Passage IDs should be unique across documents. A passage may support several edges. |
| `quality`, `family` | Optional quality score in [0, 1] and predicate family. Defaults are 1 and the predicate itself. The sampler excludes self-loops and edges below 0.60. |
| `layer` | Evidence type. Hard questions require at least one semantic step with claim or conclusion evidence, such as `claim` or `conclusion`. |
| `topic`, `scene` | Optional labels for the topic and research context. |

The optional top-level `aliases` object maps alternative names to canonical labels. Adjacent edges with different nonempty topics or scenes must follow an allowed directed transition. The [default table](transitions.json) contains 8 topic and 17 scene transitions. Override either list with `topic_transitions` or `scene_transitions` in the graph, using ordered pairs such as `[["survey", "analysis"]]`. For a STAR proof, the topic labels and the scene labels must each form a connected set in their respective transition graphs.

## Proof search and verification

The [planner](planner.py) considers up to 24 incoming edges per node, ranked by quality. It retains up to 48 paths per search round and 24 branches per candidate answer. The ranking uses mean edge quality and the reduction in possible answers, with predicate diversity and length as tie breakers.

A **CHAIN** follows one path to the answer. A **STAR** combines two or three branches with distinct starting entities and no shared triples. Each branch draws its evidence from one document.

For example, one demonstration question starts at *BMJ*, follows the link to the study by Nadjm et al. (reference 26), and collects its clinical variables. The second branch collects the variables reported by Hill et al. (reference 33). Only HIV antibody test results appear in both sets in this graph. The proof has three hops and a maximum branch depth of two.

The [solver](graph.py) follows each ordered predicate sequence from its starting entity without revisiting nodes. The intersection of the resulting answer sets must contain exactly the reference answer. Removing any branch or contributing document from a STAR proof must break uniqueness. Multi-hop proofs require at least two predicate families. The sampler rejects questions that reveal the answer or a known alias.

Predicate ablation replaces one predicate with a wildcard and checks whether an alternative answer appears.

| Level | Hops | Proof constraints and ablation |
| --- | ---: | --- |
| `easy` (V5.3) | 1–3 | A single incoming edge suffices. One-hop proofs use CHAIN. For STAR, ablation must introduce an alternative in the intersection across all branches. |
| `general` (V5.1) | 3–7 | The answer needs at least three distinct incoming triples. Only STAR can span documents. Ablation tests the affected branch separately. |
| `hard` (V5.1 and V5.2) | 3–7 | The initial answer needs at least three distinct incoming triples. The sampler identifies semantic steps after alias resolution, then ablates those positions on the corresponding original branches. CHAIN can span up to four documents. A multi-document STAR uses one document per branch. |

### Additional checks for hard questions

- Each branch must have a single path to the answer after alias resolution. A step counts as semantic when both the number of candidate paths and the number of distinct endpoints strictly decrease. The initial counts use the numbers of triples and nodes in the graph. At most two auxiliary steps are allowed. For CHAIN, neither count may increase, and the answer must remain ambiguous through the first two semantic steps.
- A proof must include an intermediate node, evidence from at least two distinct combinations of document, passage, and layer, and claim or conclusion evidence for a semantic step.
- For STAR, the sampler retrieves up to ten matching edges per step using the clues in the question. Within eight retrieval calls, it must recover passages for at least two thirds of the semantic steps. It rejects proofs supported entirely by one passage and multi-document proofs supported entirely by one document.

## Selection and output

`--limit` sets the maximum number per difficulty, with a default of 12. Easy selection rotates through the one-, two-, and three-hop groups and leaves shortages unfilled. General selection targets 40% at 3–4 hops and 60% at 5–7 hops. Hard selection targets 25% CHAIN and 75% STAR. General and hard selection can fill shortages from other eligible candidates at the same level. With `--difficulty all`, the sampler alternates between levels and removes duplicate question texts. The default seed is 13.

The sampler writes one UTF-8 JSON object per line. Each record contains `id`, `difficulty`, `question`, `answer`, `topology`, `semantic_hop_count`, and `max_branch_depth`. The `proof` array contains the ordered edges of each branch. The `evidence` array lists distinct passage IDs. The `verification` object records candidate counts and, for hard proofs, path counts and zero-based semantic step positions.
