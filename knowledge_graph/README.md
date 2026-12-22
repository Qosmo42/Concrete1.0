# Knowledge graph of the two examples

| Path | Content |
|---|---|
| `docker-compose.yml` | Neo4j 4.4.11, ports bound to 127.0.0.1 |
| `constraints.cypher` | Uniqueness constraints and indexes |
| `load_graph.py` | Loads `data/` into an empty database and prints the counts |
| `data/<label>.json` | Nodes of one label, sorted by `uid`, with all their properties |
| `data/relations.json` | Relationships with `type`, `from_uid`, `to_uid` and their properties, sorted by `rel_uid` |

The data is the part of the graph that the two tasks use. It holds every node and relationship written for the zinc smelting case, 485 nodes and 836 relationships: device, semantic points, endpoints, deployment profiles, storage policies, endpoint bindings, address mappings and transform rules. It also holds the nodes of the three protocols they refer to: 3 protocols, 11 specification documents, 56 specification items, with their 67 `HAS_SPEC` and `HAS_ITEM` relationships. Last, it holds one transform rule from an earlier import that task M2U-B uses (`rule:tr_word2_float32_be`). In all there are 556 nodes and 903 relationships. When the tasks were solved, the graph also held other cases, 770 nodes and 1265 relationships in all. The subset is enough for the queries of step 2, which give the same task contexts as recorded.

| Label | Nodes |
|---|---|
| Protocol | 3 |
| ProtocolSpec | 11 |
| SpecItem | 56 |
| Endpoint | 4 |
| DeploymentProfile | 4 |
| StoragePolicy | 2 |
| SemanticPoint | 108 |
| EndpointBinding | 265 |
| AddressMapping | 94 |
| TransformRule | 8 |
| Device | 1 |

Text properties such as descriptions and notes are in Chinese, as they were written. In `source_ref` properties, the file name of the original point table was replaced by `原始通讯点表.xlsx`.

The graph instance and the protocol knowledge were checked by experts before the experiments. The protocol specification items were extracted from the specification documents with the assistance of a large language model and then checked one by one by experts. `review_status` records this check.

## Start and load

```bash
export NEO4J_PASSWORD=pcdemo-password      # any password of your own
docker compose up -d
python load_graph.py
```

`load_graph.py` reads `NEO4J_URI` (default `bolt://127.0.0.1:7687`), `NEO4J_USER` (default `neo4j`) and `NEO4J_PASSWORD`. It waits up to 90 s for the database, refuses a database that already has nodes, and ends with `loaded` and exit code 0 when every count equals the data. To use other ports, set `NEO4J_HTTP_PORT` and `NEO4J_BOLT_PORT` before `docker compose up -d`, and `NEO4J_URI` to match.

When done:

```bash
docker compose down -v
```

This removes the container and its data volume.
