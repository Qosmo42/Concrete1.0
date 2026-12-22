# Step 2: queries and retrieved knowledge of task M2U-B

## Files

| File | Content |
|---|---|
| `full_task_context.json` | The task context recorded when the task was solved. It holds the graph part (`meta`, `source`, `target`, `points`, `directed_mappings`, `composite_points`), the resolved task (`task`), the language bindings of the project configuration (`language_bindings`) and `audit`. |
| `retrieved_knowledge.json` | The protocol part of that context: `source` and `target` (endpoint, deployment profile, protocol, specification documents and items, storage policy) and `language_bindings`. |
| `query_kg.py` | Queries the graph for one task, applies the checks used when the task was solved, writes `retrieved_from_graph.json` and, with `--compare`, compares it with `full_task_context.json`. It serves both examples. |
| `queries.cypher` | The queries of `query_kg.py` with the M2U-B parameters filled in (Q1 to Q15), and the subgraph of the stirrer speed array (Q16). |
| `rejected/` | Two inputs that the query step refuses, with the command and its output. |

`retrieved_from_graph.json` is written by `query_kg.py` and is not part of the repository.

## Run

Start the graph and load it as described in `../../knowledge_graph/README.md`, then:

```bash
export NEO4J_URI=bolt://127.0.0.1:7687 NEO4J_PASSWORD=pcdemo-password
python query_kg.py --task M2U-B --compare
python query_kg.py --task U2S-B --compare
```

`--task-list FILE` replaces the task list (default: `runtime/metamodel/experiments/zinc_smelting_expanded_v2/task_mapping_list.json`, the one used when solving). `--task-config FILE` replaces the task configuration that is checked against the deployment profiles (default: `task` of `../1_instance/task_instance.json`).

## What the script does

1. Reads the task from the task list: device, source and target endpoint, mapping uids and rule uids.
2. Runs the queries of the context builder that was used when the task was solved. The query texts are copied from it unchanged.
3. Applies the same checks. Every listed mapping and rule must exist, and every mapping must connect the two endpoints of the task. The selected mappings and their rules must equal the task list. Mappings and rules not yet confirmed by a passing run are taken in only because the task was solved in experiment mode, with those of the task list included. The task configuration (`simulation_config` and `requirements.parameters`) must agree with the deployment profiles in the graph, and the read groups must cover every source address. The check functions are copied from the project's task selection module; only their messages are translated to English.
4. Builds the graph part of the task context, plus `task.config_consistency`, `task.source_address_check` and `audit.task_selection`.

With `--compare` it prints, for mappings, bindings, rules, points and specification items, the number found in the graph and in the record and whether uids and all properties agree. It then compares each part of the context as a whole. The other parts of `task` come from the requirement file, and `language_bindings` comes from the project configuration. They are not read from the graph and are not compared.

Output of `python query_kg.py --task M2U-B --compare` on the graph loaded from `../../knowledge_graph/data`:

```
entity        graph / record  same uids  same properties
mappings               8 / 8        yes              yes
bindings             38 / 38        yes              yes
rules                  3 / 3        yes              yes
points               20 / 20        yes              yes
spec items           45 / 45        yes              yes

part of the task context                  equal to the record
meta                                                      yes
source                                                    yes
target                                                    yes
points                                                    yes
directed_mappings                                         yes
composite_points                                          yes
audit.task_selection                                      yes
task.config_consistency                                   yes
task.source_address_check                                 yes

all equal
```

For U2S-B the counts are 10 mappings, 12 bindings, 5 rules, 12 points and 32 specification items, all equal. That task reads no Modbus registers, so it has no `task.source_address_check`.

## Notes on the recorded context

- In `audit.kg_uri` the port is replaced by `<port>`.
- `audit.content_sha256` is the SHA-256 of the context without `audit` (keys sorted, no spaces). It was recomputed after the point table file name in `task` was replaced (M2U-B), after `review_status` was updated (both tasks) and after the notes of the S7 specification documents and items were updated (U2S-B) and after the hash of the updated task list was written to `task.task_list.sha256` (both tasks), and `../3_prompt/artifact_manifest.json` carries the same value. The hashes of the original records are in `../3_prompt/README.md`.
