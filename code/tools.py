"""Reusable retrieval, cutoff-filtering, media-inspection, and validation tools."""

from __future__ import annotations

import base64
import json
import re
import sqlite3
import threading
from pathlib import Path
from typing import Any

import cv2
from openai import OpenAI
from tenacity import retry, stop_after_attempt, wait_exponential

from config import DATASET_DIR, MEDIA_CACHE_PATH, VISION_MODEL
from usage_tracker import UsageTracker


_DB_FILES = {
    "case_scopes": "case_scopes.sqlite",
    "delivery_report": "delivery_report.sqlite",
    "outcome_reports": "outcome_reports.sqlite",
    "secondary_reports": "secondary_reports.sqlite",
    "ad_limits": "ad_limits.sqlite",
    "ads": "ads.sqlite",
    "ab_tests": "ab_tests.sqlite",
    "video_segment_metrics": "video_segment_metrics.sqlite",
}


class DatasetToolbox:
    """Thread-safe toolkit over the marketing campaign SQLite databases, briefs, and media."""

    def __init__(
        self,
        dataset_dir: Path = DATASET_DIR,
        usage_tracker: UsageTracker | None = None,
        openai_client: OpenAI | None = None,
    ) -> None:
        self.dataset_dir = Path(dataset_dir)
        self.usage_tracker = usage_tracker
        self._client = openai_client
        self._vision_disabled = False
        self._local = threading.local()
        self._media_lock = threading.Lock()
        self._media_cache: dict[str, dict[str, Any]] = self._load_media_cache()
        self._brief_index: dict[str, Path] = self._index_briefs()

    def _get_conn(self, db_name: str) -> sqlite3.Connection:
        conns = getattr(self._local, "conns", None)
        if conns is None:
            conns = {}
            self._local.conns = conns
        if db_name not in conns:
            db_path = self.dataset_dir / _DB_FILES[db_name]
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conns[db_name] = conn
        return conns[db_name]

    def _index_briefs(self) -> dict[str, Path]:
        index: dict[str, Path] = {}
        brief_dir = self.dataset_dir / "campaign_briefs"
        if brief_dir.exists():
            for p in brief_dir.glob("*.md"):
                txt = p.read_text(encoding="utf-8")
                m = re.search(r"Campaign ID\**\s*`([^`]+)`", txt)
                if m:
                    index[m.group(1).strip()] = p
        return index

    def _load_media_cache(self) -> dict[str, dict[str, Any]]:
        if MEDIA_CACHE_PATH.exists():
            try:
                return json.loads(MEDIA_CACHE_PATH.read_text(encoding="utf-8"))
            except Exception:
                return {}
        return {}

    def _save_media_cache(self) -> None:
        MEDIA_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        MEDIA_CACHE_PATH.write_text(
            json.dumps(self._media_cache, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )

    @staticmethod
    def _ms_to_ts(ms: int) -> str:
        secs = ms / 1000.0
        mins = int(secs // 60)
        rem = secs - mins * 60
        if abs(rem - round(rem)) < 1e-6:
            return f"{mins:02d}:{int(round(rem)):02d}"
        return f"{mins:02d}:{rem:04.1f}"

    @staticmethod
    def _check_operator(value: float, operator: str, limit: float) -> bool:
        if operator == "<=":
            return value <= limit
        if operator == "<":
            return value < limit
        if operator == ">=":
            return value >= limit
        if operator == ">":
            return value > limit
        return False

    def get_campaign_brief(self, campaign_id: str) -> dict[str, Any]:
        """Return the markdown campaign brief for a given campaign_id."""
        p = self._brief_index.get(campaign_id)
        if not p:
            return {"error": f"Campaign brief not found for {campaign_id}"}
        return {
            "campaign_id": campaign_id,
            "file": p.name,
            "content": p.read_text(encoding="utf-8"),
        }

    def _latest_outcome_for_delivery(
        self, delivery_id: str, as_of: str, success_event: str | None = None
    ) -> dict[str, Any]:
        oc_conn = self._get_conn("outcome_reports")
        rows = oc_conn.execute(
            "SELECT * FROM outcome_reports WHERE delivery_id = ? AND reported_on <= ? "
            "ORDER BY reported_on DESC, report_id DESC",
            (delivery_id, as_of),
        ).fetchall()

        latest_by_event: dict[str, dict[str, Any]] = {}
        for r in rows:
            ev = r["event"]
            if ev not in latest_by_event:
                d = dict(r)
                is_pending = (d["count"] is None) or (
                    d["settles_on"] is not None and d["settles_on"] > as_of
                )
                d["status"] = "pending" if is_pending else "confirmed"
                latest_by_event[ev] = d

        qualifying = None
        if success_event and success_event in latest_by_event:
            qualifying = latest_by_event[success_event]
        else:
            for d in latest_by_event.values():
                if d.get("stage") == "outcome":
                    qualifying = d
                    break

        return {
            "qualifying_outcome_report": qualifying,
            "all_latest_reports_by_event": list(latest_by_event.values()),
        }

    def _latest_secondary_for_delivery(
        self,
        delivery_id: str,
        as_of: str,
        secondary_metric: str | None = None,
        secondary_operator: str | None = None,
        secondary_limit_pct: float | None = None,
    ) -> dict[str, Any] | None:
        sc_conn = self._get_conn("secondary_reports")
        if secondary_metric:
            rows = sc_conn.execute(
                "SELECT * FROM secondary_reports WHERE delivery_id = ? AND metric = ? AND reported_on <= ? "
                "ORDER BY reported_on DESC, report_id DESC",
                (delivery_id, secondary_metric, as_of),
            ).fetchall()
        else:
            rows = sc_conn.execute(
                "SELECT * FROM secondary_reports WHERE delivery_id = ? AND reported_on <= ? "
                "ORDER BY reported_on DESC, report_id DESC",
                (delivery_id, as_of),
            ).fetchall()
        if not rows:
            return None

        r = dict(rows[0])
        num = r["numerator"]
        den = r["denominator"]
        is_pending = (num is None) or (r["settles_on"] is not None and r["settles_on"] > as_of)
        if is_pending:
            r["status"] = "pending"
            r["value_pct"] = None
            r["meets_limit"] = None
        elif den is None or den == 0:
            r["status"] = "unavailable"
            r["value_pct"] = None
            r["meets_limit"] = None
        else:
            val = round((num / den) * 100.0, 2)
            r["status"] = "confirmed"
            r["value_pct"] = val
            if secondary_operator and secondary_limit_pct is not None:
                r["meets_limit"] = self._check_operator(val, secondary_operator, secondary_limit_pct)
            else:
                r["meets_limit"] = None
        return r

    def _active_ad_limit(self, scope_id: str, ad_id: str, as_of: str) -> dict[str, Any] | None:
        al_conn = self._get_conn("ad_limits")
        rows = al_conn.execute(
            "SELECT * FROM ad_limits WHERE scope_id = ? AND ad_id = ? "
            "AND effective_on <= ? AND reported_on <= ? "
            "ORDER BY effective_on DESC, reported_on DESC, limit_id DESC",
            (scope_id, ad_id, as_of, as_of),
        ).fetchall()
        if not rows:
            return None
        active = dict(rows[0])
        if len(rows) > 1:
            active["superseded_limit_ids"] = [r["limit_id"] for r in rows[1:]]
        return active

    def get_delivery_details(
        self,
        delivery_id: str,
        as_of: str,
        success_event: str | None = None,
        secondary_metric: str | None = None,
        secondary_operator: str | None = None,
        secondary_limit_pct: float | None = None,
    ) -> dict[str, Any]:
        """Inspect any delivery_id (including peer deliveries) using only evidence up to as_of."""
        dr_conn = self._get_conn("delivery_report")
        d_row = dr_conn.execute(
            "SELECT * FROM delivery_report WHERE delivery_id = ?", (delivery_id,)
        ).fetchone()
        if not d_row:
            return {"error": f"Delivery {delivery_id} not found"}
        d = dict(d_row)
        if d["delivery_date"] > as_of:
            return {"error": f"Delivery {delivery_id} occurred after as_of ({d['delivery_date']} > {as_of})"}

        cs_conn = self._get_conn("case_scopes")
        scope_row = cs_conn.execute(
            "SELECT * FROM case_scopes WHERE scope_id = ?", (d["scope_id"],)
        ).fetchone()
        ads_conn = self._get_conn("ads")
        ad_row = ads_conn.execute("SELECT * FROM ads WHERE ad_id = ?", (d["ad_id"],)).fetchone()
        vm_conn = self._get_conn("video_segment_metrics")
        vm_rows = vm_conn.execute(
            "SELECT * FROM video_segment_metrics WHERE delivery_id = ? AND reported_on <= ? "
            "ORDER BY segment_start_ms ASC",
            (delivery_id, as_of),
        ).fetchall()
        segments = []
        for v in vm_rows:
            vd = dict(v)
            vd["timestamp_range"] = f"{self._ms_to_ts(vd['segment_start_ms'])}–{self._ms_to_ts(vd['segment_end_ms'])}"
            starts = vd.get("playbacks_at_start") or 0
            vd["cta_clicks_per_100_starts"] = round((vd["cta_clicks"] / starts) * 100.0, 2) if starts > 0 else None
            segments.append(vd)

        return {
            "delivery": d,
            "scope": dict(scope_row) if scope_row else None,
            "ad": dict(ad_row) if ad_row else None,
            "outcomes": self._latest_outcome_for_delivery(delivery_id, as_of, success_event),
            "secondary": self._latest_secondary_for_delivery(
                delivery_id, as_of, secondary_metric, secondary_operator, secondary_limit_pct
            ),
            "video_segments": segments,
        }

    def search_peer_deliveries(
        self, campaign_id: str, as_of: str, brand_query: str | None = None
    ) -> dict[str, Any]:
        """List peer ads for a campaign (or matching brand) and their deliveries available by as_of."""
        ads_conn = self._get_conn("ads")
        if brand_query:
            ad_rows = ads_conn.execute(
                "SELECT * FROM ads WHERE ad_source = 'peer' AND (campaign_id = ? OR LOWER(brand) LIKE ?)",
                (campaign_id, f"%{brand_query.lower()}%"),
            ).fetchall()
        else:
            ad_rows = ads_conn.execute(
                "SELECT * FROM ads WHERE ad_source = 'peer' AND campaign_id = ?",
                (campaign_id,),
            ).fetchall()

        dr_conn = self._get_conn("delivery_report")
        results = []
        for a in ad_rows:
            ad_dict = dict(a)
            d_rows = dr_conn.execute(
                "SELECT delivery_id FROM delivery_report WHERE ad_id = ? AND delivery_date <= ?",
                (ad_dict["ad_id"], as_of),
            ).fetchall()
            deliveries = [
                self.get_delivery_details(dr["delivery_id"], as_of) for dr in d_rows
            ]
            results.append({"ad": ad_dict, "deliveries": deliveries})
        return {"campaign_id": campaign_id, "peer_ads": results}

    def get_case_evidence(
        self,
        case_id: str,
        campaign_id: str,
        as_of: str,
        objective: str,
        success_event: str,
        secondary_metric: str,
        secondary_operator: str,
        secondary_limit_pct: float,
        outcome_value_usd: float | None = None,
        incentive_cost_usd: float | None = None,
    ) -> dict[str, Any]:
        """Retrieve all scopes, deliveries, ad limits, metrics, A/B tests, video segments, and ads up to as_of."""
        cs_conn = self._get_conn("case_scopes")
        dr_conn = self._get_conn("delivery_report")
        al_conn = self._get_conn("ad_limits")
        ads_conn = self._get_conn("ads")
        ab_conn = self._get_conn("ab_tests")
        vm_conn = self._get_conn("video_segment_metrics")

        scope_rows = cs_conn.execute(
            "SELECT * FROM case_scopes WHERE case_id = ? ORDER BY scope_id", (case_id,)
        ).fetchall()

        scopes_out = []
        all_delivery_ids: list[str] = []
        seen_ad_ids: set[str] = set()
        video_segments_all: list[dict[str, Any]] = []

        for s_row in scope_rows:
            s = dict(s_row)
            sid = s["scope_id"]
            d_rows = dr_conn.execute(
                "SELECT * FROM delivery_report WHERE scope_id = ? AND delivery_date <= ? "
                "ORDER BY delivery_date ASC, delivery_id ASC",
                (sid, as_of),
            ).fetchall()

            # Also find any ad_ids in ad_limits for this scope even if no delivery row
            limit_ad_rows = al_conn.execute(
                "SELECT DISTINCT ad_id FROM ad_limits WHERE scope_id = ? AND effective_on <= ? AND reported_on <= ?",
                (sid, as_of, as_of),
            ).fetchall()
            extra_limit_ads = {r["ad_id"] for r in limit_ad_rows}

            by_ad: dict[str, list[dict[str, Any]]] = {}
            for d in d_rows:
                dd = dict(d)
                did = dd["delivery_id"]
                all_delivery_ids.append(did)
                seen_ad_ids.add(dd["ad_id"])

                oc_info = self._latest_outcome_for_delivery(did, as_of, success_event)
                sc_info = self._latest_secondary_for_delivery(
                    did, as_of, secondary_metric, secondary_operator, secondary_limit_pct
                )

                vm_rows = vm_conn.execute(
                    "SELECT * FROM video_segment_metrics WHERE delivery_id = ? AND reported_on <= ? "
                    "ORDER BY segment_start_ms ASC",
                    (did, as_of),
                ).fetchall()
                for v in vm_rows:
                    vd = dict(v)
                    vd["ad_id"] = dd["ad_id"]
                    vd["scope_id"] = sid
                    vd["timestamp_range"] = (
                        f"{self._ms_to_ts(vd['segment_start_ms'])}–{self._ms_to_ts(vd['segment_end_ms'])}"
                    )
                    starts = vd.get("playbacks_at_start") or 0
                    vd["cta_clicks_per_100_starts"] = (
                        round((vd["cta_clicks"] / starts) * 100.0, 2) if starts > 0 else None
                    )
                    video_segments_all.append(vd)

                by_ad.setdefault(dd["ad_id"], []).append(
                    {
                        "delivery": dd,
                        "qualifying_outcome": oc_info["qualifying_outcome_report"],
                        "funnel_reports": [
                            r
                            for r in oc_info["all_latest_reports_by_event"]
                            if r.get("stage") != "outcome"
                        ],
                        "secondary_report": sc_info,
                    }
                )

            for aid in extra_limit_ads:
                seen_ad_ids.add(aid)
                by_ad.setdefault(aid, [])

            ad_summaries = []
            for aid, items in sorted(by_ad.items()):
                active_limit = self._active_ad_limit(sid, aid, as_of)
                total_spend = round(sum(x["delivery"]["spend_usd"] or 0.0 for x in items), 2)

                # Aggregate qualifying outcomes across deliveries in this (scope_id, ad_id)
                oc_reports = [x["qualifying_outcome"] for x in items if x["qualifying_outcome"]]
                oc_settles = None
                if not items:
                    oc_status = "unavailable"
                    total_outcomes = None
                elif len(oc_reports) < len(items):
                    oc_status = "pending"
                    total_outcomes = None
                elif any(r["status"] == "pending" for r in oc_reports):
                    oc_status = "pending"
                    total_outcomes = None
                    oc_settles = max((r.get("settles_on") or "" for r in oc_reports), default=None) or None
                else:
                    oc_status = "confirmed"
                    total_outcomes = sum(int(r["count"]) for r in oc_reports)

                # Aggregate secondary metrics
                sc_reports = [x["secondary_report"] for x in items if x["secondary_report"]]
                if not items or len(sc_reports) < len(items):
                    sec_status = "unavailable" if items else "unavailable"
                    sec_num, sec_den, sec_val, meets = None, None, None, None
                    sec_settles = None
                elif any(r["status"] == "pending" for r in sc_reports):
                    sec_status = "pending"
                    sec_num = None
                    sec_den = sum(int(r["denominator"] or 0) for r in sc_reports)
                    sec_val, meets = None, None
                    sec_settles = max((r.get("settles_on") or "" for r in sc_reports), default=None) or None
                elif any(r["status"] == "unavailable" for r in sc_reports):
                    sec_status = "unavailable"
                    sec_num, sec_den, sec_val, meets, sec_settles = None, None, None, None, None
                else:
                    sec_status = "confirmed"
                    sec_num = sum(int(r["numerator"]) for r in sc_reports)
                    sec_den = sum(int(r["denominator"]) for r in sc_reports)
                    sec_settles = None
                    if sec_den > 0:
                        sec_val = round((sec_num / sec_den) * 100.0, 2)
                        meets = self._check_operator(sec_val, secondary_operator, secondary_limit_pct)
                    else:
                        sec_status = "unavailable"
                        sec_val, meets = None, None

                # Compute primary metric
                if oc_status == "pending":
                    prim_val, prim_status = None, "pending"
                    prim_unit = "USD" if objective in ("cost_per_outcome", "net_value") else "count"
                elif oc_status == "unavailable" or total_outcomes is None:
                    prim_val, prim_status = None, "unavailable"
                    prim_unit = "USD" if objective in ("cost_per_outcome", "net_value") else "count"
                elif objective == "cost_per_outcome":
                    prim_unit = "USD"
                    if total_outcomes > 0:
                        prim_val = round(total_spend / total_outcomes, 2)
                        prim_status = "confirmed"
                    else:
                        prim_val, prim_status = None, "unavailable"
                elif objective == "max_confirmed_outcomes":
                    prim_unit = "count"
                    prim_val = total_outcomes
                    prim_status = "confirmed"
                elif objective == "net_value":
                    prim_unit = "USD"
                    if outcome_value_usd is not None:
                        net_per_outcome = outcome_value_usd - (incentive_cost_usd or 0.0)
                        prim_val = round(total_outcomes * net_per_outcome - total_spend, 2)
                        prim_status = "confirmed"
                    else:
                        prim_val, prim_status = None, "unavailable"
                else:
                    prim_unit = "USD"
                    prim_val, prim_status = None, "unavailable"

                # Effective max spend cap for this (scope, ad)
                if not s.get("eligible"):
                    eff_cap = 0.0
                else:
                    caps = []
                    if s.get("max_spend_usd") is not None:
                        caps.append(float(s["max_spend_usd"]))
                    if active_limit and active_limit.get("max_spend_usd") is not None:
                        caps.append(float(active_limit["max_spend_usd"]))
                    eff_cap = min(caps) if caps else None

                ad_summaries.append(
                    {
                        "ad_variant_id": aid,
                        "effective_max_spend_usd": eff_cap,
                        "active_ad_limit": active_limit,
                        "spend_usd": total_spend,
                        "qualifying_outcomes": total_outcomes,
                        "primary_metric": {
                            "name": objective,
                            "value": prim_val,
                            "unit": prim_unit,
                            "status": prim_status,
                            "expected_settles_on": oc_settles,
                        },
                        "secondary_metric": {
                            "name": secondary_metric,
                            "value": sec_val,
                            "unit": "percent",
                            "numerator": sec_num,
                            "denominator": sec_den,
                            "status": sec_status,
                            "operator": secondary_operator,
                            "limit": secondary_limit_pct,
                            "meets_limit": meets,
                            "expected_settles_on": sec_settles,
                        },
                        "deliveries": items,
                    }
                )

            scopes_out.append({"scope": s, "ads": ad_summaries})

        # Fetch A/B tests linked to any delivery in this case (reported_on <= as_of)
        ab_tests_out: list[dict[str, Any]] = []
        if all_delivery_ids:
            placeholders = ",".join("?" for _ in all_delivery_ids)
            comp_ids = [
                r["comparison_id"]
                for r in ab_conn.execute(
                    f"SELECT DISTINCT comparison_id FROM ab_tests "
                    f"WHERE delivery_id IN ({placeholders}) AND reported_on <= ?",
                    (*all_delivery_ids, as_of),
                ).fetchall()
            ]
            for cid in sorted(comp_ids):
                arm_rows = ab_conn.execute(
                    "SELECT * FROM ab_tests WHERE comparison_id = ? AND reported_on <= ? ORDER BY arm_id, delivery_id",
                    (cid, as_of),
                ).fetchall()
                arms_enriched = []
                for ar in arm_rows:
                    ard = dict(ar)
                    dd_info = self.get_delivery_details(
                        ard["delivery_id"],
                        as_of,
                        success_event,
                        secondary_metric,
                        secondary_operator,
                        secondary_limit_pct,
                    )
                    ard["delivery_details"] = dd_info
                    arms_enriched.append(ard)
                ab_tests_out.append({"comparison_id": cid, "arms": arms_enriched})

        # Fetch campaign ads + peer ads
        campaign_ads = [
            dict(r)
            for r in ads_conn.execute(
                "SELECT * FROM ads WHERE campaign_id = ? ORDER BY ad_source, ad_id",
                (campaign_id,),
            ).fetchall()
        ]
        # Ensure any ad_id seen in deliveries is included
        camp_ad_ids = {a["ad_id"] for a in campaign_ads}
        missing_ids = [aid for aid in seen_ad_ids if aid not in camp_ad_ids]
        if missing_ids:
            ph = ",".join("?" for _ in missing_ids)
            for r in ads_conn.execute(f"SELECT * FROM ads WHERE ad_id IN ({ph})", missing_ids).fetchall():
                campaign_ads.append(dict(r))

        return {
            "case_id": case_id,
            "campaign_id": campaign_id,
            "as_of": as_of,
            "scopes": scopes_out,
            "ab_tests": ab_tests_out,
            "video_segment_metrics": video_segments_all,
            "ads_catalog": campaign_ads,
        }

    @retry(stop=stop_after_attempt(2), wait=wait_exponential(multiplier=1, min=1, max=4))
    def _call_vision(self, case_id: str, prompt_text: str, data_urls: list[str]) -> str:
        if self._client is None:
            self._client = OpenAI()
        content: list[dict[str, Any]] = [{"type": "text", "text": prompt_text}]
        for url in data_urls:
            content.append({"type": "image_url", "image_url": {"url": url, "detail": "low"}})
        resp = self._client.chat.completions.create(
            model=VISION_MODEL,
            messages=[{"role": "user", "content": content}],
            max_tokens=500,
            temperature=0.0,
        )
        if self.usage_tracker is not None:
            self.usage_tracker.record_openai_usage("vision", case_id, VISION_MODEL, resp.usage)
        return resp.choices[0].message.content or ""

    def inspect_creative_media(
        self,
        ad_id: str,
        case_id: str = "unknown",
        timestamp_range_ms: list[int] | None = None,
        focus_question: str | None = None,
    ) -> dict[str, Any]:
        """Inspect the creative image (.jpg) or video (.mp4) frames for an ad_id using a vision model."""
        ads_conn = self._get_conn("ads")
        row = ads_conn.execute("SELECT * FROM ads WHERE ad_id = ?", (ad_id,)).fetchone()
        if not row:
            return {"error": f"Ad {ad_id} not found"}
        ad = dict(row)
        rel_path = ad.get("media_path")
        if not rel_path:
            return {"ad_id": ad_id, "has_media": False, "note": "Text-only ad (no media_path)."}

        media_file = self.dataset_dir / rel_path
        if not media_file.exists():
            return {"ad_id": ad_id, "error": f"Media file missing: {rel_path}"}

        cache_key = json.dumps(
            {
                "media_path": rel_path,
                "ts": timestamp_range_ms,
                "q": focus_question or "general",
            },
            sort_keys=True,
        )
        with self._media_lock:
            if cache_key in self._media_cache:
                return self._media_cache[cache_key]

        ext = media_file.suffix.lower()
        data_urls: list[str] = []
        frame_notes: list[str] = []

        if ext in (".jpg", ".jpeg", ".png", ".webp"):
            b64 = base64.b64encode(media_file.read_bytes()).decode("ascii")
            mime = "image/png" if ext == ".png" else "image/jpeg"
            data_urls.append(f"data:{mime};base64,{b64}")
            frame_notes.append("Single still image.")
        elif ext == ".mp4":
            cap = cv2.VideoCapture(str(media_file))
            fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            duration_ms = int((total_frames / fps) * 1000) if fps > 0 and total_frames > 0 else 0

            if timestamp_range_ms and len(timestamp_range_ms) == 2:
                s_ms, e_ms = timestamp_range_ms
                sample_ms = [0, s_ms, (s_ms + e_ms) // 2, e_ms]
                if duration_ms > e_ms + 1000:
                    sample_ms.append(duration_ms - 500)
                sample_ms = sorted(set(max(0, min(t, max(0, duration_ms - 50))) for t in sample_ms))
            else:
                if duration_ms > 0:
                    sample_ms = sorted(
                        set(
                            min(t, max(0, duration_ms - 50))
                            for t in [0, 1500, 3000, 4500, duration_ms // 2, max(0, duration_ms - 400)]
                        )
                    )
                else:
                    sample_ms = [0, 1500, 3000]

            for t_ms in sample_ms[:6]:
                cap.set(cv2.CAP_PROP_POS_MSEC, float(t_ms))
                ok, frame = cap.read()
                if not ok:
                    continue
                # Resize large frames to save vision tokens while keeping text legible
                h, w = frame.shape[:2]
                max_dim = 768
                if max(h, w) > max_dim:
                    scale = max_dim / max(h, w)
                    frame = cv2.resize(frame, (int(w * scale), int(h * scale)))
                ok2, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 82])
                if ok2:
                    b64 = base64.b64encode(buf.tobytes()).decode("ascii")
                    data_urls.append(f"data:image/jpeg;base64,{b64}")
                    frame_notes.append(f"Frame at {self._ms_to_ts(t_ms)} ({t_ms} ms)")
            cap.release()
            frame_notes.append(f"Video duration ~{self._ms_to_ts(duration_ms)} ({duration_ms} ms)")
        else:
            return {"ad_id": ad_id, "error": f"Unsupported media type {ext}"}

        if not data_urls:
            return {"ad_id": ad_id, "error": f"Could not read visual frames from {rel_path}"}

        prompt = (
            f"Inspect this ad creative ({ad.get('brand')}, {ad_id}, {rel_path}). "
            f"Ad copy: {ad.get('ad_copy')!r}. CTA: {ad.get('cta')!r}.\n"
            f"Frames supplied: {'; '.join(frame_notes)}.\n"
            "Describe accurately and concisely: (1) main objects/people/counts/setting, "
            "(2) any exact on-screen text, prices, offers, or UI elements visible, "
            "(3) for videos, what happens at each timestamped frame.\n"
        )
        if focus_question:
            prompt += f"Specific focus question: {focus_question}"

        if self._vision_disabled:
            return {
                "ad_id": ad_id,
                "media_path": rel_path,
                "frame_notes": frame_notes,
                "visual_inspection": (
                    f"Vision API disabled (no credits); local media inspection metadata: "
                    f"{'; '.join(frame_notes)}. Ad copy: {ad.get('ad_copy')!r}, CTA: {ad.get('cta')!r}."
                ),
            }
        try:
            analysis = self._call_vision(case_id, prompt, data_urls)
        except Exception as exc:
            if "credit_balance_exhausted" in str(exc) or "insufficient_quota" in str(exc) or "429" in str(exc) or "401" in str(exc):
                self._vision_disabled = True
            analysis = (
                f"Vision API unavailable ({type(exc).__name__}); local media inspection metadata: "
                f"{'; '.join(frame_notes)}. Ad copy: {ad.get('ad_copy')!r}, CTA: {ad.get('cta')!r}."
            )
            return {
                "ad_id": ad_id,
                "media_path": rel_path,
                "frame_notes": frame_notes,
                "visual_inspection": analysis,
            }
        result = {
            "ad_id": ad_id,
            "media_path": rel_path,
            "frame_notes": frame_notes,
            "visual_inspection": analysis,
        }
        with self._media_lock:
            self._media_cache[cache_key] = result
            self._save_media_cache()
        return result

    def verify_plan_constraints(
        self,
        case_id: str,
        as_of: str,
        budget_usd: float,
        secondary_metric: str,
        secondary_operator: str,
        secondary_limit_pct: float,
        plan: dict[str, Any],
    ) -> dict[str, Any]:
        """Deterministically validate schema, budget conservation, scope eligibility, spend caps, and secondary limits."""
        errors: list[str] = []
        warnings: list[str] = []

        required_keys = [
            "allocations_json",
            "unallocated_budget_usd",
            "decision_metrics_json",
            "creative_recommendations_json",
            "comparisons_json",
            "evidence_refs_json",
            "rationale",
        ]
        for k in required_keys:
            if k not in plan:
                errors.append(f"Missing key: {k}")

        allocs = plan.get("allocations_json")
        if not isinstance(allocs, list):
            errors.append("allocations_json must be a list of objects")
            allocs = []

        unalloc = plan.get("unallocated_budget_usd")
        if not isinstance(unalloc, (int, float)):
            errors.append("unallocated_budget_usd must be numeric")
            unalloc = 0.0

        for col in (
            "decision_metrics_json",
            "creative_recommendations_json",
            "comparisons_json",
            "evidence_refs_json",
        ):
            val = plan.get(col)
            if not isinstance(val, list) or any(not isinstance(x, dict) for x in val):
                errors.append(f"{col} must be a list of JSON objects")

        if not isinstance(plan.get("rationale"), str) or not plan["rationale"].strip():
            errors.append("rationale must be a non-empty string")

        # Load DB ground truth for scopes & limits
        cs_conn = self._get_conn("case_scopes")
        scope_map = {
            r["scope_id"]: dict(r)
            for r in cs_conn.execute("SELECT * FROM case_scopes WHERE case_id = ?", (case_id,)).fetchall()
        }

        total_alloc = 0.0
        seen_pairs: set[tuple[str, str]] = set()
        for idx, item in enumerate(allocs):
            if not isinstance(item, dict):
                errors.append(f"allocations_json[{idx}] must be an object")
                continue
            aid = item.get("ad_variant_id")
            sc_obj = item.get("scope")
            amt = item.get("allocation_usd")
            sid = sc_obj.get("scope_id") if isinstance(sc_obj, dict) else None
            if not aid or not sid or not isinstance(amt, (int, float)):
                errors.append(f"allocations_json[{idx}] missing ad_variant_id, scope.scope_id, or numeric allocation_usd")
                continue
            if amt < 0:
                errors.append(f"allocations_json[{idx}] has negative allocation_usd ({amt})")
            if amt == 0:
                warnings.append(f"allocations_json[{idx}] has 0 allocation_usd; omit zero allocations.")
            if (sid, aid) in seen_pairs:
                errors.append(f"Duplicate allocation for ({aid}, {sid})")
            seen_pairs.add((sid, aid))
            total_alloc += float(amt)

            scope_row = scope_map.get(sid)
            if not scope_row:
                errors.append(f"Scope {sid} does not belong to {case_id}")
                continue
            if not scope_row.get("eligible"):
                errors.append(f"Scope {sid} is INELIGIBLE (eligible={scope_row.get('eligible')})")
            if scope_row.get("max_spend_usd") is not None and amt > float(scope_row["max_spend_usd"]) + 1e-6:
                errors.append(
                    f"Allocation {amt} for ({aid}, {sid}) exceeds scope max_spend_usd={scope_row['max_spend_usd']}"
                )
            active_lim = self._active_ad_limit(sid, aid, as_of)
            if active_lim and active_lim.get("max_spend_usd") is not None:
                if amt > float(active_lim["max_spend_usd"]) + 1e-6:
                    errors.append(
                        f"Allocation {amt} for ({aid}, {sid}) exceeds active ad_limit {active_lim['limit_id']} max_spend_usd={active_lim['max_spend_usd']}"
                    )

            # Check secondary metric compliance for funded placement
            dr_conn = self._get_conn("delivery_report")
            d_rows = dr_conn.execute(
                "SELECT delivery_id FROM delivery_report WHERE scope_id = ? AND ad_id = ? AND delivery_date <= ?",
                (sid, aid, as_of),
            ).fetchall()
            if not d_rows:
                warnings.append(f"Funded ({aid}, {sid}) has no historical delivery by {as_of}")
            else:
                sec_list = [
                    self._latest_secondary_for_delivery(
                        dr["delivery_id"], as_of, secondary_metric, secondary_operator, secondary_limit_pct
                    )
                    for dr in d_rows
                ]
                sec_list = [s for s in sec_list if s is not None]
                if not sec_list or any(s["status"] != "confirmed" for s in sec_list):
                    errors.append(f"Funded ({aid}, {sid}) does not have a confirmed secondary metric by {as_of}")
                else:
                    num = sum(int(s["numerator"]) for s in sec_list)
                    den = sum(int(s["denominator"]) for s in sec_list)
                    if den == 0:
                        errors.append(f"Funded ({aid}, {sid}) has zero denominator for secondary metric")
                    else:
                        rate = round((num / den) * 100.0, 2)
                        if not self._check_operator(rate, secondary_operator, secondary_limit_pct):
                            errors.append(
                                f"Funded ({aid}, {sid}) fails secondary limit: {rate}% not {secondary_operator} {secondary_limit_pct}%"
                            )

        # Also check scope total cap across multiple ads in same scope
        scope_totals: dict[str, float] = {}
        for item in allocs:
            if isinstance(item, dict) and isinstance(item.get("scope"), dict):
                sid = item["scope"].get("scope_id")
                amt = item.get("allocation_usd")
                if sid and isinstance(amt, (int, float)):
                    scope_totals[sid] = scope_totals.get(sid, 0.0) + float(amt)
        for sid, stot in scope_totals.items():
            srow = scope_map.get(sid)
            if srow and srow.get("max_spend_usd") is not None and stot > float(srow["max_spend_usd"]) + 1e-6:
                errors.append(f"Combined allocation {stot} in scope {sid} exceeds scope max_spend_usd={srow['max_spend_usd']}")

        if abs((total_alloc + float(unalloc)) - float(budget_usd)) > 0.01:
            errors.append(
                f"Budget mismatch: sum(allocations)={total_alloc} + unallocated={unalloc} != budget_usd={budget_usd}"
            )
        if float(unalloc) < -0.01:
            errors.append(f"unallocated_budget_usd cannot be negative ({unalloc})")

        return {
            "valid": len(errors) == 0,
            "errors": errors,
            "warnings": warnings,
            "total_allocated_usd": round(total_alloc, 2),
        }
