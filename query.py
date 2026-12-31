"""Compatibility wrapper; prefer python -m udmsr."""

from udmsr.cli import main

if __name__ == "__main__":
    raise SystemExit(main())
