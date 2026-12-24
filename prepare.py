"""Build the fixed train/val/test splits. Run once; the outputs are then frozen."""
import hashlib, json, re, sys, time
import numpy as np, pyarrow.parquet as pq
from tokenizers import Tokenizer, models, pre_tokenizers, decoders, trainers

RAW = "data/raw/000_00000.parquet"
SOURCE = "HuggingFaceFW/fineweb-edu@87f09149ef4734204d70ed1d046ddc9ca3f2b8f9 sample/10BT/000_00000.parquet"
TRAIN_BYTES, VOCAB, TOK_TRAIN_BYTES = 2_500_000_000, 16384, 200_000_000
t0 = time.time()

def split_of(text):
    # Keyed on the normalised opening, so near-copies with the same opening share a split.
    key = re.sub(r"\W+", "", text[:600].lower())[:200]
    h = int.from_bytes(hashlib.sha256(key.encode()).digest()[:8], "big") % 1000
    return "val" if h < 10 else "test" if h < 20 else "train"

out = {s: open(f"data/{s}.bytes", "wb") for s in ("train", "val", "test")}
n = {s: [0, 0] for s in out}; seen = set(); dup = 0
pf = pq.ParquetFile(RAW)
for batch in pf.iter_batches(batch_size=4096, columns=["text"]):
    for text in batch.column(0).to_pylist():
        text = text.replace("\0", ""); b = text.encode("utf-8")
        if len(b) < 200: continue
        h = hashlib.sha256(b).digest()[:12]
        if h in seen: dup += 1; continue
        seen.add(h); s = split_of(text)
        out[s].write(b + b"\0"); n[s][0] += 1; n[s][1] += len(b) + 1
    if n["train"][1] >= TRAIN_BYTES: break
for f in out.values(): f.close()
print("splits", n, "exact duplicates dropped", dup, f"{time.time()-t0:.0f}s", flush=True)

def docs(path, limit=None, block=32 << 20):
    rest = b""; done = 0
    with open(path, "rb") as f:
        while (b := f.read(block)):
            parts = (rest + b).split(b"\0"); rest = parts.pop(); done += len(b)
            yield [p.decode("utf-8") for p in parts]
            if limit and done >= limit: return
    assert limit or rest == b""

tok = Tokenizer(models.BPE())
tok.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
tok.decoder = decoders.ByteLevel()
tok.train_from_iterator((d for ds in docs("data/train.bytes", TOK_TRAIN_BYTES) for d in ds),
    trainers.BpeTrainer(vocab_size=VOCAB, special_tokens=["<|doc|>"], show_progress=False,
                        initial_alphabet=pre_tokenizers.ByteLevel.alphabet()))
assert tok.get_vocab_size() == VOCAB and tok.token_to_id("<|doc|>") == 0
tok.save("data/tokenizer.json"); print("tokenizer", f"{time.time()-t0:.0f}s", flush=True)

ntok = 0
with open("data/train.bpe16k.u16", "wb") as f:
    for ds in docs("data/train.bytes"):
        a = []
        for e in tok.encode_batch_fast(ds, add_special_tokens=False): a += e.ids; a.append(0)
        np.asarray(a, dtype=np.uint16).tofile(f); ntok += len(a)

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        while (b := f.read(1 << 24)): h.update(b)
    return h.hexdigest()
files = ["train.bytes", "train.bpe16k.u16", "val.bytes", "test.bytes", "tokenizer.json"]
meta = dict(source=SOURCE, docs={s: v[0] for s, v in n.items()}, bytes={s: v[1] for s, v in n.items()},
            duplicates_dropped=dup, vocab=VOCAB, train_tokens=ntok, bytes_per_token=n["train"][1] / ntok,
            sha256={p: sha("data/" + p) for p in files})
json.dump(meta, open("data/meta.json", "w"), indent=1); print(json.dumps(meta, indent=1), f"{time.time()-t0:.0f}s")
