"""v13 Moroccan 2BAC philosophy tutor (Arabic first) and its administration.

Student side (/api/philo/...):
  detect       → question type + methodology (rule-based, no AI needed)
  methods      → the methodology templates (admin-editable)
  generate     → structured answer in the chosen mode, following the methodology (AI)
  correct      → feedback per rubric criterion + PROPOSED mark (AI, never an official grade)
  practice     → introduction practice (AI feedback) and thesis identification on teacher texts
  philosophers / concepts / map / compare → reference data and interactive learning
Admin side (/api/admin/philo/...): CRUD for methods, philosophers, concepts, rubrics, texts.

Accuracy rules are enforced in the prompts (no invented quotation, positions only from the database
or clearly marked « à vérifier », the author's position kept apart from the AI's interpretation)
and by the data model (quotations exist only as teacher-entered PhiloText with a source).
"""
import json

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import (ContentRevision, Philosopher, PhiloAttempt, PhiloConcept, PhiloMethod, PhiloRubric, PhiloText,
                      split_csv)
from ..security import audit, current_user, login_required, permission_required
from ..services import ai_control
from ..services import philo as ph

bp = Blueprint("philo", __name__, url_prefix="/api")

DISCLAIMER = ("العلامة المقترحة تقدير آلي تكويني، وليست علامة رسمية ولا تعوض تصحيح الأستاذ. "
              "La note proposée est indicative : elle ne remplace pas la correction d’un professeur.")


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _json():
    return request.get_json(silent=True) or {}


def _text(data, key, limit=12000):
    return str(data.get(key) or "").strip()[:limit]


# =========================================================================== reference data (students)
@bp.get("/philo/methods")
def methods():
    return jsonify(methods=[m.to_dict() for m in PhiloMethod.query.filter_by(enabled=True).order_by(PhiloMethod.id)],
                   types=ph.TYPE_LABELS, modes=ph.MODES)


@bp.post("/philo/detect")
def detect():
    text = _text(_json(), "text")
    if len(text) < 5:
        return _bad("أدخل نص السؤال أو القولة أو النص.")
    result = ph.detect(text, ph.method_cues())
    m = ph.method_for(result["type"])
    return jsonify(detection=result, method=m.to_dict() if m else None,
                   concepts=[c.to_dict() for c in ph.concepts_in(text)],
                   philosophers=[{"id": p.id, "name_ar": p.name_ar, "name_fr": p.name_fr, "reviewed": p.reviewed}
                                 for p in ph.relevant_philosophers(text, 8)])


@bp.get("/philo/philosophers")
def philosophers():
    rows = Philosopher.query.filter_by(published=True).order_by(Philosopher.name_ar).all()
    return jsonify(philosophers=[p.to_dict() for p in rows])


@bp.get("/philo/concepts")
def concepts():
    q = (request.args.get("q") or "").strip()
    rows = PhiloConcept.query.order_by(PhiloConcept.module_ar, PhiloConcept.term_ar).all()
    if q:
        n = ph.norm(q)
        rows = [c for c in rows if n in ph.norm(f"{c.term_ar} {c.term_fr} {c.definition_ar} {c.definition_fr}")]
    return jsonify(concepts=[c.to_dict() for c in rows])


@bp.get("/philo/map")
def concept_map():
    """Nodes/edges for the interactive map: modules → concepts → philosophers (from the database)."""
    nodes, edges, seen = [], [], set()

    def node(nid, label, kind, extra=None):
        if nid not in seen:
            seen.add(nid)
            nodes.append({"id": nid, "label": label, "kind": kind, **(extra or {})})
    for c in PhiloConcept.query.all():
        if c.module_ar and c.module_ar != "منهجية":
            node(f"m:{c.module_ar}", c.module_ar, "module")
            node(f"c:{c.term_ar}", c.term_ar, "concept", {"fr": c.term_fr, "definition": c.definition_ar})
            edges.append({"from": f"m:{c.module_ar}", "to": f"c:{c.term_ar}"})
    for p in Philosopher.query.filter_by(published=True):
        for pos in json.loads(p.positions_json or "[]"):
            concept = pos.get("concept", "")
            if not concept:
                continue
            if f"c:{concept}" not in seen:
                node(f"c:{concept}", concept, "concept", {"module": pos.get("module_ar", "")})
                if pos.get("module_ar"):
                    node(f"m:{pos['module_ar']}", pos["module_ar"], "module")
                    edges.append({"from": f"m:{pos['module_ar']}", "to": f"c:{concept}"})
            node(f"p:{p.id}", p.name_ar, "philosopher", {"fr": p.name_fr, "reviewed": p.reviewed})
            edges.append({"from": f"c:{concept}", "to": f"p:{p.id}", "label": pos.get("position_ar", "")})
    return jsonify(nodes=nodes, edges=edges)


