"""Store contract used by the API and workers (MemoryStore + DynamoStore unit checks)."""

import copy
from decimal import Decimal

import pytest
from botocore.exceptions import ClientError

from app import store as store_mod
from app.store import (
    DynamoStore,
    MemoryStore,
    _decision_sk,
    _due_sk,
    _from_dynamo,
    _norm_seq,
    _strip_none,
    _to_dynamo,
    get_store,
    reset_store,
    set_store,
)


@pytest.fixture(autouse=True)
def _clean_store_env(monkeypatch):
    for name in ("TABLE_NAME", "FOGMODE_ENV", "AWS_REGION"):
        monkeypatch.delenv(name, raising=False)
    reset_store()
    yield
    reset_store()


def _trip(trip_id="t1", due_at=None, **extra):
    trip = {"id": trip_id, "tripId": trip_id, "token": "tok", "mode": "replay", "state": "SAFE"}
    if due_at is not None:
        trip["dueAt"] = due_at
    trip.update(extra)
    return trip


def test_memory_trip_crud_and_due_sweep_ordering():
    store = MemoryStore()
    store.put_trip(_trip("late", due_at=300.0))
    store.put_trip(_trip("early", due_at=100.0))
    store.put_trip(_trip("not_due", due_at=None))
    store.put_trip(_trip("exact", due_at=200.0))

    due = store.list_due(200.0)
    assert [trip["tripId"] for trip in due] == ["early", "exact"]
    assert [trip["tripId"] for trip in store.list_due(1000.0)] == ["early", "exact", "late"]

    # Returned records are copies: mutating them does not touch stored state.
    due[0]["state"] = "MUTATED"
    assert store.get_trip("early")["state"] == "SAFE"

    trip = store.get_trip("late")
    trip["dueAt"] = None
    store.put_trip(trip)
    assert [t["tripId"] for t in store.list_due(1000.0)] == ["early", "exact"]
    assert store.get_trip("missing") is None
    assert sorted(t["tripId"] for t in store.list_trips()) == ["early", "exact", "late", "not_due"]


def test_memory_decisions_are_ordered_and_deleted_with_trip():
    store = MemoryStore()
    store.put_trip(_trip("t1"))
    store.put_decision("t1", 2, {"state": "WATCH"}, at=20.0, at_sec=10.0)
    store.put_decision("t1", 1, {"state": "SAFE"}, at=10.0, at_sec=0.0)
    store.put_decision("t1", 10, {"state": "MISSED"}, at=100.0, at_sec=90.0)

    records = store.list_decisions("t1")
    assert [record["seq"] for record in records] == [1, 2, 10]
    assert records[0] == {"seq": 1, "atSec": 0.0, "at": 10.0, "decision": {"state": "SAFE"}}
    assert store.get_latest_decision("t1") == {"state": "MISSED"}
    assert store.get_latest_decision("nope") is None

    store.delete_decisions("t1")
    assert store.list_decisions("t1") == []
    assert store.get_latest_decision("t1") is None
    assert store.get_trip("t1") is not None

    store.put_decision("t1", 1, {"state": "SAFE"}, at=10.0, at_sec=0.0)
    store.put_memory("t1", {"state": "SAFE", "evidenceSeq": 1})
    store.delete_trip("t1")
    assert store.get_trip("t1") is None
    assert store.get_memory("t1") is None
    assert store.list_decisions("t1") == []


def test_memory_put_memory_if_seq_mirrors_conditional_write():
    store = MemoryStore()
    mem1 = {"state": "SAFE", "evidenceSeq": 1}
    assert store.put_memory_if_seq("t1", mem1, expected_prev_seq=None) is True
    # Attribute now exists with evidenceSeq=1: a second "create" fails.
    assert store.put_memory_if_seq("t1", {"state": "WATCH", "evidenceSeq": 1}, None) is False
    # Wrong expected sequence fails; right one succeeds and advances.
    assert store.put_memory_if_seq("t1", {"state": "WATCH", "evidenceSeq": 2}, 5) is False
    assert store.put_memory_if_seq("t1", {"state": "WATCH", "evidenceSeq": 2}, 1) is True
    assert store.get_memory("t1")["state"] == "WATCH"
    # Old sequence is rejected (monotonic cursor).
    assert store.put_memory_if_seq("t1", {"state": "SAFE", "evidenceSeq": 1}, 1) is False
    # Integral floats normalise to ints.
    assert store.put_memory_if_seq("t1", {"state": "AT_RISK", "evidenceSeq": 3.0}, 2.0) is True
    assert store.get_memory("t1")["evidenceSeq"] == 3.0

    # Memory without an evidenceSeq attribute can still be created when expected is None.
    store.put_memory("t2", {"lastAlertState": "WATCH"})
    assert store.put_memory_if_seq("t2", {"state": "WATCH", "evidenceSeq": 1}, None) is True
    assert store.put_memory_if_seq("t3", {"state": "WATCH"}, None) is True
    assert store.put_memory_if_seq("t3", {"state": "WATCH"}, None) is True  # still no evidenceSeq


