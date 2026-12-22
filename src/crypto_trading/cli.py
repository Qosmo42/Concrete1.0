"""CLI for demo runs (v214)."""
import argparse
from .data import generate_synthetic_data
from .strategies import generate_signals
from .security import AuditLog, redact_secrets, CircuitBreaker, validate_ohlc, sanitize_input

def main():
    parser = argparse.ArgumentParser(description="AIxTech Crypto Trading Info System v214")
    parser.add_argument("command", choices=["demo"])
    parser.add_argument("--asset-class", default="major")
    args = parser.parse_args()
    audit = AuditLog()
    cb = CircuitBreaker()
    asset_class = sanitize_input(args.asset_class)
    if args.command == "demo":
        if not cb.allow():
            print("Circuit breaker open - skipping")
            return
        df = generate_synthetic_data(asset_class=asset_class)
        if not validate_ohlc(df):
            print("OHLC validation failed - skipping")
            audit.log({"action": "validation_fail", "asset_class": asset_class, "version": "214-enhanced"})
            return
        signals = generate_signals(df, asset_class)
        print(f"Generated {len(signals)} signals for {asset_class}")
        if signals:
            print(redact_secrets(str(signals[-1])))
        audit.log({"action": "demo_run", "asset_class": asset_class, "signals": len(signals), "version": "214-enhanced"})
        print(f"Audit Merkle root: {audit.merkle_root()}")
        print(f"Integrity verified: {audit.verify_integrity()}")
        print(f"Audit export stub available (length: {len(audit.export())})")

if __name__ == "__main__":
    main()
