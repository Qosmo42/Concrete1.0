"""Conservative publication evidence tracking, separate from local observations.

An employer posting id identifies an announcement. A company/title/location
signature only raises a possible-repeat flag; it never merges distinct postings.
Cross-platform locking uses ``filelock`` via ``vagaxcore.core.storage``.
"""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from vagaxcore.core.platform_utils import atomic_write_text
from vagaxcore.core.storage import locked

BRT = ZoneInfo("America/Sao_Paulo")


def _fold(value: object) -> str:
    return re.sub(
        r"[^a-z0-9]",
        "",
        unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower(),
    )


def signature(job: dict[str, Any]) -> str:
    company = _fold(job.get("company"))
    if company in {
        "",
        "confidencial",
        "empresaconfidencial",
        "empresanaoinformada",
        "naoinformada",
        "sigilosa",
    }:
        return ""
    return "|".join((
        company,
        _fold(job.get("title")),
        _fold(job.get("location")),
        _fold(job.get("modality")),
    ))


def requisition_key(job: dict[str, Any]) -> str:
    """Only a named employer's explicitly sourced requisition id is authoritative."""
    if signature(job) and job.get("requisition_id") and job.get("requisition_source"):
        return "|".join((
            _fold(job["company"]),
            str(job["requisition_source"]),
            str(job["requisition_id"]),
        ))
    return ""


def _key(job: dict[str, Any]) -> str:
    if req := requisition_key(job):
        return "requisition:" + req
    if job.get("canonical_posting_key"):
        return "posting:" + str(job["canonical_posting_key"])
    if job.get("id"):
        return f"id:{job.get('source', '')}:{job['id']}"
    return "url:" + hashlib.sha256(str(job.get("url") or "").encode("utf-8")).hexdigest()


def _day(value: object):
    try:
        raw = str(value or "")
        if len(raw) == 10:
            return datetime.strptime(raw, "%Y-%m-%d").date()
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(BRT).date()
    except (ValueError, TypeError):
        return None


