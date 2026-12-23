"""v10 — Entraîneur de raisonnement scientifique.

The answers stay on the server: GET returns the items without their solution, POST /check grades one
answer and only then returns the correction (feedback for every choice, statement or step). Progress
is kept in the existing StudyEvent table (kind "reasoning_ok" / "reasoning_ko", ref_id = item id):
no new table, no migration.
"""
import hashlib
import random

from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models import Chapter, StudyEvent
from ..security import current_user, login_required
from ..seed.reasoning import ITEMS, SKILLS
from ..services import points

bp = Blueprint("reasoning", __name__, url_prefix="/api/reasoning")
BY_ID = {i["id"]: i for i in ITEMS}
KINDS = ("reasoning_ok", "reasoning_ko")


def _token(item_id: int, text: str) -> str:
    return hashlib.sha256(f"{item_id}:{text}".encode()).hexdigest()[:10]


def _public(item: dict, chapters: dict) -> dict:
    """The item as the student sees it before answering (no solution, order shuffled when needed)."""
    out = {k: item[k] for k in ("id", "skill", "type", "title", "prompt") if k in item}
    out["context"] = item.get("context", "")
    out["chart"] = item.get("chart")
    out["chapter"] = chapters.get(item.get("chapter"))
    if item["type"] == "classify":
        out["categories"] = item["categories"]
        out["statements"] = [s[0] for s in item["statements"]]
    elif item["type"] == "choice":
        out["options"] = [o[0] for o in item["options"]]
    elif item["type"] == "numeric":
        out["unit"] = item.get("unit", "")
    elif item["type"] == "order":
        rows = [{"id": _token(item["id"], t), "text": t} for t in item["items"]]
        rng = random.Random(item["id"])          # stable shuffle, never the correct order
        while len(rows) > 1 and [r["text"] for r in rows] == item["items"]:
            rng.shuffle(rows)
        out["items"] = rows
    return out


def _progress(user) -> dict:
    if not user:
        return {}
    rows = (db.session.query(StudyEvent.ref_id, StudyEvent.kind, func.count())
            .filter(StudyEvent.user_id == user.id, StudyEvent.kind.in_(KINDS))
            .group_by(StudyEvent.ref_id, StudyEvent.kind).all())
    prog = {}
    for ref, kind, n in rows:
        p = prog.setdefault(ref, {"ok": 0, "ko": 0})
        p["ok" if kind == "reasoning_ok" else "ko"] += n
    return prog


@bp.get("")
@login_required
def list_items():
    skill = request.args.get("skill")
    chapters = {c.slug: {"id": c.id, "title": c.title} for c in Chapter.query.filter(Chapter.slug.isnot(None)).all()}
    prog = _progress(current_user())
    skills = []
    for sid, title, hint, icon in SKILLS:
        ids = [i["id"] for i in ITEMS if i["skill"] == sid]
        skills.append({"id": sid, "title": title, "hint": hint, "icon": icon, "total": len(ids),
                       "mastered": sum(1 for i in ids if prog.get(i, {}).get("ok"))})
    items = [_public(i, chapters) | {"status": ("ok" if prog.get(i["id"], {}).get("ok") else
                                                 "ko" if prog.get(i["id"]) else "new")}
             for i in ITEMS if not skill or i["skill"] == skill]
    return jsonify(skills=skills, items=items)


def _grade(item: dict, answer):
    t = item["type"]
    if t == "choice":
        try:
            pick = int(answer)
        except (TypeError, ValueError):
            return None
        if not 0 <= pick < len(item["options"]):
            return None
        return {"correct": bool(item["options"][pick][1]),
                "options": [{"text": o[0], "correct": bool(o[1]), "why": o[2]} for o in item["options"]]}
    if t == "classify":
        if not isinstance(answer, list) or len(answer) != len(item["statements"]):
            return None
        parts = []
        for s, a in zip(item["statements"], answer):
            parts.append({"text": s[0], "expected": item["categories"][s[1]], "correct": a == s[1], "why": s[2]})
        good = sum(p["correct"] for p in parts)
        return {"correct": good == len(parts), "score": good, "total": len(parts), "parts": parts}
    if t == "numeric":
        try:
            value = float(str(answer).replace(",", ".").replace(" ", ""))
        except (TypeError, ValueError):
            return None
        ok = abs(value - item["answer"]) <= item.get("tolerance", 0) + 1e-9
        return {"correct": ok, "expected": item["answer"], "unit": item.get("unit", ""), "steps": item.get("steps", [])}
    if t == "order":
        expected = [_token(item["id"], x) for x in item["items"]]
        if not isinstance(answer, list) or sorted(map(str, answer)) != sorted(expected):
            return None
        well_placed = sum(a == e for a, e in zip(answer, expected))
        return {"correct": answer == expected, "score": well_placed, "total": len(expected), "order": item["items"]}
    return None


@bp.post("/<int:item_id>/check")
@login_required
def check(item_id):
    item = BY_ID.get(item_id)
    if not item:
        return jsonify(error="Exercice introuvable."), 404
    result = _grade(item, (request.get_json(silent=True) or {}).get("answer"))
    if result is None:
        return jsonify(error="Réponse incomplète ou invalide."), 400
    user = current_user()
    earned = 0
    if user:   # always true (login_required); kept explicit for readability
        db.session.add(StudyEvent(user_id=user.id, kind="reasoning_ok" if result["correct"] else "reasoning_ko", ref_id=item_id))
        db.session.flush()
        if result["correct"] and points.award(user, "reasoning", f"reasoning:{item_id}", ref=item["title"]):
            earned = points.RULES["reasoning"][0]
        db.session.commit()
    return jsonify(result | {"points": earned})