@bp.get("/philo/compare")
def compare():
    ids = [int(x) for x in (request.args.get("ids") or "").split(",") if x.isdigit()][:4]
    rows = Philosopher.query.filter(Philosopher.id.in_(ids or [0]), Philosopher.published.is_(True)).all()
    by_concept = {}
    for p in rows:
        for pos in json.loads(p.positions_json or "[]"):
            by_concept.setdefault(pos.get("concept", "—"), {})[p.id] = pos.get("position_ar", "")
    return jsonify(philosophers=[p.to_dict() for p in rows],
                   concepts=[{"concept": k, "positions": v} for k, v in sorted(by_concept.items())])


@bp.get("/philo/texts")
def texts():
    q = PhiloText.query.filter_by(published=True)
    if (k := request.args.get("kind")) in ("text", "quote"):
        q = q.filter_by(kind=k)
    return jsonify(texts=[t.to_dict(with_answer=False) for t in q.order_by(PhiloText.created_at.desc()).limit(200)])


@bp.get("/philo/rubric")
def rubric():
    r = ph.default_rubric(request.args.get("type"))
    return jsonify(rubric=r.to_dict() if r else None, disclaimer=DISCLAIMER)


# =========================================================================== AI: generate, correct, practice
def _system(qtype: str | None) -> str:
    parts = [ai_control.prompt("philo_system")]
    m = ph.method_for(qtype) if qtype else None
    if m and m.ai_instructions:
        parts.append("تعليمات الأستاذ لهذه المنهجية: " + m.ai_instructions)
    extra = ai_control.system_addendum("philo")
    if extra:
        parts.append(extra)
    return "\n\n".join(parts)


def _method_block(qtype: str) -> str:
    m = ph.method_for(qtype)
    if not m:
        return ""
    steps = json.loads(m.steps_json or "[]")
    return f"المنهجية المعتمدة: {m.name_ar}\n" + "\n".join(
        f"{i + 1}. {s.get('title_ar')}: {s.get('guidance_ar', '')}" for i, s in enumerate(steps))


MODE_TYPES = {"text_analysis": "text", "quote_analysis": "quote", "question": "problematic"}


@bp.post("/philo/generate")
@login_required
def generate():
    me = current_user()
    data = _json()
    text = _text(data, "text", 8000)
    mode = data.get("mode") if data.get("mode") in ph.MODES else "full"
    if len(text) < 5:
        return _bad("أدخل الموضوع (سؤال، قولة أو نص).")
    if (blocked := ai_control.quota_error(me, "philo_tutor")):
        return _bad(blocked, 429 if "Limite" in blocked else 503)
    detection = ph.detect(text, ph.method_cues())
    qtype = data.get("question_type") if data.get("question_type") in ph.TYPE_LABELS else MODE_TYPES.get(mode, detection["type"])
    refs = ph.relevant_philosophers(text)
    if mode == "argument_map":
        task = ("استخرج البنية الحجاجية للنص في JSON فقط بهذا الشكل: {\"thesis\": \"...\", \"arguments\": "
                "[{\"claim\": \"...\", \"type\": \"مثال|مقارنة|استدلال|نقد|تعريف|شاهد\", \"explanation\": \"...\"}], "
                "\"implicit_opponent\": \"...\", \"conclusion\": \"...\", \"uncertain\": \"ما هو غير واضح في النص\"}")
    else:
        task = {
            "intro_only": "اكتب المقدمة فقط وفق المنهجية (تأطير، مفارقة، إشكال وأسئلة).",
            "discussion_only": "اكتب المناقشة فقط: مواقف مؤيدة ومعارضة منسوبة بدقة، مع قيمة الأطروحة وحدودها.",
            "revision_summary": "اكتب ملخصا للمراجعة: المفهوم، الإشكال، الأطروحات الأساسية وأصحابها، الحجج، خلاصة.",
        }.get(mode, "اكتب جوابا منظما كاملا وفق خطوات المنهجية بالترتيب، مع عناوين واضحة لكل مرحلة.")
        task += (" في نهاية الجواب أضف فقرة بعنوان «ملاحظات الدقة» تميز فيها بين المواقف المأخوذة من قاعدة البيانات "
                 "وتأويلاتك، وتذكر ما يحتاج إلى تحقق من الأستاذ.")
    user = f"الموضوع:\n{text}\n\nنوع السؤال: {ph.TYPE_LABELS[qtype][0]}\n\n{_method_block(qtype)}\n\n{ph.references_block(refs)}\n\nالمطلوب: {task}"
    if data.get("language") == "fr":
        user += "\nRédige en français (garde les termes clés en arabe entre parenthèses)."
    try:
        out, model = ai_control.complete_logged([{"role": "system", "content": _system(qtype)},
                                                 {"role": "user", "content": user}], "philo_tutor", me, max_tokens=4000)
    except Exception as exc:  # noqa: BLE001
        return _bad(str(exc) or "لم يجب النموذج.", 503)
    result = {"mode": mode, "question_type": qtype, "model": model, "detection": detection,
              "references": [{"id": p.id, "name_ar": p.name_ar, "reviewed": p.reviewed} for p in refs]}
    if mode == "argument_map":
        try:
            result["map"] = ai_control.parse_json(out)
        except ValueError:
            result["text"] = out
    else:
        result["text"] = out
    db.session.add(PhiloAttempt(user_id=me.id, mode=mode, question_type=qtype, prompt=text,
                                feedback_json=json.dumps(result, ensure_ascii=False)))
    db.session.commit()
    return jsonify(result)