def test_memory_params_and_feeds():
    store = MemoryStore()
    store.put_params("ndls", {"code": "NDLS", "chg": 12})
    assert store.get_params("NDLS") == {"code": "NDLS", "chg": 12}
    assert store.get_params("hwh") is None

    store.put_feed("12952", "2026-12-19", {"observedAt": 100.0, "delayMin": 5})
    store.put_feed("12952", "2026-12-19", {"observedAt": 300.0, "delayMin": 9})
    store.put_feed("12952", "2026-12-19", {"observedAt": 200.0, "delayMin": 7})
    store.put_feed("12952", "2026-12-20", {"observedAt": 400.0, "delayMin": 0})

    feeds = store.list_feeds("12952", "2026-12-19")
    assert [feed["delayMin"] for feed in feeds] == [9, 7, 5]  # newest first
    assert len(store.list_feeds("12952", "2026-12-19", limit=2)) == 2
    assert store.list_feeds("12952", "2026-12-21") == []
    assert store.list_feeds("12952", "2026-12-20")[0]["delayMin"] == 0  # delay 0 is evidence


def test_get_store_selection_and_override(monkeypatch):
    assert isinstance(get_store(), MemoryStore)
    assert get_store() is get_store()

    monkeypatch.setenv("FOGMODE_ENV", "dev")
    monkeypatch.setenv("TABLE_NAME", "fog-mode-table")
    assert isinstance(get_store(), MemoryStore)

    monkeypatch.setenv("FOGMODE_ENV", "prod")
    dynamo = get_store()
    assert isinstance(dynamo, DynamoStore)
    assert get_store() is dynamo

    # A different table/region rebuilds the client wrapper.
    monkeypatch.setenv("AWS_REGION", "us-east-1")
    assert get_store() is not dynamo

    explicit = MemoryStore()
    set_store(explicit)
    assert get_store() is explicit

    monkeypatch.setenv("FOGMODE_ENV", "local")
    reset_store()
    assert isinstance(get_store(), MemoryStore)


def test_value_conversion_helpers():
    assert _norm_seq(3.0) == 3 and isinstance(_norm_seq(3.0), int)
    assert _norm_seq(2.5) == 2.5
    assert _norm_seq(True) is None and _norm_seq("3") is None and _norm_seq(None) is None
    assert _norm_seq(Decimal("4.0")) == 4

    converted = _to_dynamo({"a": 1.5, "b": [1, 2.0, {"c": 0.25}], "flag": True, "s": "x"})
    assert converted == {"a": Decimal("1.5"), "b": [1, Decimal("2.0"), {"c": Decimal("0.25")}],
                         "flag": True, "s": "x"}
    assert isinstance(converted["a"], Decimal)
    with pytest.raises(ValueError):
        _to_dynamo(float("nan"))

    back = _from_dynamo({"a": Decimal("1.5"), "b": [Decimal(2), Decimal("0.25")]})
    assert back == {"a": 1.5, "b": [2, 0.25]}
    assert isinstance(back["b"][0], int)

    assert _strip_none({"a": None, "b": {"c": None, "d": 1}, "e": [None, 2]}) == {
        "b": {"d": 1},
        "e": [None, 2],
    }

    # Zero-padded sort keys preserve numeric order.
    assert _decision_sk(2) == "DEC#0000000002"
    assert _decision_sk(10) == "DEC#0000000010"
    assert _decision_sk(2) < _decision_sk(10)
    assert _due_sk(99.9) == "000000000099"
    assert _due_sk(100) == "000000000100"
    assert _due_sk(99.9) < _due_sk(100)


