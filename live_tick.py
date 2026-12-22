#!/usr/bin/env python3
"""Run one live (non-dry-run) tick so Mickey can see the bot in action."""
import sys
sys.path.insert(0, "/home/ubuntu/forex-paper-trading")
from main import load_config, _setup_logging, run_tick

_setup_logging("INFO")
config = load_config("/home/ubuntu/forex-paper-trading/config.yaml")
result = run_tick(config, dry_run=False)
print("=" * 60)
print(result)
print("=" * 60)
