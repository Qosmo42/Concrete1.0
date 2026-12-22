"""Persistence for Fog Mode: single DynamoDB table + in-memory mirror.

Key layout (docs/PLAN.md, infra/template.yaml):

- ``TRIP#<id>`` / ``META``         trip record (tripId, legs, mode, token, state, dueAt, replay cursor ...)
- ``TRIP#<id>`` / ``MEM``          EvaluateMemory (state, evidenceSeq, alert markers, lastDecision)
- ``TRIP#<id>`` / ``DEC#<seq>``    decision record ``{seq, atSec, at, decision}`` (seq zero-padded: 10 digits)
- ``FEED#<train>#<startDate>`` / ``<observedAt>``  feed observation (SK zero-padded: 12 digits)
- ``STN#<code>`` / ``PARAM``       station platform-change params

Due-trip sweep: the META item carries ``GSI1PK = "DUE"`` and
``GSI1SK = <dueAt epoch seconds, zero-padded to 12 digits>`` while ``dueAt``
is set. ``list_due(now)`` queries GSI1 with ``GSI1PK = "DUE" AND GSI1SK <=
zero-padded(now)``. Zero-padding makes the string range sort match numeric
time order; clearing ``dueAt`` drops the GSI attributes so the trip leaves
the index.

Optimistic concurrency: ``put_memory_if_seq(memory, expected_prev_seq)``
writes MEM only when the stored ``evidenceSeq`` equals ``expected_prev_seq``
(or does not exist when ``expected_prev_seq`` is None). DynamoDB uses a
``ConditionExpression``; MemoryStore mirrors the same rule. Returns False on
``ConditionalCheckFailedException``.

``get_store()`` returns ``MemoryStore`` when ``TABLE_NAME`` is empty or
``FOGMODE_ENV`` is ``dev``/``local``; otherwise a ``DynamoStore`` (boto3 is
imported lazily so local runs need no AWS credentials).
"""

from __future__ import annotations

import copy
import math
from collections.abc import Mapping
from decimal import Decimal
from typing import Any, Protocol

from app import config

DUE_PARTITION = "DUE"
_SEQ_WIDTH = 10
_OBS_WIDTH = 12
_DUE_WIDTH = 12


# ---------------------------------------------------------------------------
# Small value helpers
# ---------------------------------------------------------------------------


