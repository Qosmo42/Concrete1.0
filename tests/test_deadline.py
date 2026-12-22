import datetime as dt
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "src"))
from deadline import deadline_from_dates


def test_on_or_before():
    t = "Comments and other information, including requests for a hearing, must be received on or before September 2, 2025."
    assert deadline_from_dates(t) == dt.date(2025, 9, 2)


def test_by_date():
    t = "Submit comments to this proposed rule, hearing requests, and other information by July 2, 2018. All submissions must bear a postmark."
    assert deadline_from_dates(t) == dt.date(2018, 7, 2)


def test_withdrawal_is_none():
    assert deadline_from_dates("As of March 17, 2021, the proposed rule published January 11, 2021 (86 FR 1834), is withdrawn.") is None


def test_hearing_only_is_none():
    assert deadline_from_dates("Hearing date: The virtual public hearing will be held on January 11, 2022.") is None


def test_bare_date_is_none():
    assert deadline_from_dates("August 22, 2019.") is None


def test_empty():
    assert deadline_from_dates("") is None and deadline_from_dates(None) is None
