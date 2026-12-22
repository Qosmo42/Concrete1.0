"""Zero-trust security utilities for paper-only system (enhanced v214)."""
import hashlib
import hmac
import json
import re
from datetime import datetime
from typing import Any, Dict, List, Optional
import time
import pandas as pd
import numpy as np
import base64

class RateLimiter:
    def __init__(self, capacity: int = 50, refill_rate: float = 1.0, burst: int = 20):
        self.capacity = capacity
        self.tokens = capacity
        self.refill_rate = refill_rate
        self.burst = burst
        self.last_refill = time.time()

    def allow(self) -> bool:
        now = time.time()
        self.tokens = min(self.capacity + self.burst, self.tokens + (now - self.last_refill) * self.refill_rate)
        self.last_refill = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False

class CircuitBreaker:
    def __init__(self, failure_threshold: int = 5, recovery_timeout: float = 30.0):
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self.failures = 0
        self.last_failure = 0.0
        self.state = "closed"
        self.half_open_successes = 0

    def allow(self) -> bool:
        now = time.time()
        if self.state == "open":
            if now - self.last_failure > self.recovery_timeout:
                self.state = "half-open"
                self.half_open_successes = 0
                return True
            return False
        return True

    def record_success(self):
        if self.state == "half-open":
            self.half_open_successes += 1
            if self.half_open_successes >= 2:
                self.failures = 0
                self.state = "closed"
        else:
            self.failures = 0
            self.state = "closed"

    def record_failure(self):
        self.failures += 1
        self.last_failure = time.time()
        if self.failures >= self.failure_threshold:
            self.state = "open"

def validate_ohlc(df: pd.DataFrame) -> bool:
    """Enhanced OHLC and volume sanity checks for v214."""
    if df.empty or not all(col in df.columns for col in ["open", "high", "low", "close", "volume"]):
        return False
    if (df["high"] < df["low"]).any() or (df["high"] < df[["open", "close"]].max(axis=1)).any() or (df["low"] > df[["open", "close"]].min(axis=1)).any():
        return False
    if (df[["open", "high", "low", "close", "volume"]] <= 0).any().any():
        return False
    if (df["close"].pct_change().abs() > 0.5).any():
        return False
    if ((df["high"] - df["low"]) / df["close"] > 0.5).any():
        return False
    if (df["volume"].pct_change().abs() > 10).any():
        return False
    if (df["close"].pct_change().abs() > 0.3).sum() > 5:
        return False
    if (df["volume"] > df["volume"].quantile(0.99) * 4).any():
        return False
    if (df["close"].diff().abs() < 1e-8).sum() > len(df) * 0.25:
        return False
    if df["close"].pct_change().var() < 1e-8:
        return False
    if ((df["high"] - df["low"]) / df["close"] > 0.25).sum() > 6:
        return False
    # Additional v214 checks: tighter price continuity, volume entropy, and extreme spike count
    if (df["close"].diff().abs() / df["close"].shift(1) > 0.30).sum() > 3:
        return False
    vol_entropy = -((df["volume"] / df["volume"].sum()).replace(0, np.nan) * np.log((df["volume"] / df["volume"].sum()).replace(0, np.nan))).sum()
    if vol_entropy < 2.3 and len(df) > 50:
        return False
    if (df["volume"] > df["volume"].quantile(0.995) * 5).sum() > 2:
        return False
    return True

def sanitize_input(text: str, max_len: int = 10000) -> str:
    """Basic input sanitization."""
    if not isinstance(text, str):
        return ""
    text = text[:max_len]
    text = re.sub(r'[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', text)
    return text

