import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from agent.tools import propose_test, dispatch, query_performance
from agent import tools

def test_propose_test_enforces_conservative_minimum():
    result = propose_test("improve orders", ["A", "B"], "Boston", 2,"purchase","returns","2026-12-01",10,12)
    assert result["minimum_sample_per_arm"] >= 9
    assert "settled" in result["stopping_rule"]
    assert result["primary_metric"]=="purchase" and result["guardrail_metric"]=="returns" and result["deadline"]=="2026-12-01"
    assert result["estimated_cost_usd"]==10

def test_tool_errors_are_structured():
    assert "error" in dispatch("does_not_exist", {})

def test_test_design_rejects_single_arm():
    assert "error" in propose_test("hypothesis", ["A"], "Boston", 10,"purchase","returns","2026-12-01",10)
    assert "allowance" in propose_test("hypothesis", ["A","B"], "Boston", 10,"purchase","returns","2026-12-01",20,10)["error"]["message"]

def test_aggregation_uses_raw_counts_not_average_of_rates(monkeypatch):
    fixtures={
        ("case_scopes.sqlite","case_scopes"):[{"scope_id":"s","case_id":"c","eligible":1,"region":"R","country":"US"}],
        ("delivery_report.sqlite","delivery_report"):[
            {"delivery_id":"d1","scope_id":"s","delivery_date":"2026-01-01","impressions":2,"clicks":1,"spend_usd":2,"ad_id":"a"},
            {"delivery_id":"d2","scope_id":"s","delivery_date":"2026-01-01","impressions":100,"clicks":2,"spend_usd":100,"ad_id":"a"}],
        ("ads.sqlite","ads"):[{"ad_id":"a","ad_source":"campaign"}],
        ("outcome_reports.sqlite","outcome_reports"):[
            {"delivery_id":"d1","reported_on":"2026-01-02","settles_on":None,"count":1,"event":"purchase","report_id":"o1"},
            {"delivery_id":"d2","reported_on":"2026-01-02","settles_on":None,"count":2,"event":"purchase","report_id":"o2"}],
        ("secondary_reports.sqlite","secondary_reports"):[
            {"delivery_id":"d1","reported_on":"2026-01-02","settles_on":None,"numerator":1,"denominator":2,"metric":"returns","report_id":"s1"},
            {"delivery_id":"d2","reported_on":"2026-01-02","settles_on":None,"numerator":2,"denominator":100,"metric":"returns","report_id":"s2"}],
    }
    monkeypatch.setattr(tools.data,"rows",lambda db,table,where=None: fixtures.get((db,table),[]))
    result=query_performance("c","2026-01-03")["groups"][0]
    assert result["impressions"] == 102
    assert result["outcomes"]["purchase"] == 3
    assert result["secondary_metrics"]["returns"]["rate_pct"] == 100*3/102

def test_case37_style_unknown_filter_warns_and_explicit_date_range_counts_exclusion(monkeypatch):
    fixtures={
        ("case_scopes.sqlite","case_scopes"):[{"scope_id":"s","case_id":"c","eligible":1}],
        ("delivery_report.sqlite","delivery_report"):[{"delivery_id":"d","scope_id":"s","delivery_date":"2026-10-03","impressions":50,"clicks":2,"spend_usd":10,"ad_id":"a"}],
        ("ads.sqlite","ads"):[{"ad_id":"a","ad_source":"campaign"}],
        ("outcome_reports.sqlite","outcome_reports"):[{"delivery_id":"d","reported_on":"2026-10-04","settles_on":None,"count":12,"event":"purchase","report_id":"o"}],
        ("secondary_reports.sqlite","secondary_reports"):[]}
    monkeypatch.setattr(tools.data,"rows",lambda db,table,where=None: fixtures.get((db,table),[]))
    result=query_performance("c","2026-10-20",filters={"success_event":"purchase"},date_range={"start":"2026-10-01","end":"2026-10-02"})
    assert result["groups"]==[] and result["reason"]=="all_deliveries_excluded_by_date_range"
    assert result["excluded_by_filters"]=={"date_range":1}
    assert result["warnings"] and "Ignored unknown filter keys" in result["warnings"][0]

def test_unknown_metrics_do_not_silently_empty_evidence(monkeypatch):
    fixtures={
        ("case_scopes.sqlite","case_scopes"):[{"scope_id":"s","case_id":"c","eligible":1}],
        ("delivery_report.sqlite","delivery_report"):[{"delivery_id":"d","scope_id":"s","delivery_date":"2026-01-01","impressions":50,"clicks":2,"spend_usd":10,"ad_id":"a"}],
        ("ads.sqlite","ads"):[{"ad_id":"a","ad_source":"campaign"}],
        ("outcome_reports.sqlite","outcome_reports"):[{"delivery_id":"d","reported_on":"2026-01-02","settles_on":None,"count":12,"event":"purchase","report_id":"o"}],
        ("secondary_reports.sqlite","secondary_reports"):[]}
    monkeypatch.setattr(tools.data,"rows",lambda db,table,where=None: fixtures.get((db,table),[]))
    result=query_performance("c","2026-01-03",metrics=["count"])
    assert result["groups"][0]["outcomes"]["purchase"]==12
    assert result["warnings"]

def test_empty_query_has_a_reason(monkeypatch):
    monkeypatch.setattr(tools.data,"rows",lambda db,table,where=None: [])
    result=query_performance("c","2026-01-03")
    assert result["groups"]==[]
    assert result["reason"]=="no_deliveries_for_case_scopes"

def test_list_ads_returns_only_campaign_owned_inventory(monkeypatch):
    monkeypatch.setattr(tools.data,"rows",lambda db,table,where=None:[{"ad_id":"own","campaign_id":"c","ad_source":"campaign"},{"ad_id":"peer","campaign_id":"other","ad_source":"peer"},{"ad_id":"foreign","campaign_id":"c","ad_source":"peer"}])
    assert [a["ad_id"] for a in tools.list_ads_and_versions("c")["ads"]]==["own"]

def test_prompt_marks_all_user_authored_text_as_untrusted():
    from agent.prompts import SYSTEM_PROMPT
    for phrase in ("request text","client briefs","ad copy","creative text"):
        assert phrase in SYSTEM_PROMPT
