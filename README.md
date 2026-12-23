# GPAS-DeepResearch

GPAS-DeepResearch generates multi-hop questions from a knowledge graph and trains a question-answering policy with reinforcement learning from verifiable rewards (RLVR). Each question has a reference answer, directed reasoning paths, and identifiers for supporting passages. These records let the verifier check the answer, the direction of each relation, and whether the policy retrieved the passages it cited.

## Run the offline experiment

Use Python 3.10 or later and run the commands from the root of this repository. The example runs on a CPU with the Python standard library. The graph and training examples are bundled with the code.

```bash
python -m sampling --difficulty all --output runs/qa.jsonl
python -m training --data runs/qa.jsonl --output runs/policy.json
python -m unittest discover -v
```

The [example graph](sampling/example.json) represents the 17 cohort studies described in a [systematic review of paediatric bloodstream infections by Droz et al. (2019)](https://doi.org/10.1186/s13756-019-0673-5). Each edge points to a passage in the review. The graph includes the source text in `evidence` and the citation and license in `articles`.

The sampler generates 36 questions, 12 at each difficulty. The trainer samples eight responses per question per epoch and updates a discrete policy for 80 epochs. In `runs/policy.json`, compare the first and last mean rewards in `metrics.history`. The answer accuracy and evidence recall in `metrics.train_greedy` measure how well the policy fits the training questions.

## Choose the input

| Experiment | Required input | Example |
| --- | --- | --- |
| [Generate questions](sampling/README.md) | A UTF-8 JSON graph with an `edges` array. Each directed edge identifies its source document and passage. | `python -m sampling --graph sampling/example.json` |
| [Train a policy](training/README.md) | UTF-8 JSON Lines with a unique ID, question, difficulty, reference answer, and supporting passage IDs per record. | `python -m training` uses three [examples from the KG training split](training/toy.jsonl). |

For additional data, download the **`gpas_train_samples`** folder from [Google Drive](https://drive.google.com/drive/folders/1SzQNZY3S9SlPiSh5Bc-duICx9hvEr3-o). You can save it anywhere.

In Bash, run the following command from the downloaded folder to save its location.

```bash
export TRAIN_SAMPLES="$PWD"
```

In the same shell, switch to the repository root. Generate questions from the bundled graph, compare them with the downloaded demonstration questions and train the policy on the training split.

```bash
python -m sampling --difficulty all --limit 12 --seed 13 --output runs/demo.jsonl
cmp runs/demo.jsonl "$TRAIN_SAMPLES/benchmark_demo.jsonl"
python -m training --data "$TRAIN_SAMPLES/training.jsonl" --output runs/sample_policy.json
```

| File | Records | Purpose |
| --- | ---: | --- |
| `training.jsonl` | 31 | Train on infection research questions from the KG training split and inspect their proof paths. |
| `benchmark_demo.jsonl` | 36 | Compare the generated examples with the output of the default sampler. |
| `gpas_kg_bench_400.jsonl` | 400 | GPAS KG Bench evaluation only. Use `question` as input and match predictions to reference answers by `id`. |

## Methods

The [sampler](sampling/README.md) searches backward from candidate answers and then solves each question forward using only its starting entities and ordered predicates. A CHAIN follows one path. A STAR intersects the results from several paths. In both cases, exactly one answer must remain.

| Difficulty | Semantic hops | Selection and verification |
| --- | ---: | --- |
| `easy` | 1–3 | V5.3 samples by hop count and tests each predicate against the full set of clues. |
| `general` | 3–7 | V5.1 searches from the answer. STAR proofs can combine evidence across documents. |
| `hard` | 3–7 | V5.1 proposes proofs. V5.2 resolves aliases and checks candidate reduction, claim support, and retrieval coverage for STAR proofs. |

The [trainer](training/README.md) samples an answer and an evidence packet for each response. The verifier combines answer accuracy, retrieval, reasoning, format, protocol compliance, and an overall pass indicator. Group relative policy optimization (GRPO) subtracts the mean reward for the same question from each response's reward and uses the resulting advantages to update the policy.