def redact_secrets(text: str) -> str:
    patterns = [
        r'(sk-[a-zA-Z0-9_-]{20,})',
        r'(xai-[a-zA-Z0-9_-]{20,})',
        r'(grok[_-]?5[_-]?key|xai[_-]?grok[_-]?5)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(claude[_-]?5[_-]?key|claude[_-]?opus[_-]?5)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(sui[_-]?l2[_-]?key|aptos[_-]?l2)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(eigenlayer[_-]?avs[_-]?operator|restaking[_-]?avs[_-]?key)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(jito[_-]?tips[_-]?key|solana[_-]?mev[_-]?bundle)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(celestia[_-]?modular[_-]?key|dymension[_-]?rollapp)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(grok[_-]?imagine[_-]?key|xai[_-]?imagine)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(modular[_-]?da[_-]?key|celestia[_-]?blob)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(berachain[_-]?proof[_-]?key|monad[_-]?parallel)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(movement[_-]?m2[_-]?key|aptos[_-]?move)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(0x[a-fA-F0-9]{64})',
        r'(seed[_-]?phrase|mnemonic)[=:]\s*["\']?([a-zA-Z ]{20,})',
        r'(private[_-]?key)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(ledger[_-]?seed|trezor[_-]?mnemonic)[=:]\s*["\']?([a-zA-Z ]{20,})',
        r'(solana[_-]?keypair|phantom[_-]?key)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(binance[_-]?api[_-]?key|okx[_-]?secret)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(metamask[_-]?seed|hardware[_-]?wallet)[=:]\s*["\']?([a-zA-Z ]{20,})',
        r'(openai[_-]?key|anthropic[_-]?key|gemini[_-]?key)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(l3[_-]?sequencer|op[_-]?stack[_-]?key)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(avax[_-]?subnet|polygon[_-]?cdk)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(coinbase[_-]?api|kraken[_-]?key|bybit[_-]?secret)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(wallet[_-]?connect|rainbow[_-]?key)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(hyperliquid[_-]?api|dydx[_-]?key|hyperliquid[_-]?secret)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(starknet[_-]?key|zksync[_-]?secret)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(base[_-]?l2[_-]?key|scroll[_-]?zk|linea[_-]?l2)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(agent[_-]?harness[_-]?key|ai[_-]?agent[_-]?secret)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(jito[_-]?mev[_-]?key|solana[_-]?bundle[_-]?key)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(eigenlayer[_-]?restaking|avs[_-]?operator[_-]?key)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(celestia[_-]?blobspace|modular[_-]?data[_-]?availability)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(initia[_-]?l1[_-]?key|modular[_-]?chain)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(fuel[_-]?l2[_-]?key|scroll[_-]?zk)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(rwa[_-]?token[_-]?key|real[_-]?world[_-]?asset)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(ai[_-]?agent[_-]?wallet|autonomous[_-]?trader[_-]?key)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(modular[_-]?l2[_-]?key|celestia[_-]?da[_-]?operator)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(berachain[_-]?pol[_-]?key|monad[_-]?evm)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(sui[_-]?move[_-]?key|sui[_-]?object)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(movement[_-]?labs[_-]?key|aptos[_-]?m2)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(pendle[_-]?key|yield[_-]?trading[_-]?secret)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(ethena[_-]?usde[_-]?key|synthetic[_-]?dollar)[=:]\s*["\']?([a-zA-Z0-9_-]{16,})',
        r'(blast[_-]?l2[_-]?key|mode[_-]?network)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(ai[_-]?trader[_-]?agent|modular[_-]?ai[_-]?key)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(hyperliquid[_-]?perp|hl[_-]?api[_-]?key)[=:]\s*["\']?([a-zA-Z0-9]{32,})',
        r'(grok[_-]?4[_-]?key|xai[_-]?grok)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
        r'(claude[_-]?4[_-]?key|anthropic[_-]?opus)[=:]\s*["\']?([a-zA-Z0-9_-]{20,})',
    ]
    result = text
    for pat in patterns:
        result = re.sub(pat, r'\1***REDACTED***', result, flags=re.IGNORECASE)
    return result

def encrypt_stub(data: str, key: bytes = b"v214-demo-key") -> str:
    """Simple encryption stub for sensitive logs (educational)."""
    if not data:
        return ""
    padded = data.encode() + b"\0" * (16 - len(data.encode()) % 16)
    return base64.b64encode(padded).decode()

class AuditLog:
    def __init__(self, hmac_key: Optional[bytes] = None):
        self.entries: List[Dict[str, Any]] = []
        self.hmac_key = hmac_key or b"demo-research-key-v214-enhanced"
        self.sequence = 0
        self.rotation_counter = 0

    def log(self, event: Dict[str, Any]) -> str:
        self.sequence += 1
        entry = {
            "seq": self.sequence,
            "ts": datetime.utcnow().isoformat() + "Z",
            "event": event,
            "prev_hash": self._last_hash() or "genesis",
            "key_version": self.rotation_counter
        }
        payload = json.dumps(entry, sort_keys=True, default=str).encode()
        entry["hash"] = hashlib.sha256(payload).hexdigest()
        entry["hmac"] = hmac.new(self.hmac_key, payload, hashlib.sha256).hexdigest()
        if "sensitive" in str(event).lower() or "validation" in str(event).lower():
            entry["encrypted_event"] = encrypt_stub(str(event))
        self.entries.append(entry)
        self.rotation_counter += 1
        self.hmac_key = hashlib.sha256(self.hmac_key + str(self.rotation_counter).encode()).digest()
        return entry["hash"]

    def _last_hash(self) -> Optional[str]:
        return self.entries[-1]["hash"] if self.entries else None

    def merkle_root(self) -> str:
        if not self.entries:
            return "empty"
        hashes = [e["hash"] for e in self.entries]
        while len(hashes) > 1:
            if len(hashes) % 2 == 1:
                hashes.append(hashes[-1])
            hashes = [hashlib.sha256((hashes[i] + hashes[i+1]).encode()).hexdigest()
                      for i in range(0, len(hashes), 2)]
        return hashes[0]

    def verify_integrity(self) -> bool:
        if not self.entries:
            return True
        for i, e in enumerate(self.entries):
            payload = json.dumps({k: e[k] for k in e if k not in ("hash", "hmac", "encrypted_event")}, sort_keys=True, default=str).encode()
            expected_hash = hashlib.sha256(payload).hexdigest()
            if e.get("hash") != expected_hash:
                return False
            if i > 0 and e.get("prev_hash") != self.entries[i-1]["hash"]:
                return False
            if e.get("seq") != i + 1:
                return False
        return True

    def export(self) -> str:
        return json.dumps([{"seq": e["seq"], "ts": e["ts"], "hash": e["hash"]} for e in self.entries], indent=2)