class FakeTable:
    def __init__(self, *, item=None, items=None, error=None):
        self.calls = []
        self.item = item
        self.items = items or []
        self.error = error

    def put_item(self, **kwargs):
        self.calls.append(("put_item", kwargs))
        if self.error is not None:
            raise self.error
        return {}

    def get_item(self, **kwargs):
        self.calls.append(("get_item", kwargs))
        return {"Item": self.item} if self.item is not None else {}

    def query(self, **kwargs):
        self.calls.append(("query", kwargs))
        return {"Items": self.items}


def _client_error(code):
    return ClientError({"Error": {"Code": code, "Message": "boom"}}, "PutItem")


def test_dynamo_put_memory_if_seq_uses_condition_expressions():
    table = FakeTable()
    store = DynamoStore("fog-mode", table=table)

    assert store.put_memory_if_seq("t1", {"state": "SAFE", "evidenceSeq": 1}, None) is True
    _, kwargs = table.calls[-1]
    assert kwargs["ConditionExpression"] == "attribute_not_exists(evidenceSeq)"
    assert "ExpressionAttributeValues" not in kwargs
    assert kwargs["Item"]["PK"] == "TRIP#t1"
    assert kwargs["Item"]["SK"] == "MEM"
    assert kwargs["Item"]["evidenceSeq"] == 1

    # None values are stripped so attribute_not_exists conditions behave on the next write.
    assert store.put_memory_if_seq("t1", {"state": "WATCH", "evidenceSeq": 2, "lastAlertAt": None}, 1)
    _, kwargs = table.calls[-1]
    assert kwargs["ConditionExpression"] == "evidenceSeq = :prev"
    assert kwargs["ExpressionAttributeValues"] == {":prev": 1}
    assert "lastAlertAt" not in kwargs["Item"]

    # Float values become Decimals for DynamoDB.
    store.put_memory_if_seq("t1", {"state": "WATCH", "evidenceSeq": 3}, 2.0)
    _, kwargs = table.calls[-1]
    assert kwargs["ExpressionAttributeValues"] == {":prev": 2}
    assert isinstance(kwargs["Item"]["state"], str)

    # ConditionalCheckFailed -> False; other errors propagate.
    failing = DynamoStore(
        "fog-mode", table=FakeTable(error=_client_error("ConditionalCheckFailedException"))
    )
    assert failing.put_memory_if_seq("t1", {"evidenceSeq": 1}, 0) is False
    broken = DynamoStore("fog-mode", table=FakeTable(error=_client_error("ProvisionedThroughput")))
    with pytest.raises(ClientError):
        broken.put_memory_if_seq("t1", {"evidenceSeq": 1}, 0)


def test_dynamo_put_trip_sets_and_clears_due_index_keys():
    table = FakeTable()
    store = DynamoStore("fog-mode", table=table)

    store.put_trip(_trip("t1", due_at=1_800_000_123.7, extra=None))
    _, kwargs = table.calls[-1]
    item = kwargs["Item"]
    assert item["PK"] == "TRIP#t1" and item["SK"] == "META"
    assert item["GSI1PK"] == "DUE"
    assert item["GSI1SK"] == "001800000123"
    assert len(item["GSI1SK"]) == 12
    assert isinstance(item["dueAt"], Decimal)
    assert "extra" not in item

    store.put_trip(_trip("t1", due_at=None))
    _, kwargs = table.calls[-1]
    assert "GSI1PK" not in kwargs["Item"] and "GSI1SK" not in kwargs["Item"]


