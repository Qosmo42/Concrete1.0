import os as _os
ROOT = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
import importlib.machinery, importlib.util, os, types
loader = importlib.machinery.SourceFileLoader("scrub", os.path.join(ROOT, "overlay/usr/local/bin/scrub"))
spec = importlib.util.spec_from_loader("scrub", loader); m = importlib.util.module_from_spec(spec); loader.exec_module(m)
path = os.path.join(ROOT, "tests", "ow.img"); size = 20*1024*1024 + 512*8      # not a multiple of the 8 MiB chunk
with open(path, "wb") as f: f.write(os.urandom(size))
j = m.Job({"path": path, "name": "x", "tran": "sata", "serial": "", "size": size}, m.get_tz("UTC")); j.cmdlog = []
for key in ("overwrite", "overwrite-dod3"):
    ok, detail = m.m_overwrite(j, "t", key); print(key, ok, detail)
    pat, seed = j.last_pass
    r = m.verify_pattern_full(j, size, pat, seed); print("  verify:", r)
    assert ok and r["mismatched_chunks"] == 0 and r["read_errors"] == 0
    data = open(path, "rb").read()
    if pat == "zero": assert data.count(0) == size
    if pat == "random": assert data.count(0) < size // 100          # really random, not zeros
    # tamper: flip one byte in the middle -> verification must fail
    with open(path, "r+b") as f: f.seek(size // 2); b = f.read(1); f.seek(size // 2); f.write(bytes([b[0] ^ 1])); f.flush(); os.fsync(f.fileno())
    r2 = m.verify_pattern_full(j, size, pat, seed); print("  tampered:", r2); assert r2["mismatched_chunks"] == 1
os.remove(path); print("overwrite engine OK")
# planning / classification matrix
def mk(std, media="SSD", kind="nvme", ctrl=None, fb="overwrite"):
    jj = m.Job({"path": "/dev/nvme9n1", "name": "nvme9n1", "tran": "nvme" if kind == "nvme" else "sata", "serial": "S1", "partitions": [], "size": 1}, m.get_tz("UTC"))
    jj.std = std; jj.kind = kind; jj.ident = {"media_type": media}; jj.nvme_ctrl = ctrl
    cfg = dict(m.DEFAULT_CFG, standard=std, fallback=fb); m.plan_methods(jj, cfg, []); return jj
c = {"sanicap": 3, "fna": 4, "oacs": 2}
print([k for k, _, _ in mk("nist-purge", ctrl=c).plan])
print([k for k, _, _ in mk("nist-purge", ctrl=dict(c), fb="skip").plan] )
assert [k for k, _, _ in mk("nist-purge", ctrl=c).plan] == ["nvme-sanitize-block","nvme-sanitize-crypto","nvme-format-ses2","nvme-format-ses1","overwrite"]
cfgc = dict(m.DEFAULT_CFG, hw_order="crypto-first"); jj = mk("nist-purge", ctrl=c); jj.notes=[]; m.plan_methods(jj, cfgc, []); assert jj.plan[0][0]=="nvme-sanitize-crypto"
assert mk("nist-purge", ctrl={"sanicap":0,"fna":0,"oacs":0}, fb="skip").plan == []
assert [k for k,_,_ in mk("nist-clear", ctrl=c).plan] == ["overwrite"]
assert [k for k,_,_ in mk("dod-3pass", ctrl=c).plan] == ["overwrite-dod3"] and mk("dod-3pass", ctrl=c).notes
ver = {"verdict": "PASS - x"}
for std, final, want in [("nist-purge", ("nvme-format-ses1","l","PURGE",ver), True), ("pci-dss", ("overwrite","l","CLEAR",ver), False),
                         ("ieee-2883", ("ata-enhanced","l","PURGE",ver), True), ("nist-clear", ("overwrite","l","CLEAR",ver), True),
                         ("dod-3pass", ("overwrite-dod3","l","CLEAR",ver), True), ("dod-3pass", ("overwrite","l","CLEAR",ver), False), ("nist-purge", None, False)]:
    jj = mk(std, ctrl=c); r = m.classify(jj, final); assert r["standard_met"] is want, (std, r); print(" %-10s -> %-14s met=%s | %s" % (std, r["status"], r["standard_met"], r["headline"]))
# config sanitising
assert m.sanitize_cfg({"standard": "bogus", "tzname": "Nope/Zone", "operator": "A", "evil": 1})["standard"] == "nist-purge"
assert m.sanitize_cfg({"tzname": "Nope/Zone"})["tzname"] == "UTC"
print("plan/classify/config OK")
