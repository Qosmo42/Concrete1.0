"""
hermes_cron.py — Entry point for Hermes Agent cron jobs.

Hermes cron calls this script on the configured schedule.
It runs a single tick and outputs a summary that Hermes can
forward to the configured channel (e.g. Telegram).

Usage (standalone, same as main.py):
    python hermes_cron.py [--config path.yaml] [--dry-run]

Designed to be registered in Hermes cron as:
    - name: forex-paper-trading
      schedule: "*/5 8-16 * * 1-5"
      command: python3 /path/to/hermes_cron.py
      channel: telegram:Home
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

# Ensure the project root is on sys.path so imports work
_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

# Reuse the core logic from main.py
from main import _setup_logging, load_config, run_tick


def hermes_cron():
    """
    Wrapper for Hermes cron execution.

    Same logic as main.py but:
        - Returns a string summary that Hermes can relay
        - Defaults log level to WARNING to reduce noise in cron output
        - Exits cleanly with a printed summary (captured by Hermes)
    """
    parser = argparse.ArgumentParser(
        description="Hermes cron entry: forex paper-trading tick"
    )
    parser.add_argument(
        "--config",
        default=str(_HERE / "config.yaml"),
        help="Path to config YAML",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Dry-run mode (no trades)",
    )
    parser.add_argument(
        "--log-level",
        default="WARNING",
        choices=["DEBUG", "INFO", "WARNING", "ERROR"],
        help="Log level (default: WARNING for cron)",
    )
    args = parser.parse_args()

    _setup_logging(args.log_level)
    config = load_config(args.config)
    result = run_tick(config, dry_run=args.dry_run)
    
    # Only deliver to the user when a trade actually opened or closed,
    # or if there's an error worth reporting.
    if "Opened" in result or "Closed" in result or "Error" in result:
        print(result)


if __name__ == "__main__":
    hermes_cron()
