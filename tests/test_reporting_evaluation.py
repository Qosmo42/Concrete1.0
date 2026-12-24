from io import BytesIO

from pypdf import PdfReader

from market_pulse.charts import sentiment_figure, topic_figure
from market_pulse.demo import demo_result
from market_pulse.evaluation import metrics, read_reference
import pytest
from market_pulse.report import generate_pdf, rtl, register_fonts, wrap


def test_evaluation_abstention_and_f1():
    result = metrics({"a": "positive", "b": "negative", "c": "neutral", "d": "negative"},
                     {"a": "positive", "b": "neutral", "c": "ambiguous"})
    assert result["accuracy"] == 0.25
    assert result["coverage"] == 0.5
    assert result["per_class"]["positive"]["f1"] == 1.0
    assert result["per_class"]["negative"]["f1"] == 0.0
    assert result["confusion_matrix"]["negative"]["missing"] == 1


def test_evaluate_custom_reference_without_replacing_demo(tmp_path):
    reference = tmp_path / "labels.csv"
    reference.write_text("comment,sentiment\nتعليق,neutral\n", encoding="utf-8")
    assert read_reference(reference)[0]["sentiment"] == "neutral"
    reference.write_text("comment,sentiment\nتعليق,bad\n", encoding="utf-8")
    with pytest.raises(ValueError):
        read_reference(reference)


def test_pdf_embedded_font_and_evidence():
    result = demo_result()
    payload = generate_pdf(result)
    assert payload.startswith(b"%PDF")
    pdf = PdfReader(BytesIO(payload))
    assert len(pdf.pages) >= 2
    text = "".join(page.extract_text() for page in pdf.pages)
    assert "MARKET PULSE" in text
    assert "C0041" in text
    fonts = pdf.pages[0]["/Resources"]["/Font"]
    assert any("/FontFile2" in ref.get_object().get("/FontDescriptor", {})
               for ref in fonts.values())
    register_fonts()
    assert rtl("نبض السوق") != "نبض السوق"
    assert len(wrap("تعليق طويل " * 50, 11, 120)) > 1


def test_charts_are_derived_from_actual_stats():
    result = demo_result()
    assert list(sentiment_figure(result).data[0].values) == [40, 30, 30, 0]
    topics = [stat for stat in result.topics if stat.kind == "need"]
    assert list(topic_figure(topics).data[0].x) == [stat.count for stat in reversed(topics[:8])]


def test_requested_size_aliases_have_unique_evidence_counts():
    result = demo_result()
    result.classifications[40].requested_items = ["مقاسات أكبر"]
    result.classifications[43].requested_items = ["مقاس كبير", "مقاسات كبيرة"]
    detail = next(stat for stat in result.request_details if stat.label == "مقاسات كبيرة")
    assert detail.count == 8
    assert "C0041" in detail.evidence_ids and "C0044" in detail.evidence_ids


def test_benchmark_grounding_audit_rejects_invented_ids():
    from market_pulse.benchmark import check_grounding
    record = {
        "classifications": [{"id": "C0001", "sentiment": "neutral", "topics": ["need_colors"]}],
        "review": {}, "suspended": {},
        "recommendations": [{"topic_id": "need_colors", "evidence_ids": ["C0001"],
                             "verified_count": 1}],
    }
    assert check_grounding(record)
    record["recommendations"][0]["evidence_ids"].append("C9999")
    assert not check_grounding(record)