@bp.post("/philo/correct")
@login_required
def correct():
    me = current_user()
    data = _json()
    question = _text(data, "question", 8000)
    answer = _text(data, "answer", 20000)
    if len(question) < 5 or len(answer) < 80:
        return _bad("أدخل الموضوع وجوابك (80 حرفا على الأقل).")
    if (blocked := ai_control.quota_error(me, "philo_tutor")):
        return _bad(blocked, 429 if "Limite" in blocked else 503)
    detection = ph.detect(question, ph.method_cues())
    qtype = data.get("question_type") if data.get("question_type") in ph.TYPE_LABELS else detection["type"]
    rubric = db.session.get(PhiloRubric, int(data["rubric_id"])) if str(data.get("rubric_id") or "").isdigit() else ph.default_rubric(qtype)
    if rubric is None or not rubric.criteria:
        return _bad("لا توجد شبكة تصحيح. أضفها من الإدارة.", 503)
    crit = rubric.criteria
    schema = ", ".join(f"\"{c['key']}\": {{\"score\": 0-{c['points']}, \"comment\": \"...\"}}" for c in crit)
    user = (f"الموضوع:\n{question}\n\nنوع السؤال: {ph.TYPE_LABELS[qtype][0]}\n{_method_block(qtype)}\n\n"
            f"شبكة التصحيح:\n" + "\n".join(f"- {c['key']} ({c['label_ar']}، {c['points']} ن): {c.get('guidance_ar', '')}" for c in crit) +
            f"\n\n{ph.references_block(ph.relevant_philosophers(question + ' ' + answer))}\n\nجواب التلميذ:\n{answer}\n\n"
            "قيّم الجواب بإنصاف وبطريقة تكوينية. قيّم: فهم السؤال، تحديد الإشكال، جودة المقدمة، وضوح الأطروحة، التحليل المفاهيمي، "
            "الحجاج، المرجعيات الفلسفية (هل نُسبت المواقف بدقة؟)، المناقشة، الخاتمة، اللغة والانسجام. "
            "أجب بـ JSON فقط: {\"criteria\": {" + schema + "}, \"strengths\": [\"...\"], \"weaknesses\": [\"...\"], "
            "\"missing\": [\"...\"], \"improvements\": [\"...\"], \"misattributions\": [\"مواقف منسوبة خطأ إن وجدت\"], "
            "\"summary\": \"...\"}")
    try:
        out, model = ai_control.complete_logged([{"role": "system", "content": _system(qtype)},
                                                 {"role": "user", "content": user}], "philo_tutor", me, max_tokens=3000)
        raw = ai_control.parse_json(out)
    except Exception as exc:  # noqa: BLE001
        return _bad(str(exc) or "لم يجب النموذج.", 503)
    scores, total, maxi = [], 0.0, 0.0
    given = raw.get("criteria") if isinstance(raw, dict) and isinstance(raw.get("criteria"), dict) else {}
    for c in crit:
        mx = float(c.get("points") or 0)
        item = given.get(c["key"]) if isinstance(given.get(c["key"]), dict) else {}
        try:
            sc = max(0.0, min(mx, float(item.get("score", 0))))
        except (TypeError, ValueError):
            sc = 0.0
        sc = round(sc * 4) / 4                     # quarter points, like a teacher's grid
        scores.append({"key": c["key"], "label_ar": c["label_ar"], "label_fr": c.get("label_fr", ""), "score": sc, "max": mx,
                       "comment": str(item.get("comment") or "")[:1500]})
        total += sc
        maxi += mx
    lists = {k: [str(x)[:600] for x in (raw.get(k) or [])][:10] if isinstance(raw, dict) else []
             for k in ("strengths", "weaknesses", "missing", "improvements", "misattributions")}
    feedback = {"criteria": scores, **lists, "summary": str(raw.get("summary") or "")[:3000] if isinstance(raw, dict) else "",
                "proposed_mark": round(total, 2), "out_of": round(maxi, 2), "rubric": rubric.name, "rubric_reviewed": rubric.reviewed,
                "question_type": qtype, "model": model, "disclaimer": DISCLAIMER}
    a = PhiloAttempt(user_id=me.id, mode="correct", question_type=qtype, prompt=question, answer=answer,
                     feedback_json=json.dumps(feedback, ensure_ascii=False), score=round(total, 2), total=round(maxi, 2))
    db.session.add(a)
    db.session.commit()
    return jsonify(feedback=feedback, attempt_id=a.id)