def _norm_seq(value: Any) -> int | float | None:
    """Normalise a sequence number: integral floats become ints, else None."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)) and math.isfinite(value):
        return int(value) if float(value).is_integer() else float(value)
    if isinstance(value, Decimal) and value.is_finite():
        return int(value) if value == value.to_integral_value() else float(value)
    return None


def _strip_none(value: Any) -> Any:
    """Drop None mapping values recursively (DynamoDB items stay compact)."""
    if isinstance(value, Mapping):
        return {
            key: _strip_none(item)
            for key, item in value.items()
            if item is not None
        }
    if isinstance(value, (list, tuple)):
        return [_strip_none(item) for item in value]
    return value


def _to_dynamo(value: Any) -> Any:
    """Convert JSON-like values to DynamoDB-safe types (float -> Decimal)."""
    if isinstance(value, bool) or value is None or isinstance(value, (str, int, Decimal)):
        return value
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError("non-finite float cannot be stored in DynamoDB")
        return Decimal(str(value))
    if isinstance(value, Mapping):
        return {str(key): _to_dynamo(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_dynamo(item) for item in value]
    if isinstance(value, (bytes, bytearray)):
        return value
    return str(value)


def _from_dynamo(value: Any) -> Any:
    """Convert DynamoDB Decimals back to int/float."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, Mapping):
        return {str(key): _from_dynamo(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_from_dynamo(item) for item in value]
    return value


def _decision_sk(seq: float) -> str:
    return f"DEC#{int(seq):0{_SEQ_WIDTH}d}"


def _feed_sk(observed_at: float | None) -> str:
    value = math.floor(observed_at) if observed_at is not None else 0
    return f"{value:0{_OBS_WIDTH}d}"


def _due_sk(epoch: float) -> str:
    return f"{math.floor(epoch):0{_DUE_WIDTH}d}"


# ---------------------------------------------------------------------------
# Store protocol
# ---------------------------------------------------------------------------


class Store(Protocol):
    """Persistence surface used by the API and workers."""

    def put_trip(self, trip: Mapping[str, Any]) -> None: ...

    def get_trip(self, trip_id: str) -> dict[str, Any] | None: ...

    def delete_trip(self, trip_id: str) -> None: ...

    def list_trips(self) -> list[dict[str, Any]]: ...

    def put_decision(
        self,
        trip_id: str,
        seq: float,
        decision: Mapping[str, Any],
        *,
        at: float | None = None,
        at_sec: float = 0,
    ) -> None: ...

    def get_latest_decision(self, trip_id: str) -> dict[str, Any] | None: ...

    def list_decisions(self, trip_id: str) -> list[dict[str, Any]]: ...

    def delete_decisions(self, trip_id: str) -> None: ...

    def get_memory(self, trip_id: str) -> dict[str, Any] | None: ...

    def put_memory(self, trip_id: str, memory: Mapping[str, Any]) -> None: ...

    def put_memory_if_seq(
        self,
        trip_id: str,
        memory: Mapping[str, Any],
        expected_prev_seq: float | None,
    ) -> bool: ...

    def get_params(self, station_code: str) -> dict[str, Any] | None: ...

    def put_params(self, station_code: str, params: Mapping[str, Any]) -> None: ...

    def put_feed(
        self,
        train_no: str,
        start_date: str,
        observation: Mapping[str, Any],
    ) -> None: ...

    def list_feeds(
        self,
        train_no: str,
        start_date: str,
        limit: int = 10,
    ) -> list[dict[str, Any]]: ...

    def list_due(self, now: float) -> list[dict[str, Any]]: ...


# ---------------------------------------------------------------------------
# In-memory store
# ---------------------------------------------------------------------------


class MemoryStore:
    """Process-local store mirroring DynamoStore semantics (dev / local / tests)."""

    def __init__(self) -> None:
        self._trips: dict[str, dict[str, Any]] = {}
        self._mem: dict[str, dict[str, Any]] = {}
        self._decisions: dict[str, dict[int, dict[str, Any]]] = {}
        self._params: dict[str, dict[str, Any]] = {}
        self._feeds: dict[tuple[str, str], dict[str, dict[str, Any]]] = {}

    def put_trip(self, trip: Mapping[str, Any]) -> None:
        trip_id = str(trip.get("tripId") or trip.get("id") or "")
        if not trip_id:
            raise ValueError("trip must carry tripId or id")
        self._trips[trip_id] = copy.deepcopy(dict(trip))

    def get_trip(self, trip_id: str) -> dict[str, Any] | None:
        trip = self._trips.get(trip_id)
        return copy.deepcopy(trip) if trip is not None else None

    def delete_trip(self, trip_id: str) -> None:
        self._trips.pop(trip_id, None)
        self._mem.pop(trip_id, None)
        self._decisions.pop(trip_id, None)

    def list_trips(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(trip) for trip in self._trips.values()]

    def put_decision(
        self,
        trip_id: str,
        seq: float,
        decision: Mapping[str, Any],
        *,
        at: float | None = None,
        at_sec: float = 0,
    ) -> None:
        key = int(seq)
        self._decisions.setdefault(trip_id, {})[key] = {
            "seq": key,
            "atSec": at_sec,
            "at": at,
            "decision": copy.deepcopy(dict(decision)),
        }

    def get_latest_decision(self, trip_id: str) -> dict[str, Any] | None:
        records = self._decisions.get(trip_id)
        if not records:
            return None
        latest = records[max(records)]
        return copy.deepcopy(latest["decision"])

    def list_decisions(self, trip_id: str) -> list[dict[str, Any]]:
        records = self._decisions.get(trip_id) or {}
        return [copy.deepcopy(records[key]) for key in sorted(records)]

    def delete_decisions(self, trip_id: str) -> None:
        self._decisions.pop(trip_id, None)

    def get_memory(self, trip_id: str) -> dict[str, Any] | None:
        mem = self._mem.get(trip_id)
        return copy.deepcopy(mem) if mem is not None else None

    def put_memory(self, trip_id: str, memory: Mapping[str, Any]) -> None:
        self._mem[trip_id] = copy.deepcopy(dict(memory))

    def put_memory_if_seq(
        self,
        trip_id: str,
        memory: Mapping[str, Any],
        expected_prev_seq: float | None,
    ) -> bool:
        current = self._mem.get(trip_id)
        current_seq = _norm_seq(current.get("evidenceSeq")) if current is not None else None
        expected = _norm_seq(expected_prev_seq)
        if expected is None:
            if current_seq is not None:
                return False
        else:
            if current_seq is None or float(current_seq) != float(expected):
                return False
        self._mem[trip_id] = copy.deepcopy(dict(memory))
        return True

    def get_params(self, station_code: str) -> dict[str, Any] | None:
        params = self._params.get(station_code.upper())
        return copy.deepcopy(params) if params is not None else None

    def put_params(self, station_code: str, params: Mapping[str, Any]) -> None:
        self._params[station_code.upper()] = copy.deepcopy(dict(params))

    def put_feed(
        self,
        train_no: str,
        start_date: str,
        observation: Mapping[str, Any],
    ) -> None:
        key = (str(train_no), str(start_date))
        observed_at = observation.get("observedAt")
        if observed_at is None:
            observed_at = observation.get("observed_at")
        sk = _feed_sk(observed_at if isinstance(observed_at, (int, float)) else None)
        bucket = self._feeds.setdefault(key, {})
        merged = dict(observation)
        merged["trainNo"] = str(train_no)
        merged["startDate"] = str(start_date)
        bucket[sk] = copy.deepcopy(merged)

    def list_feeds(
        self,
        train_no: str,
        start_date: str,
        limit: int = 10,
    ) -> list[dict[str, Any]]:
        bucket = self._feeds.get((str(train_no), str(start_date))) or {}
        keys = sorted(bucket, reverse=True)[: max(0, int(limit))]
        return [copy.deepcopy(bucket[key]) for key in keys]

    def list_due(self, now: float) -> list[dict[str, Any]]:
        due: list[tuple[float, dict[str, Any]]] = []
        for trip in self._trips.values():
            due_at = trip.get("dueAt")
            if (
                isinstance(due_at, (int, float))
                and not isinstance(due_at, bool)
                and due_at <= now
            ):
                due.append((float(due_at), copy.deepcopy(trip)))
        due.sort(key=lambda pair: (pair[0], str(pair[1].get("tripId") or "")))
        return [trip for _, trip in due]


# ---------------------------------------------------------------------------
# DynamoDB store
# ---------------------------------------------------------------------------


class DynamoStore:
    """Single-table DynamoDB store over boto3's resource API (lazy client)."""

    def __init__(
        self,
        table_name: str,
        *,
        region: str | None = None,
        resource: Any = None,
        table: Any = None,
    ) -> None:
        self._table_name = table_name
        self._region = region or config.aws_region()
        self._resource = resource
        self._table = table

    def _get_table(self) -> Any:
        if self._table is None:
            import boto3

            if self._resource is None:
                self._resource = boto3.resource("dynamodb", region_name=self._region)
            self._table = self._resource.Table(self._table_name)
        return self._table

    # -- trips -------------------------------------------------------------

    def put_trip(self, trip: Mapping[str, Any]) -> None:
        trip_id = str(trip.get("tripId") or trip.get("id") or "")
        if not trip_id:
            raise ValueError("trip must carry tripId or id")
        data = dict(trip)
        item = _to_dynamo(_strip_none(data))
        item["PK"] = f"TRIP#{trip_id}"
        item["SK"] = "META"
        due_at = trip.get("dueAt")
        if isinstance(due_at, (int, float)) and not isinstance(due_at, bool) and math.isfinite(due_at):
            item["GSI1PK"] = DUE_PARTITION
            item["GSI1SK"] = _due_sk(float(due_at))
        else:
            item.pop("GSI1PK", None)
            item.pop("GSI1SK", None)
        self._get_table().put_item(Item=item)

    def get_trip(self, trip_id: str) -> dict[str, Any] | None:
        response = self._get_table().get_item(
            Key={"PK": f"TRIP#{trip_id}", "SK": "META"}
        )
        item = response.get("Item")
        if not item:
            return None
        data = _from_dynamo(item)
        data.pop("PK", None)
        data.pop("SK", None)
        data.pop("GSI1PK", None)
        data.pop("GSI1SK", None)
        return data

    def delete_trip(self, trip_id: str) -> None:
        table = self._get_table()
        keys: list[dict[str, str]] = [
            {"PK": f"TRIP#{trip_id}", "SK": "META"},
            {"PK": f"TRIP#{trip_id}", "SK": "MEM"},
        ]
        for record in self.list_decisions(trip_id):
            keys.append({"PK": f"TRIP#{trip_id}", "SK": _decision_sk(record["seq"])})
        with table.batch_writer() as batch:
            for key in keys:
                batch.delete_item(Key=key)

    def list_trips(self) -> list[dict[str, Any]]:
        from boto3.dynamodb.conditions import Attr

        table = self._get_table()
        items: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {"FilterExpression": Attr("SK").eq("META")}
        while True:
            response = table.scan(**kwargs)
            items.extend(response.get("Items", []))
            last_key = response.get("LastEvaluatedKey")
            if not last_key:
                break
            kwargs["ExclusiveStartKey"] = last_key
        trips: list[dict[str, Any]] = []
        for item in items:
            data = _from_dynamo(item)
            data.pop("PK", None)
            data.pop("SK", None)
            data.pop("GSI1PK", None)
            data.pop("GSI1SK", None)
            trips.append(data)
        return trips

    # -- decisions ---------------------------------------------------------

    def put_decision(
        self,
        trip_id: str,
        seq: float,
        decision: Mapping[str, Any],
        *,
        at: float | None = None,
        at_sec: float = 0,
    ) -> None:
        key = int(seq)
        item = _to_dynamo(
            _strip_none(
                {
                    "PK": f"TRIP#{trip_id}",
                    "SK": _decision_sk(key),
                    "seq": key,
                    "atSec": at_sec,
                    "at": at,
                    "decision": dict(decision),
                }
            )
        )
        self._get_table().put_item(Item=item)

    def _query_decisions(self, trip_id: str, *, forward: bool, limit: int | None = None) -> list[dict[str, Any]]:
        from boto3.dynamodb.conditions import Key

        kwargs: dict[str, Any] = {
            "KeyConditionExpression": Key("PK").eq(f"TRIP#{trip_id}")
            & Key("SK").begins_with("DEC#"),
            "ScanIndexForward": forward,
        }
        if limit is not None:
            kwargs["Limit"] = limit
        response = self._get_table().query(**kwargs)
        return response.get("Items", [])

    def get_latest_decision(self, trip_id: str) -> dict[str, Any] | None:
        items = self._query_decisions(trip_id, forward=False, limit=1)
        if not items:
            return None
        data = _from_dynamo(items[0])
        decision = data.get("decision")
        return decision if isinstance(decision, dict) else None

    def list_decisions(self, trip_id: str) -> list[dict[str, Any]]:
        items = self._query_decisions(trip_id, forward=True)
        records: list[dict[str, Any]] = []
        for item in items:
            data = _from_dynamo(item)
            records.append(
                {
                    "seq": int(data.get("seq", 0)),
                    "atSec": data.get("atSec", 0),
                    "at": data.get("at"),
                    "decision": data.get("decision"),
                }
            )
        records.sort(key=lambda record: int(record["seq"]))
        return records

    def delete_decisions(self, trip_id: str) -> None:
        items = self._query_decisions(trip_id, forward=True)
        if not items:
            return
        table = self._get_table()
        with table.batch_writer() as batch:
            for item in items:
                batch.delete_item(Key={"PK": item["PK"], "SK": item["SK"]})

    # -- memory ------------------------------------------------------------

    def get_memory(self, trip_id: str) -> dict[str, Any] | None:
        response = self._get_table().get_item(
            Key={"PK": f"TRIP#{trip_id}", "SK": "MEM"}
        )
        item = response.get("Item")
        if not item:
            return None
        data = _from_dynamo(item)
        data.pop("PK", None)
        data.pop("SK", None)
        return data

    def _memory_item(self, trip_id: str, memory: Mapping[str, Any]) -> dict[str, Any]:
        item = _to_dynamo(_strip_none(dict(memory)))
        item["PK"] = f"TRIP#{trip_id}"
        item["SK"] = "MEM"
        return item

    def put_memory(self, trip_id: str, memory: Mapping[str, Any]) -> None:
        self._get_table().put_item(Item=self._memory_item(trip_id, memory))

    def put_memory_if_seq(
        self,
        trip_id: str,
        memory: Mapping[str, Any],
        expected_prev_seq: float | None,
    ) -> bool:
        from botocore.exceptions import ClientError

        item = self._memory_item(trip_id, memory)
        expected = _norm_seq(expected_prev_seq)
        kwargs: dict[str, Any] = {"Item": item}
        if expected is None:
            kwargs["ConditionExpression"] = "attribute_not_exists(evidenceSeq)"
        else:
            kwargs["ConditionExpression"] = "evidenceSeq = :prev"
            kwargs["ExpressionAttributeValues"] = {":prev": expected}
        try:
            self._get_table().put_item(**kwargs)
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code")
            if code == "ConditionalCheckFailedException":
                return False
            raise
        return True

    # -- station params ----------------------------------------------------

    def get_params(self, station_code: str) -> dict[str, Any] | None:
        code = station_code.upper()
        response = self._get_table().get_item(
            Key={"PK": f"STN#{code}", "SK": "PARAM"}
        )
        item = response.get("Item")
        if not item:
            return None
        data = _from_dynamo(item)
        params = data.get("params")
        return params if isinstance(params, dict) else None

    def put_params(self, station_code: str, params: Mapping[str, Any]) -> None:
        code = station_code.upper()
        item = _to_dynamo(
            _strip_none(
                {
                    "PK": f"STN#{code}",
                    "SK": "PARAM",
                    "code": code,
                    "params": dict(params),
                }
            )
        )
        self._get_table().put_item(Item=item)

    # -- feeds -------------------------------------------------------------

    def put_feed(
        self,
        train_no: str,
        start_date: str,
        observation: Mapping[str, Any],
    ) -> None:
        observed_at = observation.get("observedAt")
        if observed_at is None:
            observed_at = observation.get("observed_at")
        merged = dict(observation)
        merged["trainNo"] = str(train_no)
        merged["startDate"] = str(start_date)
        item = _to_dynamo(
            _strip_none(
                {
                    "PK": f"FEED#{train_no}#{start_date}",
                    "SK": _feed_sk(observed_at if isinstance(observed_at, (int, float)) else None),
                    "observation": merged,
                }
            )
        )
        self._get_table().put_item(Item=item)

    def list_feeds(
        self,
        train_no: str,
        start_date: str,
        limit: int = 10,
    ) -> list[dict[str, Any]]:
        from boto3.dynamodb.conditions import Key

        response = self._get_table().query(
            KeyConditionExpression=Key("PK").eq(f"FEED#{train_no}#{start_date}"),
            ScanIndexForward=False,
            Limit=max(0, int(limit)),
        )
        feeds: list[dict[str, Any]] = []
        for item in response.get("Items", []):
            data = _from_dynamo(item)
            observation = data.get("observation")
            if isinstance(observation, dict):
                feeds.append(observation)
        return feeds

    # -- due sweep ---------------------------------------------------------

    def list_due(self, now: float) -> list[dict[str, Any]]:
        from boto3.dynamodb.conditions import Key

        table = self._get_table()
        items: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {
            "IndexName": "GSI1",
            "KeyConditionExpression": Key("GSI1PK").eq(DUE_PARTITION)
            & Key("GSI1SK").lte(_due_sk(float(now))),
        }
        while True:
            response = table.query(**kwargs)
            items.extend(response.get("Items", []))
            last_key = response.get("LastEvaluatedKey")
            if not last_key:
                break
            kwargs["ExclusiveStartKey"] = last_key
        trips: list[dict[str, Any]] = []
        for item in items:
            data = _from_dynamo(item)
            data.pop("PK", None)
            data.pop("SK", None)
            data.pop("GSI1PK", None)
            data.pop("GSI1SK", None)
            # GSI1 is sparse on META items only; ignore anything unexpected.
            if data.get("tripId") is None:
                continue
            trips.append(data)
        trips.sort(key=lambda trip: (float(trip.get("dueAt") or 0), str(trip.get("tripId") or "")))
        return trips


# ---------------------------------------------------------------------------
# Store selection
# ---------------------------------------------------------------------------

_store_override: Store | None = None
_store_singleton: Store | None = None
_store_key: tuple[str, ...] | None = None


def reset_store() -> None:
    """Forget the cached store (tests / local reloads)."""
    global _store_override, _store_singleton, _store_key
    _store_override = None
    _store_singleton = None
    _store_key = None


def set_store(store: Store | None) -> None:
    """Pin an explicit store instance (tests); pass None to clear."""
    global _store_override
    _store_override = store


def get_store() -> Store:
    """Return the active store: MemoryStore in dev/local or when TABLE_NAME is unset."""
    global _store_singleton, _store_key
    if _store_override is not None:
        return _store_override
    env = config.env_name()
    table = config.table_name()
    if not table or env in ("dev", "local"):
        key = ("memory",)
        if _store_singleton is None or _store_key != key:
            _store_singleton = MemoryStore()
            _store_key = key
        return _store_singleton
    region = config.aws_region()
    key = ("dynamo", table, region)
    if _store_singleton is None or _store_key != key:
        _store_singleton = DynamoStore(table, region=region)
        _store_key = key
    return _store_singleton


__all__ = [
    "DUE_PARTITION",
    "DynamoStore",
    "MemoryStore",
    "Store",
    "get_store",
    "reset_store",
    "set_store",
]
