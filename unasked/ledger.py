"""Append-only, hash-chained ledger of sealed hypotheses.

Each weekly batch is one JSONL file (one canonical record per line, each carrying its own SHA-256).
ledger/chain.jsonl links batches: link = sha256(prev_link + batch_sha256). Rewriting any past
record changes its hash, its batch hash and every later link, and git history shows when it was sealed."""
import hashlib, json, os
from .common import ROOT

LEDGER = os.path.join(ROOT, "ledger")
GENESIS = "0" * 64


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def sha(s):
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def hypothesis_id(key, concept, direction):
    return sha(canonical([key, concept, direction]))[:16]


def seal_record(rec):
    body = {k: v for k, v in rec.items() if k != "sha256"}
    return dict(body, sha256=sha(canonical(body)))


def chain(root=LEDGER):
    p = os.path.join(root, "chain.jsonl")
    return [json.loads(x) for x in open(p)] if os.path.exists(p) else []


def records(root=LEDGER):
    out = []
    for link in chain(root):
        with open(os.path.join(root, link["file"])) as f:
            out.extend(json.loads(x) for x in f if x.strip())
    return out


def append_batch(recs, date, root=LEDGER):
    links = chain(root)
    if any(l["date"] == date for l in links):
        return None
    sealed = [seal_record(r) for r in recs]
    rel = f"seals/{date}.jsonl"
    os.makedirs(os.path.join(root, "seals"), exist_ok=True)
    text = "".join(canonical(r) + "\n" for r in sealed)
    with open(os.path.join(root, rel), "w") as f:
        f.write(text)
    prev = links[-1]["link"] if links else GENESIS
    bsha = sha(text)
    link = {"date": date, "file": rel, "n": len(sealed), "batch_sha256": bsha, "prev": prev, "link": sha(prev + bsha)}
    with open(os.path.join(root, "chain.jsonl"), "a") as f:
        f.write(canonical(link) + "\n")
    return link


def verify(root=LEDGER):
    """Raise ValueError on any tampering; return (batches, records, head)."""
    prev, n = GENESIS, 0
    links = chain(root)
    for l in links:
        text = open(os.path.join(root, l["file"])).read()
        if sha(text) != l["batch_sha256"]:
            raise ValueError(f"{l['file']}: batch hash mismatch")
        if l["prev"] != prev or l["link"] != sha(prev + l["batch_sha256"]):
            raise ValueError(f"{l['file']}: chain broken")
        for line in text.splitlines():
            r = json.loads(line)
            if seal_record(r)["sha256"] != r["sha256"]:
                raise ValueError(f"{l['file']}: record {r.get('id')} altered")
            n += 1
        prev = l["link"]
    return len(links), n, prev


if __name__ == "__main__":
    b, n, head = verify()
    print(f"ledger OK: {b} batches, {n} sealed hypotheses, head {head}")