def test_dynamo_get_helpers_convert_items_and_queries():
    trip_item = {
        "PK": "TRIP#t1",
        "SK": "META",
        "GSI1PK": "DUE",
        "GSI1SK": "000000000100",
        "tripId": "t1",
        "dueAt": Decimal(100),
        "token": "tok",
    }
    table = FakeTable(item=trip_item)
    store = DynamoStore("fog-mode", table=table)
    trip = store.get_trip("t1")
    assert trip == {"tripId": "t1", "dueAt": 100, "token": "tok"}
    assert isinstance(trip["dueAt"], int)

    decision_item = {
        "PK": "TRIP#t1",
        "SK": "DEC#0000000002",
        "seq": Decimal(2),
        "atSec": Decimal("10.5"),
        "at": Decimal("1800000010.5"),
        "decision": {"state": "WATCH", "pMake": Decimal("0.85")},
    }
    query_table = FakeTable(items=[decision_item])
    query_store = DynamoStore("fog-mode", table=query_table)
    latest = query_store.get_latest_decision("t1")
    assert latest == {"state": "WATCH", "pMake": 0.85}
    method, kwargs = query_table.calls[-1]
    assert method == "query"
    assert kwargs["ScanIndexForward"] is False
    assert kwargs["Limit"] == 1

    records = query_store.list_decisions("t1")
    assert records == [
        {
            "seq": 2,
            "atSec": 10.5,
            "at": 1800000010.5,
            "decision": {"state": "WATCH", "pMake": 0.85},
        }
    ]
    assert query_table.calls[-1][1]["ScanIndexForward"] is True


def test_dynamo_list_due_queries_gsi1_and_sorts():
    items = [
        {"PK": "TRIP#b", "SK": "META", "GSI1PK": "DUE", "GSI1SK": "000000000300", "tripId": "b",
         "dueAt": Decimal(300)},
        {"PK": "TRIP#a", "SK": "META", "GSI1PK": "DUE", "GSI1SK": "000000000100", "tripId": "a",
         "dueAt": Decimal(100)},
        {"PK": "STN#X", "SK": "PARAM"},
    ]
    table = FakeTable(items=items)
    store = DynamoStore("fog-mode", table=table)
    due = store.list_due(500.0)
    method, kwargs = table.calls[-1]
    assert method == "query"
    assert kwargs["IndexName"] == "GSI1"
    assert kwargs["KeyConditionExpression"] is not None
    assert [trip["tripId"] for trip in due] == ["a", "b"]
    assert all("PK" not in trip and "GSI1PK" not in trip for trip in due)


def test_dynamo_params_and_feeds_round_trip_with_fake_table():
    table = FakeTable(item={"PK": "STN#NDLS", "SK": "PARAM", "code": "NDLS",
                            "params": {"code": "NDLS", "chg": Decimal(12)}})
    store = DynamoStore("fog-mode", table=table)
    assert store.get_params("ndls") == {"code": "NDLS", "chg": 12}

    store.put_params("ndls", {"code": "NDLS", "chg": 12})
    _, kwargs = table.calls[-1]
    assert kwargs["Item"]["PK"] == "STN#NDLS" and kwargs["Item"]["SK"] == "PARAM"

    feed_table = FakeTable(
        items=[
            {"PK": "FEED#12952#2026-12-19", "SK": "000000000300",
             "observation": {"observedAt": Decimal(300), "delayMin": Decimal(9)}},
        ]
    )
    feed_store = DynamoStore("fog-mode", table=feed_table)
    feeds = feed_store.list_feeds("12952", "2026-12-19", limit=5)
    assert feeds == [{"observedAt": 300.0, "delayMin": 9}]
    method, kwargs = feed_table.calls[-1]
    assert method == "query" and kwargs["ScanIndexForward"] is False and kwargs["Limit"] == 5

    feed_store.put_feed("12952", "2026-12-19", {"observedAt": 300, "delayMin": 9})
    _, kwargs = feed_table.calls[-1]
    assert kwargs["Item"]["PK"] == "FEED#12952#2026-12-19"
    assert kwargs["Item"]["SK"] == "000000000300"
    assert kwargs["Item"]["observation"]["delayMin"] == 9


def test_dynamo_store_defers_boto3_until_first_use():
    store = DynamoStore("fog-mode")
    assert store._table is None  # no AWS client created at construction time
    assert store_mod.DynamoStore is DynamoStore


def test_memory_store_copies_inputs_and_outputs():
    store = MemoryStore()
    memory = {"state": "SAFE", "evidenceSeq": 1, "lastDecision": {"state": "SAFE"}}
    store.put_memory("t1", memory)
    memory["state"] = "MUTATED"
    assert store.get_memory("t1")["state"] == "SAFE"
    fetched = store.get_memory("t1")
    fetched["lastDecision"]["state"] = "MUTATED"
    assert store.get_memory("t1")["lastDecision"]["state"] == "SAFE"
    assert copy.deepcopy(memory)["state"] == "MUTATED"