@bp.post("/philo/practice/intro")
@login_required
def practice_intro():
    me = current_user()
    data = _json()
    question, intro = _text(data, "question", 4000), _text(data, "intro", 6000)
    if len(question) < 5 or len(intro) < 40:
        return _bad("أدخل الموضوع ومقدمتك (40 حرفا على الأقل).")
    qtype = ph.detect(question, ph.method_cues())["type"]
    checklist = [s.get("title_ar") for s in json.loads((ph.method_for(qtype) or PhiloMethod(steps_json="[]")).steps_json)[:1]]
    if (blocked := ai_control.quota_error(me, "philo_tutor")):
        return _bad(blocked, 503)
    user = (f"الموضوع: {question}\nمقدمة التلميذ:\n{intro}\n\nقيّم المقدمة فقط: هل فيها تأطير للمجزوءة والمفهوم؟ مفارقة أو "
            "سياق؟ إشكال واضح؟ أسئلة موجهة؟ أجب بـ JSON: {\"framing\": true/false, \"paradox\": true/false, "
            "\"problem\": true/false, \"questions\": true/false, \"advice\": [\"...\"], \"improved_example\": \"مقدمة محسّنة قصيرة\"}")
    try:
        out, model = ai_control.complete_logged([{"role": "system", "content": _system(qtype)}, {"role": "user", "content": user}],
                                                "philo_tutor", me, max_tokens=1500)
        raw = ai_control.parse_json(out)
    except Exception as exc:  # noqa: BLE001
        return _bad(str(exc) or "لم يجب النموذج.", 503)
    db.session.add(PhiloAttempt(user_id=me.id, mode="practice_intro", question_type=qtype, prompt=question, answer=intro,
                                feedback_json=json.dumps(raw, ensure_ascii=False)))
    db.session.commit()
    return jsonify(feedback=raw, model=model, question_type=qtype, checklist=checklist)


@bp.post("/philo/texts/<int:text_id>/thesis")
@login_required
def practice_thesis(text_id):
    """Thesis identification on a teacher-entered text. Works without AI (approximate overlap);
    the teacher's expected thesis is shown after the attempt."""
    t = PhiloText.query.filter_by(id=text_id, published=True).first_or_404()
    me = current_user()
    given = _text(_json(), "thesis", 3000)
    if len(given) < 10:
        return _bad("اكتب الأطروحة كما فهمتها.")
    overlap = ph.keyword_overlap(t.thesis_ar, given) if t.thesis_ar else None
    db.session.add(PhiloAttempt(user_id=me.id, mode="practice_thesis", question_type="text", prompt=t.content[:4000], answer=given,
                                feedback_json=json.dumps({"overlap": overlap}), score=overlap))
    db.session.commit()
    return jsonify(expected=t.thesis_ar or None, overlap=overlap,
                   note="مؤشر تقريبي قائم على الكلمات المشتركة، قارن بنفسك مع أطروحة الأستاذ." if overlap is not None else
                   "لم يحدد الأستاذ أطروحة مرجعية لهذا النص.")


