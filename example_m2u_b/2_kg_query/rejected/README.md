# Inputs refused by the query step

Each folder holds the modified input file and `output.txt`, the command and what `query_kg.py` printed when it was run on the graph loaded from `../../../knowledge_graph/data`. In both cases the script stops before it writes anything and exits with code 1.

## 1_missing_mapping

`task_mapping_list.json` is the task list used when solving, with one mapping uid added to task M2U-B: `map:zinc_smelting_expanded_v2:m2u_co_stirrer_power`. No such mapping is in the graph. The pre-check of the listed mappings refuses the task:

```
refused: task M2U-B: mapping of the task list not found in the graph: map:zinc_smelting_expanded_v2:m2u_co_stirrer_power
```

Command, run in `example_m2u_b/2_kg_query`:

```bash
python query_kg.py --task M2U-B --task-list rejected/1_missing_mapping/task_mapping_list.json
```

## 2_port_conflict

`task_config.json` holds `simulation_config`, `requirements.parameters` and `data_access` of `../../1_instance/task_instance.json` (field `task`), with `simulation_config.fixed_fixture.port` changed from 15512 to 15513. The deployment profile of the source endpoint in the graph, `profile:zinc_v2_modbus_source_sim`, has port 15512. The consistency check refuses the task and keeps both values as they are:

```
refused: task M2U-B: the task configuration conflicts with the DeploymentProfile in the graph or with the task parameters; neither side was replaced:
[
 {
  "key": "port",
  "simulation_config.fixed_fixture": 15513,
  "profile": 15512,
  "profile_uid": "profile:zinc_v2_modbus_source_sim"
 }
]
```

Command, run in `example_m2u_b/2_kg_query`:

```bash
python query_kg.py --task M2U-B --task-config rejected/2_port_conflict/task_config.json
```
