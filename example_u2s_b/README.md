# Task U2S-B: OPC UA to S7comm

U2S-B reads two Float arrays of five setpoints for the cobalt removal tanks from an OPC UA source and writes each element as a big endian Real into data block 6 of an S7 server. The first generated version passed verification, so there was no correction.

The folders have the same layout as `../example_m2u_b/`. The scripts there serve both tasks: give them `--task U2S-B`, or `U2S-B` for `run_demo.sh`.

| Folder | Content |
|---|---|
| `1_instance/` | `task_instance.json`, the instantiated task: 10 directed mappings, one per array element |
| `2_kg_query/` | `full_task_context.json` (recorded task context) and `retrieved_knowledge.json` (its protocol part); query with `../example_m2u_b/2_kg_query/query_kg.py --task U2S-B --compare` |
| `3_prompt/` | `artifact_manifest.json`, `pre_generation_checks.json`, `prompt_converter.txt`, `prompt_target_server.txt` |
| `4_llm/` | `model_calls/req1_converter_initial/`, `model_calls/req2_target_server_initial/`, `versions/v0/` |
| `5_verification/` | `solving_test_cases.json`, `evaluation_cases.json`, `assertions.csv` (51 rows, made with `../example_m2u_b/5_verification/make_assertions.py --task U2S-B`), `run_record.json`, `rounds/v0/` |
| `6_run/` | `suite/`, the programs of version v0; run with `../example_m2u_b/6_run/run_demo.sh U2S-B` |
