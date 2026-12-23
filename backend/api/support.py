"""v10.2 help & support: an editable FAQ and support tickets between users and the administration."""
import json
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import Setting, SupportMessage, SupportTicket, User
from ..permissions import has_permission
from ..security import audit, current_user, login_required, permission_required, rate_limited
from ..services import notify

bp = Blueprint("support", __name__, url_prefix="/api")

FAQ_KEY = "support_faq"
CAT_LABELS = {"compte": "Mon compte", "cours": "Cours et contenus", "technique": "Problème technique",
              "suggestion": "Suggestion", "autre": "Autre"}
DEFAULT_FAQ = [
    {"q": "J'ai oublié mon mot de passe.", "a": "Sur la page de connexion, cliquez sur « Mot de passe oublié » si l'e-mail est activé. Sinon, ouvrez une demande ici ou demandez à votre professeur : un administrateur vous enverra un lien de réinitialisation.", "cat": "compte"},
    {"q": "Comment rejoindre la classe de mon professeur ?", "a": "Allez dans Communauté › Mes classes et saisissez le code à 6 lettres donné par votre professeur. Si la classe demande une validation, vous entrerez dès que le professeur aura accepté.", "cat": "compte"},
    {"q": "Les contenus marqués « rédigé par IA » sont-ils fiables ?", "a": "Ce sont des brouillons à relire. Seuls les contenus « Vérifié par » ont été contrôlés par un professeur. En cas de doute, fiez-vous à votre cours et signalez l'erreur avec une demande « Cours et contenus ».", "cat": "cours"},
    {"q": "Les corrigés du BAC sont-ils officiels ?", "a": "Seuls les sujets dont la source est indiquée proviennent d'une archive officielle. Les corrigés proposés sur la plateforme ne sont pas des corrigés officiels du ministère.", "cat": "cours"},
    {"q": "L'application est lente ou une page ne s'affiche pas.", "a": "Rechargez la page, vérifiez votre connexion, puis videz le cache de l'application dans Paramètres. Si le problème continue, ouvrez une demande « Problème technique » en précisant la page et votre appareil.", "cat": "technique"},
    {"q": "Puis-je télécharger mes données ?", "a": "Oui : Mon espace › Mon bilan › « Exporter mes données » télécharge un fichier avec votre activité.", "cat": "compte"},
]
MAX_BODY = 4000


def _faq():
    try:
        rows = json.loads(Setting.get(FAQ_KEY, "") or "null")
    except ValueError:
        rows = None
    return rows if isinstance(rows, list) else DEFAULT_FAQ


def _is_support(user):
    return has_permission(user, "support.manage")


def _ticket(t: SupportTicket, full=False):
    d = {"id": t.id, "subject": t.subject, "category": t.category, "category_label": CAT_LABELS.get(t.category, t.category),
         "status": t.status, "created_at": t.created_at.isoformat(), "updated_at": t.updated_at.isoformat(),
         "user": {"id": t.user.id, "name": t.user.full_name or t.user.username, "role": t.user.role} if t.user else None,
         "count": len(t.messages)}
    if full:
        d["messages"] = [{"id": m.id, "body": m.body, "staff": m.staff, "created_at": m.created_at.isoformat(),
                          "by": (m.user.full_name or m.user.username) if m.user else "—"} for m in t.messages]
    return d


def _get(ticket_id):
    t = db.get_or_404(SupportTicket, ticket_id)
    me = current_user()
    if t.user_id != me.id and not _is_support(me):
        return None, (jsonify(error="Demande introuvable."), 404)
    return t, None


def _body(data):
    body = str(data.get("body", "")).strip()
    if not body:
        return None, "Écrivez votre message."
    if len(body) > MAX_BODY:
        return None, f"{MAX_BODY} caractères maximum."
    return body, None


# --------------------------------------------------------------------------- FAQ
@bp.get("/support/faq")
@login_required
def faq():
    return jsonify(faq=_faq(), categories=CAT_LABELS)


@bp.put("/admin/support/faq")
@permission_required("support.manage")
def save_faq():
    rows = (request.get_json(silent=True) or {}).get("faq")
    if not isinstance(rows, list) or len(rows) > 80:
        return jsonify(error="La FAQ doit être une liste (80 questions maximum)."), 400
    clean = []
    for r in rows:
        if not isinstance(r, dict):
            continue
        q, a = str(r.get("q", "")).strip()[:300], str(r.get("a", "")).strip()[:3000]
        if q and a:
            clean.append({"q": q, "a": a, "cat": r.get("cat") if r.get("cat") in CAT_LABELS else "autre"})
    Setting.put(FAQ_KEY, json.dumps(clean, ensure_ascii=False))
    audit("support.faq_update", target_label="FAQ", details={"questions": len(clean)})
    db.session.commit()
    return jsonify(faq=clean)


