# Task M2U-B: Modbus TCP to OPC UA

M2U-B reads the stirrer speeds and zinc powder feeder speeds of five cobalt removal tanks and the status of two copper removal tanks from a Modbus TCP source, and writes them to an OPC UA server: the speeds as two arrays of five Float values, each tank status as an object with three members. It is the example of Section III-E of the paper, and its correction rounds are the example of Section V-C.

This file follows one mapping, the stirrer speed array, through the six steps. Line numbers refer to the files as they are in this repository.

## 1_instance

`1_instance/task_instance.json`, mapping `map:zinc_smelting_expanded_v2:m2u_co_stirrer_speed`, `directed_mappings[1]`, lines 1442 to 1789:

- source bindings: ten holding registers, `inputs[0..9]`, addresses `2000` (line 1447) to `2009` (line 1690), function code 3, big endian, roles `element_0_high_word` to `element_4_low_word`;
- mapping: line 1725, `status` `planned`, `review_status` `human_reviewed`;
- target binding: line 1731, `nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.CoStirrerSpeed`, `Float`, array length 5;
- transform rule: `rules[0]`, order 1 (line 1757), `rule:tr_words10_float32x5_be` (line 1770), `UINT16[10]` to `FLOAT32[5]`, two words per element, big endian word order;
- top-level point: line 1787, `array` of `FLOAT32`, length 5.

The array's five components are `composite_points[1]`, lines 815 to 939, with `rel.index` 0 to 4. The task requirement gives the same order in `task.structure[0]`, lines 530 to 573: array index 0 to 4 follows tanks 1 to 5 (line 572). The execution cycle of 1000 ms is `task.requirements.parameters.execution_cycle_ms`, lines 439 to 442. `1_instance/README.md` lists where each item of the instance is found.

## 2_kg_query

`2_kg_query/query_kg.py --task M2U-B --compare` rebuilds this mapping from the graph. The directed mapping query is `2_kg_query/queries.cypher` Q14 (from line 79), and the components query is Q15 (from line 95). The result agrees with `directed_mappings[1]` and `composite_points[1]` of the recorded `2_kg_query/full_task_context.json`. Q16 (from line 99) returns the subgraph of this mapping drawn in the paper's figure of the knowledge instance: 31 nodes and 39 relationships on the graph of `knowledge_graph/data`. The Modbus and OPC UA specification items used for this task are `source.spec_items` and `target.spec_items` of `2_kg_query/retrieved_knowledge.json`.

## 3_prompt

The mapping is in the construction plan `3_prompt/artifact_manifest.json`, `task.mapping_uids` (line 253) and `task.included_mapping_uids` (line 277), and its point in `mapped_points` (line 100). In `3_prompt/prompt_converter.txt`:

- line 67: array structure, five Float32 members in tank order;
- line 88: mapping set of the task;
- line 116: the mapping with its ten inputs and its rule;
- lines 134 to 143: the ten source bindings `hr2000` to `hr2009`;
- lines 192 to 200: target object 2, the node `M2U.CoStirrerSpeed`.

## 4_llm

The first converter, `4_llm/versions/v0/converter.py`, was written by request 1 and already has the stirrer speed mapping (lines 38 to 42). The accepted converter, `4_llm/versions/v2/converter.py`, was written by request 4 (`4_llm/model_calls/req4_converter_correction_v2/response_raw.txt`, lines 36 to 40):

- lines 34 to 42: offset 0 in the read block, 10 registers, transform `float32x5_be`, target node `M2U.CoStirrerSpeed`, Float array;
- lines 175 to 179: one read of 30 holding registers from address 2000;
- lines 195 to 203: each pair of words packed big endian and unpacked as one float, five values in order;
- lines 221 to 226: the five values written to the node as one Float array.

## 5_verification

`5_verification/assertions.csv` has 22 rows for this array: type and array length (lines 3 and 4) and five element values in each of the four rounds (lines 16 to 20, 32 to 36, 48 to 52 and 64 to 68). In `5_verification/rounds/v2/verify_report.json`, the node passes `checks.address_and_type.evidence["nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.CoStirrerSpeed"]`, and the values read in each round are in `rounds[i].last_read` under the same key.

Versions v0 and v1 failed to start, the target server first and then the converter, so the verification client did not run for them. `5_verification/README.md` describes the corrections.

## 6_run

`6_run/suite/converter.py` is `4_llm/versions/v2/converter.py`. `6_run/run_demo.sh M2U-B` runs it with the target server, the Modbus data source and the checker for 100 rounds; see `6_run/README.md`.

## Check

From the repository root, `python check_trace.py` prints one row per mapping of this task, the stirrer speed among them, with the step files that contain it, and recomputes the hashes that link the steps.