def annotate(
    jobs: list[dict[str, Any]],
    path: Path,
    *,
    legacy: dict[str, str] | None = None,
    now: datetime | None = None,
) -> None:
    """Observe local records; only explicit source checks advance ``last_checked_at``."""
    now = now or datetime.now(UTC)
    stamp = now.isoformat()
    today = now.astimezone(BRT).date()
    target = Path(path)

    with locked(target):
        try:
            state = json.loads(target.read_text(encoding="utf-8"))
        except FileNotFoundError:
            state = {"version": 1, "postings": {}}
        if (
            not isinstance(state, dict)
            or state.get("version") != 1
            or not isinstance(state.get("postings"), dict)
        ):
            raise ValueError("Invalid freshness observation history; file preserved for review.")

        postings: dict[str, dict[str, Any]] = state["postings"]

        for job in jobs:
            key = _key(job)
            ident = f"id:{job.get('source', '')}:{job.get('id', '')}"
            if key not in postings and job.get("id"):
                old_key = next(
                    (k for k, e in postings.items() if k == ident or ident in e.get("identifiers", [])),
                    None,
                )
                if old_key:
                    postings[key] = postings.pop(old_key)
            entry = postings.setdefault(key, {"first_observed_at": stamp})
            entry["identifiers"] = sorted(
                set(entry.get("identifiers", [])) | ({ident} if job.get("id") else set())
            )
            entry["signature"] = signature(job)
            entry["requisition"] = requisition_key(job)

        signatures: dict[str, set[str]] = {}
        for key, entry in postings.items():
            if entry.get("signature"):
                signatures.setdefault(entry["signature"], set()).add(key)
        for job in jobs:
            if sig := signature(job):
                signatures.setdefault(sig, set()).add(_key(job))

        for job in jobs:
            key, sig = _key(job), signature(job)
            entry = postings.setdefault(key, {"first_observed_at": stamp})
            entry["signature"] = sig
            entry["last_observed_at"] = stamp
            legacy_date = job.get("legacy_first_seen") or (legacy or {}).get(sig)
            if legacy_date:
                entry.setdefault("legacy_first_seen", legacy_date)

            check = job.get("last_checked_at")
            check_day = _day(check)
            if check_day and check_day <= today:
                entry["last_checked_at"] = max(entry.get("last_checked_at") or "", str(check))
                entry["check_source"] = job.get("check_source") or entry.get("check_source") or ""
            if job.get("updated_at"):
                entry["updated_at"] = str(job["updated_at"])

            evidence = job.get("publication_evidence") or {}
            if not isinstance(evidence, dict):
                evidence = {}
            if not evidence and job.get("first_published") and job.get("date_source") and job.get("date_source_url"):
                evidence = {
                    "value": job["first_published"],
                    "basis": "first_publication",
                    "confidence": "high",
                    "source": job["date_source"],
                    "url": job["date_source_url"],
                }

            previous_evidence = entry.get("publication_evidence") or {}
            prev_trusted = (
                previous_evidence.get("confidence") in {"high", "medium"}
                and previous_evidence.get("basis") in {"first_publication", "employer_publication"}
            )
            if (
                not evidence
                and prev_trusted
                and (not job.get("posted_at") or _day(job["posted_at"]) == _day(previous_evidence.get("value")))
            ):
                evidence = previous_evidence

            stated = evidence.get("value") or job.get("posted_at")
            day = _day(stated)
            valid = day is not None and day <= today
            trusted = (
                valid
                and evidence.get("basis") in {"first_publication", "employer_publication"}
                and evidence.get("confidence") in {"high", "medium"}
                and bool(evidence.get("source"))
                and bool(evidence.get("url"))
            )

            if valid and day is not None:
                old = _day(entry.get("published_at"))
                new_evidence = {
                    **evidence,
                    "value": str(stated),
                    "basis": evidence.get("basis") or "legacy_or_unknown",
                    "source": evidence.get("source") or "Origem da data não registrada",
                    "url": evidence.get("url") or job.get("url") or "",
                    "confidence": evidence.get("confidence") if trusted else "unverified",
                }
                first_obs_day = _day(entry["first_observed_at"])
                if (
                    trusted
                    and not prev_trusted
                    and (old is None or day <= old)
                    and not (first_obs_day and first_obs_day < day)
                ):
                    entry["published_at"] = str(stated)
                    entry["publication_evidence"] = new_evidence
                    entry["latest_stated_publication_at"] = str(stated)
                elif not trusted and prev_trusted:
                    entry["publication_evidence"] = previous_evidence
                    entry["latest_stated_publication_at"] = str(
                        entry.get("latest_stated_publication_at") or entry.get("published_at") or stated
                    )
                    new_evidence = previous_evidence
                else:
                    if old and old != day:
                        entry["publication_date_changed"] = True
                    if old is None or day < old:
                        entry["published_at"] = str(stated)
                    entry["latest_stated_publication_at"] = str(stated)
                    entry["publication_evidence"] = new_evidence
                history = entry.setdefault("publication_history", [])
                if not history or history[-1]["evidence"] != new_evidence:
                    history.append({"observed_at": stamp, "evidence": new_evidence})
                effective_confidence = entry["publication_evidence"].get("confidence", "unverified")
                if prev_trusted and not trusted:
                    trusted = True
                    day = _day(entry.get("published_at"))
            else:
                effective_confidence = evidence.get("confidence", "unverified")

            repost = job.get("repost_evidence") or {}
            if (
                isinstance(repost, dict)
                and _day(repost.get("value"))
                and _day(repost["value"]) <= today  # type: ignore[operator]
                and repost.get("basis") == "republication"
                and repost.get("source")
                and repost.get("url")
                and repost.get("confidence") in {"high", "medium"}
            ):
                entry["reposted_at"] = repost["value"]
                entry["repost_evidence"] = repost

            possible_repeat = bool(sig and len(signatures.get(sig, ())) > 1)
            req = entry.get("requisition")
            ambiguous_repeat = possible_repeat and any(
                not req or not postings[other].get("requisition") or postings[other]["requisition"] == req
                for other in signatures[sig]
                if other != key
            )
            historical_hint = _day(entry.get("legacy_first_seen"))
            prior_observation = _day(entry["first_observed_at"])
            legacy_conflict = (
                bool(historical_hint and day and historical_hint < day and not req
                     and evidence.get("basis") != "first_publication")
                if valid
                else False
            )
            conflict = bool(valid and day and (legacy_conflict or (prior_observation and prior_observation < day)))
            changed = bool(entry.get("publication_date_changed"))
            fresh = (
                day.isoformat()
                if trusted and day is not None and not (ambiguous_repeat or conflict or changed or entry.get("reposted_at"))
                else None
            )
            published_day = _day(entry.get("published_at"))
            age = (today - published_day).days if published_day else None
            long_running = age is not None and age >= 45
            first_seen_days = (today - prior_observation).days if prior_observation else 0

            job.update({
                "temporal_key": key,
                "published_at": entry.get("published_at"),
                "updated_at": entry.get("updated_at"),
                "reposted_at": entry.get("reposted_at"),
                "first_observed_at": entry["first_observed_at"],
                "last_checked_at": entry.get("last_checked_at"),
                "check_source": entry.get("check_source", ""),
                "publication_evidence": entry.get("publication_evidence", {}),
                "publication_confidence": effective_confidence if fresh else "unverified",
                "legacy_first_seen": entry.get("legacy_first_seen"),
                "possible_repeat": possible_repeat,
                "publication_date_changed": changed,
                "freshness_date": fresh,
                "freshness_label": (
                    "Publicação informada pela empresa" if fresh else "Data original não verificada"
                ),
                "long_running": long_running,
                "ghost": long_running,
                "republished": False,
                "first_seen": entry["first_observed_at"][:10],
                "first_seen_days": first_seen_days,
            })

        atomic_write_text(
            target,
            json.dumps(state, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        )
