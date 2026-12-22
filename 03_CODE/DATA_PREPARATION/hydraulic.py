#!/usr/bin/env python3
"""
hydraulic.py - V5.0 Hydraulic Rig dataset preparation interface.
Produces both V4-compatible rig.csv (144 joint groups) and V5 rig_v5.csv
(144 joint groups + 48 non-target operating-condition groups + stability flag).
"""
from __future__ import annotations

from prepare import HYD_COLS, HYD_UNITS, prepare_hydraulic

__all__ = ["HYD_COLS", "HYD_UNITS", "prepare_hydraulic"]

if __name__ == "__main__":
    prepare_hydraulic()
