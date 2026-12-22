from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from agent import tools

def _query_rows(db, table, where=None):
    if table=="case_scopes": return [{"case_id":"synthetic","scope_id":"s","eligible":1,"region":"North"}]
    if table=="delivery_report": return [
        {"delivery_id":"d1","ad_id":"a","scope_id":"s","delivery_date":"2026-01-02","impressions":100,"clicks":5,"spend_usd":10},
        {"delivery_id":"d2","ad_id":"a","scope_id":"s","delivery_date":"2026-01-09","impressions":200,"clicks":20,"spend_usd":20},
    ]
    if table=="ads": return [{"ad_id":"a","ad_source":"campaign"}]
    if table in {"outcome_reports","secondary_reports"}: return []
    if table=="video_segment_metrics": return []
    return []

def test_date_range_filters_are_reported_with_reasons(monkeypatch):
    monkeypatch.setattr(tools.data,"rows",_query_rows)
    result=tools.query_performance("synthetic","2026-01-10",date_range={"start":"2026-01-01","end":"2026-01-05"})
    assert result["groups"][0]["spend_usd"]==10
    assert result["excluded_by_filters"]=={"date_range":1}
    assert "date_range" in result["warnings"][0]

def test_delivery_id_filter_limits_rows_and_reports_exclusions(monkeypatch):
    monkeypatch.setattr(tools.data,"rows",_query_rows)
    result=tools.query_performance("synthetic","2026-01-10",filters={"delivery_ids":["d2"]})
    assert result["groups"][0]["delivery_ids"]==["d2"]
    assert result["groups"][0]["spend_usd"]==20
    assert result["excluded_by_filters"]=={"delivery_id_filter":1}

def test_empty_creative_media_path_is_not_resolved_as_dataset_root(monkeypatch):
    def rows(db,table,where=None):
        if table=="ads": return [{"ad_id":"a","media_path":"","ad_copy":"Copy","cta":"Apply"}]
        if table in {"delivery_report","video_segment_metrics"}: return []
        return []
    monkeypatch.setattr(tools.data,"rows",rows)
    result=tools.inspect_creative("a","review the creative","synthetic","2026-01-10")
    assert "error" not in result
    assert result["media_path"] is None

def test_compare_uses_each_completed_arm_delivery_as_its_denominator(monkeypatch):
    def rows(db,table,where=None):
        if table=="case_scopes": return [{"case_id":"synthetic","scope_id":"s","eligible":1,"region":"North"}]
        if table=="delivery_report": return [
            {"delivery_id":"d1","ad_id":"a","scope_id":"s","delivery_date":"2026-01-02","impressions":100,"clicks":10,"spend_usd":10},
            {"delivery_id":"d2","ad_id":"b","scope_id":"s","delivery_date":"2026-01-02","impressions":100,"clicks":20,"spend_usd":10},
        ]
        if table=="ads": return [{"ad_id":"a","ad_source":"campaign"},{"ad_id":"b","ad_source":"campaign"}]
        if table=="outcome_reports": return [
            {"delivery_id":"d1","event":"purchase","count":10,"reported_on":"2026-01-03","settles_on":"2026-01-03","report_id":"o1"},
            {"delivery_id":"d2","event":"purchase","count":20,"reported_on":"2026-01-03","settles_on":"2026-01-03","report_id":"o2"},
        ]
        if table=="secondary_reports": return []
        return []
    monkeypatch.setattr(tools.data,"rows",rows)
    result=tools.compare({"ad_id":"a","scope_id":"s","delivery_ids":["d1"]},{"ad_id":"b","scope_id":"s","delivery_ids":["d2"]},"purchase","synthetic","2026-01-10")
    assert result["arm_a"]["impressions"]==100 and result["arm_b"]["impressions"]==100
    assert result["statistics"]["arm_a_rate"]==0.1
    assert result["statistics"]["arm_b_rate"]==0.2
    assert result["statistics"]["arm_a_wilson_95"]
