"""Reproducible offline smoke evaluation; no third-party calls or hidden test set."""
import json, tempfile, statistics, time, os
from pathlib import Path
import fitz
from fastapi.testclient import TestClient
from app.main import create_app
from app.providers import ModelGateway, QdrantIndex

ROOT=Path(__file__).resolve().parents[1]
CASES=[
    ("direct","Nova warranty?",["24 months"],False,1),
    ("direct","Atlas warranty?",["12 months"],False,1),
    ("direct","Nova subscription?",["499"],False,1),
    ("direct","Atlas subscription?",["799"],False,1),
    ("direct","Nova shipping?",["3 business days"],False,1),
    ("direct","Atlas returns?",["30 days"],False,1),
    ("comparison","Compare warranty across both documents",["24 months","12 months"],False,2),
    ("comparison","Compare returns across both documents",["14 days","30 days"],False,2),
    ("decomposition","Nova warranty and Atlas shipping?",["24 months","5 business days"],False,2),
    ("decomposition","Atlas warranty and Nova subscription?",["12 months","499"],False,2),
    ("rewrite","Nova payment due?",["December 31"],False,1),
    ("unanswerable","What is the Nova CEO name?",[],True,0),
    ("unanswerable","What is the capital of Mars?",[],True,0),
    ("unanswerable","What is the Nova warranty price?",[],True,0),
]
def main():
    # Force genuinely offline mode even on machines with environment keys.
    gateway=ModelGateway()
    gateway.ollama=""; gateway.embed_model=""; gateway.embed_id="hash:v1"; gateway.gemini_key=""
    remote=QdrantIndex(); remote.url=""
    with tempfile.TemporaryDirectory() as folder:
        app=create_app(Path(folder)/"bench.db",gateway,remote)
        with TestClient(app) as c:
            ids=[]
            for name in ("Nova_Policy.txt","Atlas_Policy.txt"):
                raw=(ROOT/"examples"/name).read_bytes(); r=c.post("/api/documents",files={"file":(name,raw)}); r.raise_for_status(); ids.append(r.json()["document"]["id"])
            results={}
            for mode in ("traditional","agentic"):
                rows=[]
                for kind,question,expected,abstain,docs in CASES:
                    c.delete("/api/chat")
                    res=c.post("/api/chat",json={"question":question,"strategy":mode,"document_ids":ids}).json()
                    actual_docs=len({x["document_id"] for x in res["citations"]})
                    valid=all(x["document_id"] in ids and x["excerpt"] for x in res["citations"])
                    passed=res["abstained"]==abstain and all(s in res["answer"] for s in expected) and actual_docs>=docs and valid
                    rows.append({"case":kind,"question":question,"pass":passed,"latency_ms":res["latency_ms"],"abstained":res["abstained"],"citations":len(res["citations"])})
                results[mode]={"passed":sum(x["pass"] for x in rows),"total":len(rows),"median_agent_latency_ms":round(statistics.median(x["latency_ms"] for x in rows),2),"cases":rows}
            pdf=fitz.open()
            for i in range(100):
                page=pdf.new_page(); page.insert_text((40,60),f"Section {i+1} of synthetic operations manual. Warranty policy and inventory controls. "*3,fontsize=8)
                page.insert_text((40,90),f"Test record {i+1}. No real personal data.",fontsize=10)
            raw=pdf.tobytes(); pdf.close()
            start=time.perf_counter(); res=c.post("/api/documents",files={"file":("Synthetic_100_pages.pdf",raw)}); res.raise_for_status()
            elapsed=round((time.perf_counter()-start)*1000,2)
            duplicate=c.post("/api/documents",files={"file":("Synthetic_100_pages.pdf",raw)}).json()
            report={"scope":"Synthetic fixture, offline hashed vectors + BM25; in-process API; not real-world accuracy or LLM benchmark.","evaluation":results,"ingestion":{"file":"Synthetic 100-page text PDF","bytes":len(raw),"chunks":res.json()["document"]["chunks"],"api_wall_ms":elapsed,"duplicate_ms":duplicate["elapsed_ms"],"deduplicated":duplicate["duplicate"]}}
    out=ROOT/"docs"/"evaluation-results.json"; out.write_text(json.dumps(report,indent=2)+"\n")
    for mode,r in results.items(): print(f"{mode}: {r['passed']}/{r['total']} checks, median {r['median_agent_latency_ms']} ms")
    print("Ingestion:",report["ingestion"])
    return report
if __name__=="__main__": main()
