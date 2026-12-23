"""Python reference implementation of the MapForce mapping.

Each function below matches one user-defined function (UDF) in
Mapping/Mapping.mfd. The script reads the input file, applies the
transformations, writes the result and compares it with the expected output.

Run from the repository root:

    python python_reference/transform.py

Exit code 0 means the output matches OutputFile/Expected_Output_Entries.xml.
"""

from __future__ import annotations

import re
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parent.parent
INPUT_FILE = ROOT / "InputFile" / "Input_Entries.xml"
EXPECTED_FILE = ROOT / "OutputFile" / "Expected_Output_Entries.xml"
OUTPUT_FILE = ROOT / "OutputFile" / "Python_Output_Entries.xml"


@dataclass
class Entry:
    """One <Entry> element: a key and its values (comments are not mapped)."""

    key: str
    values: list[str] = field(default_factory=list)


# --------------------------------------------------------------------------
# Transformations: one function per MapForce UDF.
# Each takes the matching input entries and returns the output entries.
# --------------------------------------------------------------------------

def sub_string(entries: list[Entry]) -> list[Entry]:
    """Characters 2 to 7, like substring(Value, 2, 6) in MapForce."""
    return [Entry(e.key, [v[1:7] for v in e.values]) for e in entries]


def count_values(entries: list[Entry]) -> list[Entry]:
    """Number of values in the entry."""
    return [Entry(e.key, [str(len(e.values))]) for e in entries]


def splitting(entries: list[Entry]) -> list[Entry]:
    """One output value per word."""
    return [Entry(e.key, [w for v in e.values for w in v.split()]) for e in entries]


def count_uppercase(entries: list[Entry]) -> list[Entry]:
    """Count only the letters A to Z (digits and special characters excluded)."""
    return [Entry(e.key, [str(sum(len(re.findall(r"[A-Z]", v)) for v in e.values))])
            for e in entries]


def duplicate_entry(entries: list[Entry]) -> list[Entry]:
    """Two identical copies of each entry, like replicate-item(Entry, 2)."""
    return [Entry(e.key, list(e.values)) for e in entries for _ in range(2)]


def format_date(entries: list[Entry]) -> list[Entry]:
    """DD.MM.YYYY to MM/DD/YYYY. Parsing the date also rejects invalid input."""
    return [Entry(e.key, [datetime.strptime(v, "%d.%m.%Y").strftime("%m/%d/%Y")
                          for v in e.values])
            for e in entries]


def sum_values(entries: list[Entry]) -> list[Entry]:
    """All Sum entries collapse into one entry holding the total."""
    total = sum(float(v) for e in entries for v in e.values)
    text = str(int(total)) if total.is_integer() else str(total)
    return [Entry("Sum", [text])]


def remove_leading_zeros(entries: list[Entry]) -> list[Entry]:
    """'0000.010' to '0.010' and '00042' to '42'. Decimals stay text, so trailing zeros survive."""
    def clean(value: str) -> str:
        integer_part, dot, decimals = value.partition(".")
        return (integer_part.lstrip("0") or "0") + dot + decimals

    return [Entry(e.key, [clean(v) for v in e.values]) for e in entries]


def pattern_filter(entries: list[Entry]) -> list[Entry]:
    """Keep only values with at least 4 consecutive digits."""
    return [Entry(e.key, [v for v in e.values if re.search(r"\d{4,}", v)]) for e in entries]


def sort_numeric(entries: list[Entry]) -> list[Entry]:
    """Ascending numeric order. Duplicates are kept."""
    return [Entry(e.key, sorted(e.values, key=float)) for e in entries]


def expand(n: int) -> str:
    """Recursive rule: expand(1) = '1', expand(n) = '(' + expand(n-1) + ')(' + expand(n-1) + ')'."""
    if n <= 1:
        return "1"
    inner = expand(n - 1)
    return f"({inner})({inner})"


def endboss(entries: list[Entry]) -> list[Entry]:
    """Replace every number, of any length, by its expansion. Brackets stay as they are."""
    return [Entry(e.key, [re.sub(r"\d+", lambda m: expand(int(m.group())), v)
                          for v in e.values])
            for e in entries]


# --------------------------------------------------------------------------
# Routing: which key goes to which transformation.
# Like the key filter (gate) at the start of each MapForce UDF.
# --------------------------------------------------------------------------

Transformation = Callable[[list[Entry]], list[Entry]]

RULES: list[tuple[Callable[[str], bool], Transformation]] = [
    (lambda k: k == "SubString", sub_string),
    (lambda k: k == "CountValues", count_values),
    (lambda k: k == "Splitting", splitting),
    (lambda k: k == "CountAllUppercaseCharacters", count_uppercase),
    (lambda k: k == "DuplicateEntry", duplicate_entry),
    (lambda k: k == "FormatDate_Level_3", format_date),
    (lambda k: k == "Sum", sum_values),
    (lambda k: k.startswith("RemoveLeadingZeros"), remove_leading_zeros),
    (lambda k: k == "Pattern_Level_3", pattern_filter),
    (lambda k: k == "SortNumericValues", sort_numeric),
    (lambda k: k.startswith("Endboss_Test"), endboss),
]


def find_rule(key: str) -> Transformation | None:
    for matches, transformation in RULES:
        if matches(key):
            return transformation
    return None


def transform(entries: list[Entry]) -> list[Entry]:
    """Apply the matching transformation to each group of entries.

    Entries with the same key are grouped, so aggregations such as Sum see all
    their entries at once. Output order follows the first appearance of each key.
    Keys without a rule are left out, as in the MapForce mapping.
    """
    groups: dict[str, list[Entry]] = {}
    for entry in entries:
        groups.setdefault(entry.key, []).append(entry)

    result: list[Entry] = []
    for key, group in groups.items():
        rule = find_rule(key)
        if rule:
            result.extend(rule(group))
    return result


# --------------------------------------------------------------------------
# XML input and output
# --------------------------------------------------------------------------

def read_entries(path: Path) -> list[Entry]:
    root = ET.parse(path).getroot()
    return [Entry(e.findtext("Key", ""), [v.text or "" for v in e.findall("Value")])
            for e in root.findall("Entry")]


def write_entries(entries: list[Entry], path: Path) -> None:
    root = ET.Element("Entries")
    for entry in entries:
        element = ET.SubElement(root, "Entry")
        ET.SubElement(element, "Key").text = entry.key
        for value in entry.values:
            ET.SubElement(element, "Value").text = value
    ET.indent(root, space="\t")
    ET.ElementTree(root).write(path, encoding="utf-8", xml_declaration=True)


# --------------------------------------------------------------------------
# Compare with the expected output and print a report
# --------------------------------------------------------------------------

def compare(actual: list[Entry], expected: list[Entry]) -> bool:
    print(f"{'':6}{'Key':30}Result")
    passed = 0
    for i in range(max(len(actual), len(expected))):
        got = actual[i] if i < len(actual) else None
        want = expected[i] if i < len(expected) else None
        ok = got == want
        passed += ok
        shown = got or want
        print(f"{'OK' if ok else 'FAIL':6}{shown.key:30}{', '.join(shown.values)}")
        if not ok:
            print(f"{'':6}{'expected:':30}{want.values if want else 'no entry'}")
    total = max(len(actual), len(expected))
    print(f"\n{passed}/{total} entries match the expected output.")
    return passed == total


def main() -> int:
    result = transform(read_entries(INPUT_FILE))
    write_entries(result, OUTPUT_FILE)
    return 0 if compare(result, read_entries(EXPECTED_FILE)) else 1


if __name__ == "__main__":
    sys.exit(main())