@bp.get("/philo/history")
@login_required
def history():
    rows = PhiloAttempt.query.filter_by(user_id=current_user().id).order_by(PhiloAttempt.created_at.desc()).limit(50)
    return jsonify(attempts=[a.to_dict() for a in rows])


# =========================================================================== administration
def _rev(kind, obj):
    db.session.add(ContentRevision(content_type=kind, content_id=obj.id, created_by_id=current_user().id,
                                   data_json=json.dumps(obj.to_dict(), ensure_ascii=False), note="Avant modification"))


@bp.get("/admin/philo/overview")
@permission_required("philo.manage")
def admin_overview():
    return jsonify(methods=[m.to_dict() for m in PhiloMethod.query.order_by(PhiloMethod.id)],
                   philosophers=[p.to_dict() for p in Philosopher.query.order_by(Philosopher.name_ar)],
                   concepts=[c.to_dict() for c in PhiloConcept.query.order_by(PhiloConcept.module_ar, PhiloConcept.term_ar)],
                   rubrics=[r.to_dict() for r in PhiloRubric.query.order_by(PhiloRubric.id)],
                   texts=[t.to_dict() for t in PhiloText.query.order_by(PhiloText.created_at.desc())],
                   types=ph.TYPE_LABELS, prompt=ai_control.prompts()["philo_system"])


@bp.put("/admin/philo/methods/<int:mid>")
@permission_required("philo.manage")
def update_method(mid):
    m = db.get_or_404(PhiloMethod, mid)
    data = _json()
    _rev("philo_method", m)
    for f, n in (("name_ar", 160), ("name_fr", 160), ("description_ar", 4000), ("ai_instructions", 6000)):
        if f in data:
            setattr(m, f, str(data[f] or "")[:n])
    if "steps" in data:
        steps = data["steps"]
        if not isinstance(steps, list) or not steps or len(steps) > 20:
            return _bad("Étapes invalides (1 à 20).")
        m.steps_json = json.dumps([{"title_ar": str(s.get("title_ar") or "")[:200], "title_fr": str(s.get("title_fr") or "")[:200],
                                    "guidance_ar": str(s.get("guidance_ar") or "")[:2000]} for s in steps if isinstance(s, dict)],
                                  ensure_ascii=False)
    if "cues" in data:
        m.cues_json = json.dumps([str(c)[:80] for c in (data["cues"] or [])][:40], ensure_ascii=False)
    for f in ("enabled", "reviewed"):
        if f in data:
            setattr(m, f, bool(data[f]))
    audit("philo.method", m, m.name_ar)
    db.session.commit()
    return jsonify(method=m.to_dict())


def _fill_philosopher(p: Philosopher, data: dict) -> str | None:
    for f, n in (("name_ar", 160), ("name_fr", 160), ("era", 80), ("bio_ar", 6000), ("bio_fr", 6000)):
        if f in data:
            setattr(p, f, str(data[f] or "").strip()[:n])
    if not p.name_ar or not p.name_fr:
        return "Nom arabe et nom français obligatoires."
    if "positions" in data:
        pos = data["positions"]
        if not isinstance(pos, list):
            return "Positions invalides."
        p.positions_json = json.dumps([{k: str(x.get(k) or "")[:2000] for k in ("concept", "module_ar", "position_ar", "position_fr", "arguments_ar")}
                                       for x in pos if isinstance(x, dict) and x.get("position_ar")], ensure_ascii=False)
    for f in ("concepts", "lesson_ids"):
        if f in data:
            v = data[f]
            setattr(p, f, ",".join(str(x).strip() for x in (v if isinstance(v, list) else split_csv(str(v or ""))))[:500])
    for f in ("exam_refs", "sources"):
        if f in data:
            v = data[f]
            setattr(p, f, "\n".join(str(x) for x in v) if isinstance(v, list) else str(v or "")[:6000])
    if "published" in data:
        p.published = bool(data["published"])
    if "reviewed" in data:
        p.reviewed = bool(data["reviewed"])
        p.reviewed_by_id = current_user().id if p.reviewed else None
    return None


