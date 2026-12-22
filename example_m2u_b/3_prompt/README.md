# Step 3: program construction plan and prompts of task M2U-B

| File | Content |
|---|---|
| `artifact_manifest.json` | The construction plan: the two programs to generate (`artifacts[]`, roles `converter` and `storage_server`), their file names, start order, run and syntax check commands, PID and log files, the SHA-256 of the task context each prompt was built from (`context_sha256_consumed`), the SHA-256 of each prompt (`prompt_sha256`), and the task and point summary. |
| `pre_generation_checks.json` | The checks run on the context and the prompts before the model was called, 14 in all, each with `passed`. |
| `prompt_converter.txt` | Prompt for the converter, 335 lines. |
| `prompt_target_server.txt` | Prompt for the target storage server, 268 lines. The manifest calls this file `prompt_storage_server.txt`, the name it had when it was generated. |

The prompts were assembled by a program from the knowledge of step 2 (`../2_kg_query/full_task_context.json`) and from the construction plan. That program is not in this repository. The prompts are kept as they were sent, in Chinese.

## The complete prompt of the paper's example

The table *Sources and Assembly of Program Construction Inputs* in Section V-C of the paper lists where each part of the M2U-B prompt comes from: task requirements (REQ), graph knowledge (KG), functional support (FS) and the prompt template (TPL). The prompts the model actually received for M2U-B, with all values filled in, are:

- [Complete prompt for the converter](prompt_converter.txt)
- [Complete prompt for the target server](prompt_target_server.txt)

They are kept unchanged and in Chinese as they were sent. For each row of the paper's table, the lines of the two prompts are:

| Row of the paper's table | Converter prompt, lines | Target server prompt, lines |
|---|---|---|
| Task and points | 4 to 89: task, requirement text, task parameters, the source read group (63 to 65) and the four composite points, two speed arrays and two status structures with 16 values in all (66 to 87) | 4 to 8: task of the server; 9 to 90: the same task level section as converter lines 8 to 89 |
| Communication and interaction | 90 to 113: role of the program, connection parameters, source endpoint and its deployment profile; 155 to 180: Modbus TCP specification items; 256 to 269: how the target is written; 270 to 291: OPC UA specification items | 91 to 104: role of the program; 181 to 198: target endpoint, its deployment profile and how data are received; 199 to 219: OPC UA specification items |
| Mapping and transformation | 114 to 154: mappings, ordered transform rules and source bindings, the stirrer speed mapping at line 116; 181 to 255: target data description | 106 to 180: target data description, the same text as converter lines 181 to 255 |
| Target data storage | 261: storage policy | 186: storage policy; 244 to 256: storage requirements taken from it |
| Implementation and output | 1 to 2: what to output; 292 to 319: library requirements; 320 to 335: hard requirements | 1 to 2: what to output; 221 to 242: library requirements; 258 to 268: hard requirements |

Line 58 of the converter prompt, line 59 of the server prompt, is a fixed sentence of the template. It tells the model that handling strategies marked `decision_status=proposed` in a requirement, and limit strategies without a value, are suggestions and not required checks. The requirements of M2U-B contain neither.

The prompts of the two correction rounds are in `../5_verification/rounds/v1/` and `../5_verification/rounds/v2/`.

## Hashes

- `context_sha256` and both `artifacts[].context_sha256_consumed` equal `audit.content_sha256` of `../2_kg_query/full_task_context.json`: `1089075f99ec3799012d8fde98e6792178a1c57796d8488b9811b5541d3381b9`.
- `artifacts[0].prompt_sha256` is the SHA-256 of `prompt_converter.txt`: `c4a2d34a22a3b2cfcd7550ece624acb7bcd6c1b4f9b5739ed21ffb0a7fc42199`.
- `artifacts[1].prompt_sha256` is the SHA-256 of `prompt_target_server.txt`: `f42b0e8eb4a9d7fb873dbea6bce0acd4bb3c6811a9e8f68b0fc97fa77dca502f`.

`../../check_trace.py` recomputes all three.

The context hashes are computed on the content after the replacements listed in the notes of the top README. The original records of the two solves have these hashes of the task context:

| Task | Content hash (`audit.content_sha256`) | SHA-256 of the context file |
|---|---|---|
| M2U-B | `26989c522d0a2c4774bcbcd83b9eca2b751483ba87e67fb59281a0320b8e6f8f` | `4b1eb7c4edc5b2e8649ce2f44c5c1bdcb06c1c0215cf9705de7695ec161cb832` |
| U2S-B | `1be433fc0e062b02dfed25f377e3fdfeecfbb1aaba763f52d1833400de0f7f50` | `e1e3f015a4b173f6df34aa54235c1017b2aaa555c777cd038f65d54b3bbdaa76` |

In the original records the task list `runtime/metamodel/experiments/zinc_smelting_expanded_v2/task_mapping_list.json` has the SHA-256 `df23ff9d58c4aace44403d94aba7bafa4f8c4a68877e321d77cdcbb5b703b802`.

The hashes of the two prompts in this directory and of the programs are those of the original records.

## Sections of the converter prompt

| Lines | Section |
|---|---|
| 4 to 7 | Task |
| 8 to 89 | Task level requirements, shared by both prompts: requirement text and program duties, configuration of the fixed source and of the target program, parameters, read groups, composite structures (the stirrer speed array is line 67), and the mapping set of the task (line 88) |
| 90 to 107 | Role of this program and how it communicates |
| 108 to 113 | Source endpoint and its deployment profile |
| 114 to 154 | Source data, mappings and ordered transform rules; the stirrer speed mapping is line 116, its ten source bindings lines 134 to 143 |
| 155 to 180 | Source protocol specification items; the two `error_model` items are lines 161 to 162 |
| 181 to 255 | Target data description, shared with the server prompt; the stirrer speed node is target object 2, lines 192 to 200 |
| 256 to 269 | How the target is written |
| 270 to 291 | Target protocol specification items |
| 292 to 319 | Library requirements |
| 320 to 335 | Hard requirements |
