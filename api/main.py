"""Argus real-time scoring service.

Runs a live simulated bank: transactions stream in, the shared FeatureEngine
computes features, the model scores them, and results go out over WebSocket.

    uvicorn api.main:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import time
from collections import OrderedDict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from argus.drift import feature_psi, level
from argus.features import FEATURES, FeatureEngine
from argus.model import ART, Scorer
from argus.simulator import DAY, FRAUD_TYPES, HOUR, SimConfig, World

SPEED = float(os.getenv("ARGUS_SPEED", "60"))          # simulated seconds per real second
WARMUP_DAYS = float(os.getenv("ARGUS_WARMUP_DAYS", "14"))   # >= training warm-up, so history-based features are settled
LABEL_DELAY = float(os.getenv("ARGUS_LABEL_DELAY_SIM_S", str(HOUR)))   # feedback arrives 1 sim-hour later
SIM_EPOCH = datetime(2026, 12, 1, tzinfo=timezone.utc)
TICK = 0.25


def clean(v):
    if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
        return None
    return v


class LiveBank:
    def __init__(self):
        self.scorer = Scorer()
        self.reference = json.loads((ART / "reference.json").read_text())
        self.metrics = json.loads((ART / "metrics.json").read_text())
        real = ART / "real_benchmark.json"          # the same method run on real card payments
        if real.exists():
            self.metrics["real"] = json.loads(real.read_text())
        self.world = World(SimConfig(seed=2026))
        self.fe = FeatureEngine()
        self.recent: deque = deque(maxlen=300)
        self.alerts: deque = deque(maxlen=100)
        self.store: OrderedDict = OrderedDict()             # txn_id -> full record
        self.window: deque = deque(maxlen=12000)            # ~1 sim-day, covers the daily cycle
        self.pending_labels: deque = deque()
        self.revealed: deque = deque(maxlen=20000)          # (sim_ts, decision, is_fraud, amount, fraud_type)
        self.totals = {"txns": 0, "approve": 0, "review": 0, "block": 0}
        self.attacks: list = []
        self.clients: set[WebSocket] = set()
        self.tps = deque(maxlen=40)
        self.last_attack_real = 0.0
        self.errors, self.last_error = 0, None
        self.started_real = None
        self.sim_start = WARMUP_DAYS * DAY + 10 * HOUR      # go live at 10:00, when the bank is busy

    # ------------------------------------------------------------------ sim
    def warmup(self):
        t0 = time.time()
        n = 0
        tail: deque = deque(maxlen=self.window.maxlen)
        for txn in self.world.stream(0.0, self.sim_start):
            tail.append(self.fe.process(txn))
            n += 1
        # seed the drift window with the most recent history so PSI is meaningful from the first second
        feats = list(tail)
        for i in range(0, len(feats), 1000):
            chunk = feats[i:i + 1000]
            for f, s in zip(chunk, self.scorer.score(chunk, top_k=0)):
                self.window.append((f, s["risk"]))
        print(f"[argus] warm-up: {n:,} historical txns replayed in {time.time() - t0:.1f}s")
        self.started_real = time.time()

    def sim_now(self) -> float:
        return self.sim_start + (time.time() - self.started_real) * SPEED

    def sim_iso(self, ts: float) -> str:
        return (SIM_EPOCH + timedelta(seconds=ts)).isoformat()

    def step(self) -> list[dict]:
        now = self.sim_now()
        batch = list(self.world.stream(0.0, now))
        if not batch:
            self.tps.append((time.time(), 0))
            self._reveal(now)
            return []
        feats = [self.fe.process(t) for t in batch]
        scores = self.scorer.score(feats)
        out = []
        for t, f, s in zip(batch, feats, scores):
            rec = {
                "txn_id": t["txn_id"], "ts": t["ts"], "time": self.sim_iso(t["ts"]),
                "customer_id": t["customer_id"], "channel": t["channel"], "category": t["category"] or "transfer",
                "amount": t["amount"], "merchant_id": t["merchant_id"], "payee_id": t["payee_id"],
                "device_id": t["device_id"], "ip_country": t["ip_country"], "lat": t["lat"], "lon": t["lon"],
                "risk": s["risk"], "decision": s["decision"], "reasons": s["reasons"],
                "flags": {"payee_new": clean(f["payee_new"]), "cop_result": f["cop_result"],
                          "device_new": clean(f["device_known"]) == 0, "ip_foreign": clean(f["ip_foreign"]) == 1},
                # ground truth is hidden from the model; the UI reveals it after the feedback delay
                "_is_fraud": t["is_fraud"], "_fraud_type": t["fraud_type"],
            }
            self.totals["txns"] += 1
            self.totals[s["decision"]] += 1
            self.store[t["txn_id"]] = {**rec, "features": {k: clean(v) for k, v in f.items()}}
            if len(self.store) > 8000:
                self.store.popitem(last=False)
            pub = self.public(rec)
            self.recent.appendleft(pub)
            if s["decision"] != "approve":
                self.alerts.appendleft(pub)
            self.window.append((f, s["risk"]))
            self.pending_labels.append(rec)
            out.append(pub)
        self.tps.append((time.time(), len(batch)))
        self._reveal(now)
        return out

    def public(self, rec: dict, reveal: bool = False) -> dict:
        r = {k: v for k, v in rec.items() if not k.startswith("_")}
        if reveal or (self.sim_now() - rec["ts"] >= LABEL_DELAY):
            r["label"] = {"is_fraud": rec["_is_fraud"], "fraud_type": rec["_fraud_type"]}
        return r

    def _reveal(self, now: float):
        while self.pending_labels and now - self.pending_labels[0]["ts"] >= LABEL_DELAY:
            r = self.pending_labels.popleft()
            self.revealed.append((r["ts"], r["decision"], r["_is_fraud"], r["amount"], r["_fraud_type"]))

    # ------------------------------------------------------------------ views
    def summary(self) -> dict:
        now = self.sim_now()
        horizon = now - 24 * HOUR
        rev = [r for r in self.revealed if r[0] >= horizon]
        fraud = [r for r in rev if r[2] == 1]
        caught = [r for r in fraud if r[1] != "approve"]
        legit_flagged = [r for r in rev if r[2] == 0 and r[1] != "approve"]
        legit_blocked = [r for r in rev if r[2] == 0 and r[1] == "block"]
        cutoff = time.time() - 10
        recent = [n for (t, n) in self.tps if t >= cutoff]
        by_type = {}
        for ft in FRAUD_TYPES:
            fx = [r for r in fraud if r[4] == ft]
            if fx:
                by_type[ft] = {"n": len(fx), "caught": sum(1 for r in fx if r[1] != "approve")}
        return {
            "sim_time": self.sim_iso(now), "speed": SPEED,
            "tps": round(sum(recent) / 10, 1),
            "totals": self.totals,
            "window_hours": 24,
            "labelled": len(rev),
            "fraud_seen": len(fraud),
            "fraud_caught": len(caught),
            "recall": round(len(caught) / len(fraud), 4) if fraud else None,
            "fraud_amount_prevented": round(sum(r[3] for r in caught), 2),
            "fraud_amount_missed": round(sum(r[3] for r in fraud if r[1] == "approve"), 2),
            "alert_precision": round(len(caught) / (len(caught) + len(legit_flagged)), 4)
            if (caught or legit_flagged) else None,
            "legit_blocked": len(legit_blocked),
            "by_type": by_type,
            "thresholds": {"review": self.scorer.t_review, "block": self.scorer.t_block},
            "attacks": self.attacks[-10:],
        }

    def drift(self) -> dict:
        feats = [f for f, _ in self.window]
        scores = [s for _, s in self.window]
        rows = []
        for name in FEATURES:
            v = feature_psi(self.reference[name], [f.get(name) for f in feats])
            rows.append({"feature": name, "psi": None if v is None else round(v, 4), "status": level(v)})
        sv = feature_psi(self.reference["__score__"], scores)
        rows.sort(key=lambda r: -(r["psi"] or 0))
        now = self.sim_now()
        rev = [r for r in self.revealed if r[0] >= now - 24 * HOUR]
        fraud = [r for r in rev if r[2] == 1]
        missed = sum(1 for r in fraud if r[1] == "approve")
        alpha = self.scorer.policy["alpha_fraud"]
        cov = None if len(fraud) < 10 else 1 - missed / len(fraud)
        return {
            "window": len(feats),
            "score_psi": None if sv is None else round(sv, 4), "score_status": level(sv),
            "features": rows,
            "conformal": {"target_fraud_coverage": 1 - alpha, "live_fraud_coverage": cov,
                          "n_fraud": len(fraud),
                          "status": "insufficient" if cov is None else ("ok" if cov >= 1 - alpha - 0.05 else "violated")},
        }


bank: LiveBank | None = None


async def run_loop():
    while True:
        try:
            out = bank.step()
            if out and bank.clients:
                msg = json.dumps({"type": "txns", "data": out, "summary": {
                    "sim_time": bank.sim_iso(bank.sim_now()), "totals": bank.totals}})
                dead = []
                for ws in list(bank.clients):
                    try:
                        await ws.send_text(msg)
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    bank.clients.discard(ws)
        except Exception as e:  # keep the stream alive whatever happens
            import traceback
            bank.errors += 1
            bank.last_error = traceback.format_exc()[-1500:]
            print("[argus] loop error:", repr(e), flush=True)
        await asyncio.sleep(TICK)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global bank
    bank = LiveBank()
    await asyncio.to_thread(bank.warmup)
    task = asyncio.create_task(run_loop())
    yield
    task.cancel()


app = FastAPI(title="Argus API", version="0.1.0", lifespan=lifespan,
              description="Real-time payment fraud detection: live scoring, explanations, drift.")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("ARGUS_CORS", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"])


@app.get("/api/health")
def health():
    return {"ok": True, "sim_time": bank.sim_iso(bank.sim_now()), "txns": bank.totals["txns"],
            "loop_errors": bank.errors, "last_error": bank.last_error}


@app.get("/api/metrics")
def metrics():
    return bank.metrics


@app.get("/api/live/summary")
def live_summary():
    return bank.summary()


@app.get("/api/live/recent")
def live_recent(limit: int = 50, alerts_only: bool = False):
    src = bank.alerts if alerts_only else bank.recent
    return [bank.public(bank.store[r["txn_id"]]) if r["txn_id"] in bank.store else r
            for r in list(src)[: max(1, min(limit, 300))]]


@app.get("/api/txn/{txn_id}")
def txn(txn_id: str):
    rec = bank.store.get(txn_id)
    if not rec:
        raise HTTPException(404, "transaction not in live buffer")
    r = bank.public(rec)
    r["features"] = rec["features"]
    return r


_drift_cache: dict = {"t": 0.0, "v": None}
DRIFT_TTL = float(os.getenv("ARGUS_DRIFT_TTL", "8"))     # PSI over 12k rows is the heaviest call: share it


@app.get("/api/drift")
def drift():
    if _drift_cache["v"] is None or time.time() - _drift_cache["t"] > DRIFT_TTL:
        _drift_cache["v"], _drift_cache["t"] = bank.drift(), time.time()
    return _drift_cache["v"]


class AttackIn(BaseModel):
    type: str = Field(..., description="card_testing | account_takeover | app_scam | crypto_cashout")
    victims: int = Field(6, ge=1, le=20)


@app.post("/api/attack")
def attack(a: AttackIn):
    if a.type not in FRAUD_TYPES:
        raise HTTPException(400, f"type must be one of {FRAUD_TYPES}")
    if time.time() - bank.last_attack_real < 5:
        raise HTTPException(429, "one attack every 5 seconds")
    bank.last_attack_real = time.time()
    now = bank.sim_now()
    bank.world.launch_attack(a.type, now + 30, a.victims)
    rec = {"type": a.type, "victims": a.victims, "sim_time": bank.sim_iso(now),
           "novel": a.type == "crypto_cashout"}
    bank.attacks.append(rec)
    return rec


COUNTRY_LOC = {"FR": (48.857, 2.352), "RO": (44.427, 26.103), "SG": (1.352, 103.82),
               "US": (40.713, -74.006), "NG": (6.524, 3.379), "IN": (19.076, 72.878)}


class ScoreIn(BaseModel):
    customer_id: str = "C00042"
    channel: str = "transfer"
    amount: float = Field(2500, gt=0, le=100_000)
    category: str | None = None
    payee_id: str | None = None
    payee_account_age_days: int | None = 12
    cop_result: str | None = "no_match"
    device_id: str | None = None
    ip_country: str | None = "GB"
    lat: float | None = None
    lon: float | None = None


@app.post("/api/score")
def score(t: ScoreIn):
    """Score a hand-crafted transaction against a real live customer, without changing their state."""
    now = bank.sim_now()
    c = bank.fe.cust.get(t.customer_id)
    if c is None or c.n == 0:
        raise HTTPException(404, "unknown customer (try C00000-C05999)")
    txn = t.model_dump()
    if txn["channel"] != "transfer":
        txn["payee_id"] = txn["payee_account_age_days"] = txn["cop_result"] = None
        txn["category"] = txn["category"] or "electronics"
    else:
        txn["category"] = None
        if txn["payee_id"] == "MULE":               # an account other victims are paying right now
            week = now - 7 * DAY
            mules = bank.world.mule_ids
            txn["payee_id"] = max(mules, key=lambda m: sum(1 for e in bank.fe.payee.get(m, ()) if e[0] >= week))
            txn["payee_account_age_days"] = bank.world.payee_meta[txn["payee_id"]].get("age_days", txn["payee_account_age_days"])
        elif not txn["payee_id"]:                    # "known payee": someone they've really paid before
            txn["payee_id"] = next(iter(c.payees), "P-known")
            txn["cop_result"], txn["payee_account_age_days"] = "match", 2500
    if txn["channel"] == "in_store":
        txn["device_id"] = txn["ip_country"] = None
    elif txn["ip_country"] in COUNTRY_LOC and txn["lat"] is None:
        txn["lat"], txn["lon"] = COUNTRY_LOC[txn["ip_country"]]
    if txn["device_id"] is None and txn["channel"] != "in_store":
        txn["device_id"] = max(c.devices, key=lambda d: c.devices[d][1]) if c.devices else "D-new"
    if txn["lat"] is None and c.last_loc:
        txn["lat"], txn["lon"] = c.last_loc
    txn.update(ts=now, merchant_id="M-demo" if txn["channel"] != "transfer" else None)
    f = bank.fe.process(txn, update=False)
    s = bank.scorer.score([f])[0]
    return {**s, "features": {k: clean(v) for k, v in f.items()}}


@app.get("/api/customers/sample")
def customers_sample(n: int = 8):
    ids = [cid for cid, c in list(bank.fe.cust.items())[:400] if c.n >= 10][:n]
    out = []
    for cid in ids:
        c = bank.fe.cust[cid]
        out.append({"customer_id": cid, "history": c.n,
                    "home_country": max(c.countries, key=c.countries.get) if c.countries else None,
                    "devices": list(c.devices)[-2:], "typical_amount": round(math.expm1(c.ew_mean), 2)})
    return out


@app.websocket("/ws/stream")
async def ws_stream(ws: WebSocket):
    await ws.accept()
    bank.clients.add(ws)
    try:
        await ws.send_text(json.dumps({"type": "hello", "recent": list(bank.recent)[:50],
                                       "summary": bank.summary()}))
        while True:
            await ws.receive_text()      # keep-alive pings from the client
    except WebSocketDisconnect:
        pass
    finally:
        bank.clients.discard(ws)
