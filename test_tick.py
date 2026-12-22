#!/usr/bin/env python3
"""Quick test — runs a dry run tick and prints the result."""
import sys
sys.path.insert(0, "/home/ubuntu/forex-paper-trading")
from main import load_config, run_tick

config = load_config("/home/ubuntu/forex-paper-trading/config.yaml")
result = run_tick(config, dry_run=True)
print(result)