@bp.post("/admin/philo/philosophers")
@permission_required("philo.manage")
def create_philosopher():
    data = _json()
    import re
    slug = re.sub(r"[^a-z0-9-]+", "-", str(data.get("name_fr") or "").lower()).strip("-")[:50] or "philosophe"
    base, i = slug, 1
    while Philosopher.query.filter_by(slug=slug).first():
        i += 1
        slug = f"{base}-{i}"
    p = Philosopher(slug=slug, name_ar="", name_fr="", origin="staff")
    if (err := _fill_philosopher(p, data)):
        return _bad(err)
    db.session.add(p)
    db.session.flush()
    audit("philo.philosopher_create", p, p.name_fr)
    db.session.commit()
    return jsonify(philosopher=p.to_dict()), 201


@bp.put("/admin/philo/philosophers/<int:pid>")
@permission_required("philo.manage")
def update_philosopher(pid):
    p = db.get_or_404(Philosopher, pid)
    _rev("philosopher", p)
    if (err := _fill_philosopher(p, _json())):
        db.session.rollback()
        return _bad(err)
    audit("philo.philosopher_update", p, p.name_fr)
    db.session.commit()
    return jsonify(philosopher=p.to_dict())


@bp.delete("/admin/philo/philosophers/<int:pid>")
@permission_required("philo.manage")
def delete_philosopher(pid):
    p = db.get_or_404(Philosopher, pid)
    _rev("philosopher", p)
    PhiloText.query.filter_by(author_id=p.id).update({"author_id": None})
    audit("philo.philosopher_delete", p, p.name_fr)
    db.session.delete(p)
    db.session.commit()
    return jsonify(ok=True)


@bp.post("/admin/philo/concepts")
@permission_required("philo.manage")
def create_concept():
    data = _json()
    if not str(data.get("term_ar") or "").strip():
        return _bad("Le terme arabe est obligatoire.")
    c = PhiloConcept(term_ar=str(data["term_ar"]).strip()[:160])
    _fill_concept(c, data)
    db.session.add(c)
    db.session.flush()
    audit("philo.concept_create", c, c.term_ar)
    db.session.commit()
    return jsonify(concept=c.to_dict()), 201


def _fill_concept(c, data):
    for f, n in (("term_ar", 160), ("term_fr", 160), ("module_ar", 120), ("definition_ar", 4000), ("definition_fr", 4000)):
        if f in data and (f != "term_ar" or str(data[f]).strip()):
            setattr(c, f, str(data[f] or "").strip()[:n])
    if "related" in data:
        v = data["related"]
        c.related = ",".join(v if isinstance(v, list) else split_csv(str(v or "")))[:300]
    if "reviewed" in data:
        c.reviewed = bool(data["reviewed"])


@bp.put("/admin/philo/concepts/<int:cid>")
@permission_required("philo.manage")
def update_concept(cid):
    c = db.get_or_404(PhiloConcept, cid)
    _fill_concept(c, _json())
    audit("philo.concept_update", c, c.term_ar)
    db.session.commit()
    return jsonify(concept=c.to_dict())


@bp.delete("/admin/philo/concepts/<int:cid>")
@permission_required("philo.manage")
def delete_concept(cid):
    c = db.get_or_404(PhiloConcept, cid)
    audit("philo.concept_delete", c, c.term_ar)
    db.session.delete(c)
    db.session.commit()
    return jsonify(ok=True)


