"""Recover a comment deadline from the Federal Register free-text DATES field."""
import datetime as dt
import re

MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
DATE = rf"((?:{MONTHS})\.? \d{{1,2}}, \d{{4}})"
CUE = re.compile(
    rf"(?:on or before|no later than|not later than|\bby|received (?:by \w+ )?on or before|until)\s+(?:\w+, )?{DATE}",
    re.I,
)
COMMENTY = re.compile(r"comment|respons|submi|received|information", re.I)
SKIP = re.compile(r"withdrawn|withdrawal|this correction", re.I)


def deadline_from_dates(text):
    """Return the latest comment deadline named in a DATES paragraph, or None.

    Only sentences about comments or submissions count. Withdrawal notices
    and hearing-only text return None.
    """
    if not text or SKIP.search(text):
        return None
    found = []
    for sentence in re.split(r"(?<=\.)\s+(?=[A-Z])", text):
        if not COMMENTY.search(sentence) or "hearing will" in sentence.lower():
            continue
        for m in CUE.finditer(sentence):
            found.append(dt.datetime.strptime(m.group(1).replace(".", ""), "%B %d, %Y").date())
    return max(found) if found else None
