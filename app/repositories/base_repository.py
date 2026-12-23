"""
Uniform collection repository adapter supporting both real PyMongo collections
and an isolated MongoDB-compatible InMemoryCollection for automated testing.
"""

from __future__ import annotations

import copy
import re
from typing import Any, Dict, List, Optional, Tuple

from bson import ObjectId


def _get_nested(doc: dict, key: str) -> Any:
    cur: Any = doc
    for part in key.split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return None
    return cur


def _set_nested(doc: dict, key: str, value: Any) -> None:
    parts = key.split(".")
    cur = doc
    for part in parts[:-1]:
        if part not in cur or not isinstance(cur[part], dict):
            cur[part] = {}
        cur = cur[part]
    cur[parts[-1]] = value


def _match_query(doc: dict, query: dict) -> bool:
    for k, cond in query.items():
        if k == "$or":
            if not any(_match_query(doc, sub) for sub in cond):
                return False
            continue
        if k == "$and":
            if not all(_match_query(doc, sub) for sub in cond):
                return False
            continue

        val = _get_nested(doc, k)
        if isinstance(cond, dict):
            for op, target in cond.items():
                if op == "$in":
                    if val not in target:
                        return False
                elif op == "$ne":
                    if val == target:
                        return False
                elif op == "$gt":
                    if val is None or not (val > target):
                        return False
                elif op == "$gte":
                    if val is None or not (val >= target):
                        return False
                elif op == "$lt":
                    if val is None or not (val < target):
                        return False
                elif op == "$lte":
                    if val is None or not (val <= target):
                        return False
                elif op == "$regex":
                    flags = re.IGNORECASE if "i" in str(cond.get("$options", "")) else 0
                    if val is None or not re.search(str(target), str(val), flags):
                        return False
                elif op == "$options":
                    continue
        else:
            if val != cond:
                return False
    return True


class _InsertResult:
    def __init__(self, inserted_id: ObjectId):
        self.inserted_id = inserted_id


class _UpdateResult:
    def __init__(self, matched: int, modified: int, upserted_id: Optional[ObjectId] = None):
        self.matched_count = matched
        self.modified_count = modified
        self.upserted_id = upserted_id


class _DeleteResult:
    def __init__(self, deleted: int):
        self.deleted_count = deleted


class InMemoryCollection:
    """Minimal MongoDB-like collection strictly for TESTING=True (never used in prod)."""

    def __init__(self, name: str):
        self.name = name
        self._docs: List[dict] = []

    def create_index(self, *args: Any, **kwargs: Any) -> str:
        return "in_memory_index"

    def insert_one(self, doc: dict) -> _InsertResult:
        item = copy.deepcopy(doc)
        if "_id" not in item:
            item["_id"] = ObjectId()
        self._docs.append(item)
        return _InsertResult(item["_id"])

    def find_one(self, query: dict | None = None, projection: dict | None = None) -> Optional[dict]:
        q = query or {}
        for d in self._docs:
            if _match_query(d, q):
                return copy.deepcopy(d)
        return None

    def find(
        self,
        query: dict | None = None,
        *,
        sort: Optional[List[Tuple[str, int]]] = None,
        skip: int = 0,
        limit: int = 0,
    ) -> List[dict]:
        q = query or {}
        matches = [copy.deepcopy(d) for d in self._docs if _match_query(d, q)]
        if sort:
            for field, direction in reversed(sort):
                matches.sort(
                    key=lambda d: (
                        _get_nested(d, field) is not None,
                        _get_nested(d, field) if _get_nested(d, field) is not None else "",
                    ),
                    reverse=(direction < 0),
                )
        if skip:
            matches = matches[skip:]
        if limit > 0:
            matches = matches[:limit]
        return matches

    def count_documents(self, query: dict | None = None) -> int:
        q = query or {}
        return sum(1 for d in self._docs if _match_query(d, q))

    def _apply_update(self, doc: dict, update: dict) -> None:
        if "$set" in update:
            for k, v in update["$set"].items():
                _set_nested(doc, k, copy.deepcopy(v))
        if "$inc" in update:
            for k, delta in update["$inc"].items():
                cur = _get_nested(doc, k) or 0
                _set_nested(doc, k, cur + delta)
        if "$unset" in update:
            for k in update["$unset"].keys():
                doc.pop(k, None)

    def update_one(self, query: dict, update: dict, upsert: bool = False) -> _UpdateResult:
        for d in self._docs:
            if _match_query(d, query):
                self._apply_update(d, update)
                return _UpdateResult(1, 1)
        if upsert:
            new_doc = copy.deepcopy(query)
            new_doc["_id"] = ObjectId()
            self._apply_update(new_doc, update)
            self._docs.append(new_doc)
            return _UpdateResult(0, 0, new_doc["_id"])
        return _UpdateResult(0, 0)

    def update_many(self, query: dict, update: dict) -> _UpdateResult:
        count = 0
        for d in self._docs:
            if _match_query(d, query):
                self._apply_update(d, update)
                count += 1
        return _UpdateResult(count, count)

    def delete_one(self, query: dict) -> _DeleteResult:
        for idx, d in enumerate(self._docs):
            if _match_query(d, query):
                self._docs.pop(idx)
                return _DeleteResult(1)
        return _DeleteResult(0)

    def delete_many(self, query: dict) -> _DeleteResult:
        before = len(self._docs)
        self._docs = [d for d in self._docs if not _match_query(d, query)]
        return _DeleteResult(before - len(self._docs))


class CollectionRepository:
    """Thin wrapper normalizing PyMongo and InMemoryCollection APIs."""

    def __init__(self, collection: Any, is_mock: bool = False):
        self.col = collection
        self.is_mock = is_mock

    def insert_one(self, doc: dict) -> ObjectId:
        return self.col.insert_one(doc).inserted_id

    def find_one(self, query: dict) -> Optional[dict]:
        return self.col.find_one(query)

    def find_many(
        self,
        query: dict | None = None,
        *,
        sort: Optional[List[Tuple[str, int]]] = None,
        skip: int = 0,
        limit: int = 0,
    ) -> List[dict]:
        q = query or {}
        if self.is_mock:
            return self.col.find(q, sort=sort, skip=skip, limit=limit)
        cursor = self.col.find(q)
        if sort:
            cursor = cursor.sort(sort)
        if skip:
            cursor = cursor.skip(skip)
        if limit > 0:
            cursor = cursor.limit(limit)
        return list(cursor)

    def count(self, query: dict | None = None) -> int:
        return int(self.col.count_documents(query or {}))

    def update_one(self, query: dict, update: dict, upsert: bool = False) -> int:
        return int(self.col.update_one(query, update, upsert=upsert).modified_count)

    def update_many(self, query: dict, update: dict) -> int:
        return int(self.col.update_many(query, update).modified_count)

    def delete_one(self, query: dict) -> int:
        return int(self.col.delete_one(query).deleted_count)