# --------------------------------------------------------------------------- tickets (users)
@bp.get("/support/tickets")
@login_required
def my_tickets():
    me = current_user()
    rows = SupportTicket.query.filter_by(user_id=me.id).order_by(SupportTicket.updated_at.desc()).limit(100).all()
    return jsonify(tickets=[_ticket(t) for t in rows], categories=CAT_LABELS)


@bp.post("/support/tickets")
@login_required
@rate_limited("support_ticket", default=5, window=600)
def create_ticket():
    me, data = current_user(), request.get_json(silent=True) or {}
    subject = str(data.get("subject", "")).strip()[:160]
    if len(subject) < 4:
        return jsonify(error="Donnez un titre à votre demande (4 caractères minimum)."), 400
    body, err = _body(data)
    if err:
        return jsonify(error=err), 400
    if SupportTicket.query.filter_by(user_id=me.id, status="open").count() >= 5:
        return jsonify(error="Vous avez déjà 5 demandes en attente : attendez une réponse avant d'en ouvrir d'autres."), 400
    t = SupportTicket(user_id=me.id, subject=subject,
                      category=data.get("category") if data.get("category") in CAT_LABELS else "autre")
    t.messages.append(SupportMessage(user_id=me.id, body=body, staff=False))
    db.session.add(t)
    db.session.flush()
    staff = [u for u in User.query.filter(User.role.in_(("admin", "super_admin")), User.is_active.is_(True)).all()]
    if staff:
        notify.send(staff, "support", f"🛟 Nouvelle demande : {subject[:80]}", f"{me.full_name or me.username} · {CAT_LABELS[t.category]}",
                    f"/admin/support?ticket={t.id}", data={"ticket_id": t.id}, actor_id=me.id, push=False)
    db.session.commit()
    return jsonify(ticket=_ticket(t, full=True)), 201


@bp.get("/support/tickets/<int:ticket_id>")
@login_required
def get_ticket(ticket_id):
    t, denied = _get(ticket_id)
    return denied or jsonify(ticket=_ticket(t, full=True))


@bp.post("/support/tickets/<int:ticket_id>/reply")
@login_required
@rate_limited("support_reply", default=20)
def reply(ticket_id):
    t, denied = _get(ticket_id)
    if denied:
        return denied
    me = current_user()
    body, err = _body(request.get_json(silent=True) or {})
    if err:
        return jsonify(error=err), 400
    staff = me.id != t.user_id and _is_support(me)
    t.messages.append(SupportMessage(user_id=me.id, body=body, staff=staff))
    t.status = "answered" if staff else "open"
    t.updated_at = datetime.now(timezone.utc)
    if staff:
        notify.send([t.user_id], "support", f"🛟 Réponse à votre demande", t.subject[:120], f"/app/aide?ticket={t.id}",
                    data={"ticket_id": t.id}, actor_id=me.id)
        audit("support.reply", target_label=t.subject, details={"ticket": t.id})
    db.session.commit()
    return jsonify(ticket=_ticket(t, full=True))


@bp.post("/support/tickets/<int:ticket_id>/status")
@login_required
def set_status(ticket_id):
    t, denied = _get(ticket_id)
    if denied:
        return denied
    me = current_user()
    status = (request.get_json(silent=True) or {}).get("status")
    if status not in SupportTicket.STATUSES:
        return jsonify(error="Statut invalide."), 400
    if not _is_support(me) and status == "answered":
        return jsonify(error="Statut réservé à l'administration."), 403
    t.status = status
    t.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify(ticket=_ticket(t, full=True))


# --------------------------------------------------------------------------- tickets (admin)
@bp.get("/admin/support/tickets")
@permission_required("support.manage")
def admin_tickets():
    q = SupportTicket.query
    status = request.args.get("status")
    if status in SupportTicket.STATUSES:
        q = q.filter_by(status=status)
    rows = q.order_by(SupportTicket.updated_at.desc()).limit(200).all()
    counts = dict(db.session.query(SupportTicket.status, db.func.count(SupportTicket.id)).group_by(SupportTicket.status).all())
    return jsonify(tickets=[_ticket(t) for t in rows], counts={s: counts.get(s, 0) for s in SupportTicket.STATUSES},
                   categories=CAT_LABELS)
