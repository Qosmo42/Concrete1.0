# Knowledge-driven synthesis of protocol converters: two worked tasks

This repository holds, step by step, the materials of two protocol conversion tasks solved with the method of the paper *Automating Industrial Edge Interoperability: Knowledge-Driven Agentic Synthesis of Protocol Converters*, with scripts to query the knowledge graph, call a model, run the generated programs and check that the steps refer to each other.

| Folder | Task | Direction |
|---|---|---|
| `example_m2u_b/` | M2U-B, the example of Section III-E; its correction rounds are the example of Section V-C | Modbus TCP to OPC UA |
| `example_u2s_b/` | U2S-B | OPC UA to S7comm |

The complete prompts of the paper's example, as the model received them, are linked in [`example_m2u_b/3_prompt/README.md`](example_m2u_b/3_prompt/README.md#the-complete-prompt-of-the-papers-example).

## The six steps

Each example folder has one subfolder per step.

| Step | Term in the paper |
|---|---|
| `1_instance` | machine-readable instance |
| `2_kg_query` | retrieved knowledge |
| `3_prompt` | program construction plan |
| `4_llm` | generated code |
| `5_verification` | test cases |
| `6_run` | none |

## Layout

| Path | Content |
|---|---|
| `knowledge_graph/` | Neo4j compose file, constraints, the graph data used by both tasks, and `load_graph.py` |
| `example_m2u_b/1_instance/` | `task_instance.json`, and in `README.md` where each part of the instance is found (address, type, encoding, ordered transforms, composite indices, trigger, deadline, missing or conflicting information, error handling) |
| `example_m2u_b/2_kg_query/` | `query_kg.py`, `queries.cypher`, the recorded task context and retrieved knowledge, and two inputs that the query step refuses (`rejected/`) |
| `example_m2u_b/3_prompt/` | Construction plan, checks before generation, and the two prompts |
| `example_m2u_b/4_llm/` | `call_llm.py`, the four recorded model requests with the raw replies, and the programs of versions v0, v1 and v2 |
| `example_m2u_b/5_verification/` | Test cases, `make_assertions.py` and `assertions.csv`, the summary of the solving record, and the correction rounds |
| `example_m2u_b/6_run/` | `run_demo.py` and the accepted programs |
| `example_u2s_b/` | The same six steps for U2S-B, with two model requests and one version; it uses the scripts of `example_m2u_b/` |
| `runtime/` | Data source, target checker and orchestration used by `run_demo.py` |
| `check_trace.py` | Checks the links between the steps of both examples |

`example_m2u_b/README.md` follows one mapping, the stirrer speed array, through all six steps.

## Run

Requirements: Python 3.9 (tested with 3.9.23) and the packages in `requirements.txt`; Docker only for step 2. Tested on macOS.

```bash
python3.9 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

Step 2, start the graph, load it and query it:

```bash
cd knowledge_graph
export NEO4J_PASSWORD=pcdemo-password
docker compose up -d
python load_graph.py
cd ../example_m2u_b/2_kg_query
export NEO4J_URI=bolt://127.0.0.1:7687
python query_kg.py --task M2U-B --compare
python query_kg.py --task U2S-B --compare
cd ../../knowledge_graph
docker compose down -v
cd ..
```

Step 4, call a model with an OpenAI-compatible chat completions endpoint:

```bash
cd example_m2u_b/4_llm
export LLM_BASE_URL=<URL> LLM_API_KEY=<key> LLM_MODEL=<model>
python call_llm.py --prompt ../3_prompt/prompt_converter.txt --out my_calls/converter
cd ../..
```

Step 5, write the assertion tables:

```bash
cd example_m2u_b/5_verification
python make_assertions.py --task M2U-B
python make_assertions.py --task U2S-B
cd ../..
```

Step 6, run the accepted programs and check them for 100 update rounds:

```bash
cd example_m2u_b/6_run
./run_demo.sh M2U-B
./run_demo.sh U2S-B
cd ../..
```

Check the links between the steps:

```bash
python check_trace.py
```

Without Docker or a model key, steps 2 and 4 can be read from the records in the repository: the recorded task context and retrieved knowledge in `2_kg_query/`, and the recorded model calls, raw replies and programs in `4_llm/`.

## Notes

- Both solves used temperature 0.1, max_tokens 8192 and thinking disabled. The M2U-B solve is the one used for the correction example of Section V-C.
- The task materials, the prompts and the model replies are in Chinese where they were Chinese when the tasks were solved, and are kept so.
- One name was replaced throughout: the file name of the original point table, now `原始通讯点表.xlsx`. Local details were also removed from the records: absolute project paths were made relative, the Python installation path became `python` or `<python>`, the database address in `audit.kg_uri` became `bolt://localhost:<port>`, and one line of the construction plan that named local processes was shortened. `review_status` was updated to the result of the expert check, and the note on how the S7 specification documents and items were prepared is now one sentence for all of them. The status of the task lists was updated to `reviewed`, and outdated working notes were removed from the expanded task list and from the requirements of the original case. The local database ports were removed from the port protection in `runtime/` and from the port note in the requirements of the original case, and the intranet PLC address in those requirements was replaced by the documentation address `192.0.2.10`. Hashes in the construction plan, in the task instances, in the task contexts and in `runtime/.../prepare.json` are computed on the replaced and updated content; the hashes of the original records are in `example_m2u_b/3_prompt/README.md`. The two correction prompts of M2U-B differ from the prompts as sent only in the paths of a quoted traceback, so their file hashes differ from the recorded ones; `example_m2u_b/4_llm/model_calls/req3_*/prompt.md` and `req4_*/prompt.md` give both. The generated programs and the raw model replies are unchanged.
- `runtime/` keeps the directory layout of the project so that its scripts run unchanged: `dataset/zinc_smelting_case/expanded_v2/` holds the point tables and conversion requirements of the two tasks, `dataset/zinc_smelting_case/conversion_requirements.json` is the requirements file of the original case, which the scripts check for when they start, `metamodel/experiments/zinc_smelting_case/` the endpoint programs and verification clients, `metamodel/experiments/zinc_smelting_expanded_v2/` the task list, test cases and continuous update test, `metamodel/config/` the toolchain settings, and `metamodel/generator/generate_suite.py` the few generator functions the test uses, for context hashing, source bindings and start commands.