def _fill_rubric(r: PhiloRubric, data: dict) -> str | None:
    if "name" in data:
        r.name = str(data["name"] or "").strip()[:160]
    if not r.name:
        return "Nom obligatoire."
    if "criteria" in data:
        crit = data["criteria"]
        if not isinstance(crit, list) or not crit or len(crit) > 15:
            return "Critères invalides (1 à 15)."
        clean = []
        for i, c in enumerate(crit):
            try:
                pts = float(c.get("points"))
            except (TypeError, ValueError, AttributeError):
                return "Chaque critère doit avoir des points."
            if not 0 < pts <= 20:
                return "Points par critère : entre 0 et 20."
            key = str(c.get("key") or f"c{i + 1}")[:30]
            clean.append({"key": key, "label_ar": str(c.get("label_ar") or key)[:120], "label_fr": str(c.get("label_fr") or "")[:120],
                          "points": pts, "guidance_ar": str(c.get("guidance_ar") or "")[:1000]})
        if len({c["key"] for c in clean}) != len(clean):
            return "Les clés des critères doivent être uniques."
        r.criteria_json = json.dumps(clean, ensure_ascii=False)
    if "question_types" in data:
        r.question_types = ",".join(t for t in (data["question_types"] or []) if t in ph.TYPE_LABELS)
    for f in ("reviewed",):
        if f in data:
            r.reviewed = bool(data[f])
    if "note" in data:
        r.note = str(data["note"] or "")[:4000]
    if data.get("is_default"):
        PhiloRubric.query.update({"is_default": False})
        r.is_default = True
    return None


@bp.post("/admin/philo/rubrics")
@permission_required("philo.manage")
def create_rubric():
    r = PhiloRubric(name="")
    if (err := _fill_rubric(r, _json())):
        return _bad(err)
    if not r.criteria:
        return _bad("Ajoutez au moins un critère.")
    db.session.add(r)
    db.session.flush()
    audit("philo.rubric_create", r, r.name)
    db.session.commit()
    return jsonify(rubric=r.to_dict()), 201


@bp.put("/admin/philo/rubrics/<int:rid>")
@permission_required("philo.manage")
def update_rubric(rid):
    r = db.get_or_404(PhiloRubric, rid)
    _rev("philo_rubric", r)
    if (err := _fill_rubric(r, _json())):
        db.session.rollback()
        return _bad(err)
    audit("philo.rubric_update", r, r.name)
    db.session.commit()
    return jsonify(rubric=r.to_dict())


@bp.delete("/admin/philo/rubrics/<int:rid>")
@permission_required("philo.manage")
def delete_rubric(rid):
    r = db.get_or_404(PhiloRubric, rid)
    if PhiloRubric.query.count() <= 1:
        return _bad("Gardez au moins une grille de correction.")
    audit("philo.rubric_delete", r, r.name)
    db.session.delete(r)
    db.session.commit()
    return jsonify(ok=True)


def _fill_text(t: PhiloText, data: dict) -> str | None:
    if "kind" in data:
        if data["kind"] not in ("text", "quote"):
            return "Type : text ou quote."
        t.kind = data["kind"]
    if "content" in data:
        t.content = str(data["content"] or "").strip()[:20000]
    if not (t.content or "").strip():
        return "Le contenu est obligatoire."
    if "source" in data:
        t.source = str(data["source"] or "").strip()[:500]
    if t.kind == "quote" and not t.source:
        return "Une citation doit avoir sa source exacte (ouvrage, page ou sujet d’examen)."
    if "author_id" in data:
        aid = data["author_id"]
        t.author_id = int(aid) if str(aid or "").isdigit() and db.session.get(Philosopher, int(aid)) else None
    for f, n in (("concept", 120), ("thesis_ar", 4000), ("question_ar", 2000)):
        if f in data:
            setattr(t, f, str(data[f] or "")[:n])
    if "published" in data:
        t.published = bool(data["published"])
    return None


@bp.post("/admin/philo/texts")
@permission_required("philo.manage")
def create_text():
    t = PhiloText(content="", created_by_id=current_user().id)
    if (err := _fill_text(t, _json())):
        return _bad(err)
    db.session.add(t)
    db.session.flush()
    audit("philo.text_create", t, t.source[:80])
    db.session.commit()
    return jsonify(text=t.to_dict()), 201


@bp.put("/admin/philo/texts/<int:tid>")
@permission_required("philo.manage")
def update_text(tid):
    t = db.get_or_404(PhiloText, tid)
    if (err := _fill_text(t, _json())):
        db.session.rollback()
        return _bad(err)
    audit("philo.text_update", t, t.source[:80])
    db.session.commit()
    return jsonify(text=t.to_dict())


@bp.delete("/admin/philo/texts/<int:tid>")
@permission_required("philo.manage")
def delete_text(tid):
    t = db.get_or_404(PhiloText, tid)
    audit("philo.text_delete", t, t.source[:80])
    db.session.delete(t)
    db.session.commit()
    return jsonify(ok=True)
