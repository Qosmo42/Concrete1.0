from flask import Blueprint, render_template
from flask_login import current_user
from sqlalchemy.orm import selectinload

from models import Item, BorrowRequest
from constants import ACTIVE_LOAN_STATUSES, campus_today
from utils.permissions import student_required

bp = Blueprint("dashboard", __name__)


@bp.get("/dashboard")
@student_required
def index():
    items = Item.query.filter_by(
        owner_id=current_user.id,
        is_deleted=False,
    ).options(
        selectinload(Item.requests)
    ).order_by(
        Item.created_at.desc()
    ).all()

    incoming = BorrowRequest.query.join(Item).filter(
        Item.owner_id == current_user.id
    ).order_by(
        BorrowRequest.created_at.desc()
    ).all()

    outgoing = BorrowRequest.query.filter_by(
        borrower_id=current_user.id
    ).order_by(
        BorrowRequest.created_at.desc()
    ).all()

    pending_incoming = [
        r for r in incoming if r.status == "pending"
    ]

    pending_outgoing = [
        r for r in outgoing if r.status == "pending"
    ]

    lending = [
        r for r in incoming
        if r.status in ACTIVE_LOAN_STATUSES
    ]

    borrowing = [
        r for r in outgoing
        if r.status in ACTIVE_LOAN_STATUSES
    ]

    terminal = ("completed", "rejected", "cancelled")

    history = sorted(
        [
            r for r in incoming + outgoing
            if r.status in terminal
        ],
        key=lambda r: r.updated_at,
        reverse=True,
    )

    overdue = sum(
        r.is_overdue for r in lending + borrowing
    )

    stats = {
        "Total listings": len(items),
        "Pending requests": len(pending_incoming),
        "Currently borrowing": len(borrowing),
        "Currently lending": len(lending),
    }

    return render_template(
        "dashboard/index.html",
        items=items,
        stats=stats,
        pending_incoming=pending_incoming,
        pending_outgoing=pending_outgoing,
        lending=lending,
        borrowing=borrowing,
        history=history,
        overdue=overdue,
        today=campus_today(),
    )


@bp.app_context_processor
def inject_pending_request_count():
    if (
        not current_user.is_authenticated
        or current_user.role != "student"
    ):
        return {"pending_request_count": 0}

    count = BorrowRequest.query.join(Item).filter(
        Item.owner_id == current_user.id,
        Item.is_deleted.is_(False),
        BorrowRequest.status == "pending",
    ).count()

    return {"pending_request_count": count}
