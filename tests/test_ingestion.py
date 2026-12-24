from io import BytesIO

import pytest
from openpyxl import Workbook

from market_pulse.demo import DATA_DIR, demo_result, labeled_examples
from market_pulse.ingestion import InputError, MASK, excel_table, prepare, preferred_column


def workbook(rows):
    buffer = BytesIO()
    book = Workbook()
    for row in rows:
        book.active.append(row)
    book.save(buffer)
    return buffer.getvalue()


def test_excel_select_input_and_formula_filter():
    frame = excel_table(workbook([["customer", "التعليق"], ["name", "الخدمة ممتازة"],
                                  ["name", "=1+1"], ["name", 42]]), "data.xlsx")
    assert preferred_column(frame.columns) == 1
    comments, stats = prepare(frame["التعليق"])
    assert [row.text for row in comments] == ["الخدمة ممتازة"]
    assert stats.invalid + stats.empty == 2


@pytest.mark.parametrize("filename, content", [
    ("file.xls", b"old"), ("file.xlsx", b"bad"), ("file.xlsx", b""),
])
def test_invalid_upload(filename, content):
    with pytest.raises(InputError):
        excel_table(content, filename)


def test_empty_workbook():
    with pytest.raises(InputError):
        excel_table(workbook([["comment"]]), "empty.xlsx")


def test_clean_anonymize_dedupe_stable_ids():
    comments, stats = prepare([
        None, "   ", 123, "ممتاز   جداً!", "ممتاز جدا", "التوصيل بطيء، 0591234567",
        "البضاعة منيحة، user@example.com", "اسمي سامر، الخدمة رائعة", "x" * 1001,
    ])
    assert [row.id for row in comments] == ["C0004", "C0006", "C0007", "C0008"]
    assert stats.received == 9 and stats.retained == 4
    assert stats.duplicates == 1 and stats.empty == 2 and stats.invalid == 2
    assert stats.redacted == 3
    for row in comments[1:]:
        assert MASK in row.text
        assert "0591234567" not in row.text
        assert "user@example.com" not in row.text
        assert "سامر" not in row.text


def test_empty_input_and_row_limit():
    with pytest.raises(InputError):
        prepare(["", None, 42])
    with pytest.raises(InputError):
        prepare(["تعليق"] * 2001)


def test_emojis_preserved_as_distinct_customer_feedback():
    comments, stats = prepare(["😍", "😡", "😍", "ممتاز 😍", "ممتاز 😡"])
    assert len(comments) == 4
    assert stats.duplicates == 1


def test_contextual_person_name_masked_without_altering_the_reference_dataset():
    from market_pulse.demo import labeled_examples
    comments, stats = prepare(["سامر بسأل إذا في مقاس أكبر؟", "عندكم منتج نور؟"])
    assert comments[0].text == "[محجوب] بسأل إذا في مقاس أكبر؟"
    assert comments[1].text == "عندكم منتج نور؟"
    assert stats.redacted == 1
    examples = labeled_examples()
    reference, stats = prepare(row["comment"] for row in examples)
    assert len(reference) == 100 and stats.redacted == 0


def test_reference_dataset_and_excel_match():
    result = demo_result()
    examples = labeled_examples()
    frame = excel_table((DATA_DIR / "sample_comments.xlsx").read_bytes(), "sample.xlsx")
    assert list(frame.columns) == ["التعليق"]
    assert frame["التعليق"].tolist() == [row["comment"] for row in examples]
    assert result.source == "demo"
    assert len(result.comments) == 100
    assert result.sentiment_counts == {"positive": 40, "neutral": 30, "negative": 30, "ambiguous": 0}
    for recommendation in result.recommendations:
        stat = next(stat for stat in result.topics if stat.topic_id == recommendation.topic_id)
        assert stat.count == len(set(stat.evidence_ids))
