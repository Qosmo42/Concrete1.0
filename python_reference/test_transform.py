"""Unit tests for the transformations, including edge cases beyond the input file.

Run from the repository root:

    python -m pytest python_reference
"""

import pytest

from transform import (
    EXPECTED_FILE, INPUT_FILE, Entry, count_uppercase, count_values, duplicate_entry,
    endboss, expand, format_date, pattern_filter, read_entries, remove_leading_zeros,
    sort_numeric, splitting, sub_string, sum_values, transform,
)


def values(result):
    """Values of the first output entry."""
    return result[0].values


def test_full_file_matches_expected_output():
    assert transform(read_entries(INPUT_FILE)) == read_entries(EXPECTED_FILE)


def test_sub_string():
    assert values(sub_string([Entry("SubString", ["ABCDEFGHIJKLM"])])) == ["BCDEFG"]


def test_count_values():
    assert values(count_values([Entry("CountValues", ["a", "b", "c"])])) == ["3"]


def test_splitting():
    assert values(splitting([Entry("Splitting", ["Only one word"])])) == ["Only", "one", "word"]


@pytest.mark.parametrize("text, expected", [
    ("5 Sheep are more than 4 sheep.", "1"),
    ("A Big CAT", "5"),          # several uppercase chunks
    ("no capitals 123 !?", "0"),
    ("ÄÖÜ ABC", "3"),            # only A to Z count
])
def test_count_uppercase(text, expected):
    assert values(count_uppercase([Entry("CountAllUppercaseCharacters", [text])])) == [expected]


def test_duplicate_entry():
    result = duplicate_entry([Entry("DuplicateEntry", ["Ha"])])
    assert result == [Entry("DuplicateEntry", ["Ha"]), Entry("DuplicateEntry", ["Ha"])]


def test_format_date():
    assert values(format_date([Entry("FormatDate_Level_3", ["20.07.2023"])])) == ["07/20/2023"]


def test_format_date_rejects_invalid_date():
    with pytest.raises(ValueError):
        format_date([Entry("FormatDate_Level_3", ["31.02.2023"])])


def test_sum_collapses_entries():
    entries = [Entry("Sum", ["3"]), Entry("Sum", ["6"]), Entry("Sum", ["2"]), Entry("Sum", ["9"])]
    assert sum_values(entries) == [Entry("Sum", ["20"])]


def test_sum_with_decimals():
    assert values(sum_values([Entry("Sum", ["1.5"]), Entry("Sum", ["1"])])) == ["2.5"]


@pytest.mark.parametrize("text, expected", [
    ("0000.010", "0.010"),       # trailing zero kept
    ("00042", "42"),             # no decimal point
    ("0000", "0"),
    ("12.50", "12.50"),
])
def test_remove_leading_zeros(text, expected):
    assert values(remove_leading_zeros([Entry("RemoveLeadingZeros_Level_3", [text])])) == [expected]


def test_remove_leading_zeros_matches_any_level():
    result = transform([Entry("RemoveLeadingZeros_Level_1", ["007"])])
    assert result == [Entry("RemoveLeadingZeros_Level_1", ["7"])]


def test_pattern_filter():
    codes = ["A123", "B43252", "AA21DS12F", "C1244", "A41FF3"]
    assert values(pattern_filter([Entry("Pattern_Level_3", codes)])) == ["B43252", "C1244"]


def test_sort_keeps_duplicates_and_sorts_numerically():
    numbers = ["14", "6", "3", "532", "99", "4", "6"]
    assert values(sort_numeric([Entry("SortNumericValues", numbers)])) == \
        ["3", "4", "6", "6", "14", "99", "532"]


@pytest.mark.parametrize("n, expected", [
    (1, "1"),
    (2, "(1)(1)"),
    (3, "((1)(1))((1)(1))"),
])
def test_expand(n, expected):
    assert expand(n) == expected


@pytest.mark.parametrize("text, expected", [
    ("(3)", "(((1)(1))((1)(1)))"),
    ("((4)(2))", "(((((1)(1))((1)(1)))(((1)(1))((1)(1))))((1)(1)))"),
    ("(1)", "(1)"),
])
def test_endboss(text, expected):
    assert values(endboss([Entry("Endboss_Test_1", [text])])) == [expected]


def test_endboss_multi_digit_number():
    # "12" is read as one number, not as 1 and 2
    result = values(endboss([Entry("Endboss_Test_1", ["(12)"])]))[0]
    assert result == "(" + expand(12) + ")"


def test_unknown_key_is_ignored():
    assert transform([Entry("Unknown", ["x"])]) == []
