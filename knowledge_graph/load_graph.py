#!/usr/bin/env python3
"""Load the knowledge graph of the two examples into an empty Neo4j 4.4 database.

Connection settings come from the environment:
  NEO4J_URI       default bolt://127.0.0.1:7687
  NEO4J_USER      default neo4j
  NEO4J_PASSWORD  required

The script refuses to write into a database that already has nodes. It creates the
constraints of constraints.cypher, writes the nodes of data/<label>.json and the
relationships of data/relations.json, then prints the node count of each label and the
relationship count, next to the counts expected from the data files.
"""
import json
import os
import sys
import time
from pathlib import Path

from neo4j import GraphDatabase
from neo4j.exceptions import ServiceUnavailable

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
LABEL_FILES = [("Protocol", "protocols.json"), ("ProtocolSpec", "protocol_specs.json"),
               ("SpecItem", "spec_items.json"), ("Endpoint", "endpoints.json"),
               ("DeploymentProfile", "deployment_profiles.json"), ("StoragePolicy", "storage_policies.json"),
               ("SemanticPoint", "semantic_points.json"), ("EndpointBinding", "endpoint_bindings.json"),
               ("AddressMapping", "address_mappings.json"), ("TransformRule", "transform_rules.json"),
               ("Device", "devices.json")]
REL_KEYS = ("type", "from_uid", "to_uid")


def connect(uri, user, password, wait_s=90):
    drv = GraphDatabase.driver(uri, auth=(user, password))
    t0 = time.time()
    while True:
        try:
            drv.verify_connectivity()
            return drv
        except ServiceUnavailable:
            if time.time() - t0 > wait_s:
                raise
            time.sleep(2)


def statements(path):
    text = "\n".join(l for l in path.read_text(encoding="utf-8").splitlines() if not l.strip().startswith("//"))
    return [s.strip() for s in text.split(";") if s.strip()]


def main():
    uri = os.environ.get("NEO4J_URI", "bolt://127.0.0.1:7687")
    user = os.environ.get("NEO4J_USER", "neo4j")
    password = os.environ.get("NEO4J_PASSWORD")
    if not password:
        sys.exit("NEO4J_PASSWORD is not set")
    nodes = {lbl: json.loads((DATA / fn).read_text(encoding="utf-8")) for lbl, fn in LABEL_FILES}
    rels = json.loads((DATA / "relations.json").read_text(encoding="utf-8"))
    label_of = {n["uid"]: lbl for lbl, ns in nodes.items() for n in ns}

    drv = connect(uri, user, password)
    with drv.session() as s:
        existing = s.run("MATCH (n) RETURN count(n) AS c").single()["c"]
        if existing:
            drv.close()
            sys.exit(f"refused: the database at {uri} already has {existing} nodes. "
                     "Load the graph into an empty database, for example the one of docker-compose.yml.")
        for st in statements(HERE / "constraints.cypher"):
            s.run(st).consume()
        for lbl, ns in nodes.items():
            rows = [{k: v for k, v in n.items() if v is not None} for n in ns]
            s.run(f"UNWIND $rows AS row CREATE (n:{lbl}) SET n = row", rows=rows).consume()
        by_key = {}
        for r in rels:
            key = (r["type"], label_of[r["from_uid"]], label_of[r["to_uid"]])
            props = {k: v for k, v in r.items() if k not in REL_KEYS and v is not None}
            by_key.setdefault(key, []).append({"f": r["from_uid"], "t": r["to_uid"], "p": props})
        for (typ, fl, tl), rows in sorted(by_key.items()):
            done = s.run(f"UNWIND $rows AS r MATCH (a:{fl} {{uid: r.f}}) MATCH (b:{tl} {{uid: r.t}}) "
                         f"CREATE (a)-[x:{typ}]->(b) SET x = r.p RETURN count(x) AS c", rows=rows).single()["c"]
            if done != len(rows):
                sys.exit(f"relationship {typ} {fl}->{tl}: wrote {done} of {len(rows)}")
        got = {r["l"]: r["c"] for r in s.run("MATCH (n) RETURN labels(n)[0] AS l, count(n) AS c")}
        n_rel = s.run("MATCH ()-[r]->() RETURN count(r) AS c").single()["c"]
    drv.close()

    print(f"{'label':20} {'in graph':>9} {'in data':>8}")
    ok = True
    for lbl, ns in nodes.items():
        ok &= got.get(lbl, 0) == len(ns)
        print(f"{lbl:20} {got.get(lbl, 0):9} {len(ns):8}")
    print(f"{'nodes total':20} {sum(got.values()):9} {len(label_of):8}")
    print(f"{'relationships':20} {n_rel:9} {len(rels):8}")
    ok &= n_rel == len(rels)
    print("loaded" if ok else "counts differ")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
