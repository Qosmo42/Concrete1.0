"""Stress-window definitions and extraction. Only dates present in the data are returned."""
from __future__ import annotations

from dataclasses import dataclass

import pandas as pd


@dataclass(frozen=True)
class StressWindow:
    key: str
    name: str
    start: str
    end: str
    description: str


STRESS_WINDOWS = (
    StressWindow("covid19", "COVID-19 market crash", "2020-02-17", "2020-06-30",
                 "NIFTY 50 fell about 38% from its January 2020 high to its 23 March 2020 low; "
                 "the window covers the sell-off and the initial recovery."),
    StressWindow("adani_hindenburg", "Adani / Hindenburg episode", "2023-01-16", "2023-02-28",
                 "Hindenburg Research published its report on the Adani Group on 24 January 2023; "
                 "Adani group stocks fell sharply over the following weeks."),
)


def extract(frame: pd.DataFrame | pd.Series, window: StressWindow):
    """Rows of ``frame`` inside the window (inclusive). May be empty: nothing is filled in."""
    return frame.loc[pd.Timestamp(window.start):pd.Timestamp(window.end)]


def coverage(index: pd.DatetimeIndex, window: StressWindow) -> dict:
    inside = index[(index >= pd.Timestamp(window.start)) & (index <= pd.Timestamp(window.end))]
    return {"observations": int(len(inside)),
            "first": inside[0].strftime("%Y-%m-%d") if len(inside) else None,
            "last": inside[-1].strftime("%Y-%m-%d") if len(inside) else None}
