from flask import (
    Blueprint, render_template, request,
    redirect, url_for, flash,
)
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError, OperationalError

from extensions import db
from models import User, Item, BorrowRequest
from constants import ACTIVE_LOAN_STATUSES, campus_today
from utils.permissions import admin_required
from utils.lending import (
    LendingError, lock_users, lock_item, lock_requests,
)
from utils.storage import delete_item_image

bp = Blueprint("admin", __name__)


@bp.get("/admin")
@admin_required
def index():
    q = request.args.get("q", "").strip()[:120]
    overdue_only = request.args.get("overdue") == "1"

    students = User.query.filter_by(role="student")

    if q:
        students = students.filter(or_(
            User.full_name.icontains(q, autoescape=True),
            User.email.icontains(q, autoescape=True),
            User.usn.icontains(q, autoescape=True),
        ))

    students = students.order_by(User.full_name).all()

    items = Item.query.order_by(
        Item.created_at.desc()
    ).all()

    transactions = BorrowRequest.query

    if overdue_only:
        transactions = transactions.filter(
            BorrowRequest.status.in_(ACTIVE_LOAN_STATUSES),
            BorrowRequest.return_date < campus_today(),
        )

    transactions = transactions.order_by(
        BorrowRequest.created_at.desc()
    ).all()

    stats = {
        "Registered students": User.query.filter_by(
            role="student"
        ).count(),
        "Listed items": Item.query.filter_by(
            is_deleted=False
        ).count(),
        "Pending requests": BorrowRequest.query.filter_by(
            status="pending"
        ).count(),
        "Active borrowings": BorrowRequest.query.filter(
            BorrowRequest.status.in_(ACTIVE_LOAN_STATUSES)
        ).count(),
        "Overdue returns": BorrowRequest.query.filter(
            BorrowRequest.status.in_(ACTIVE_LOAN_STATUSES),
            BorrowRequest.return_date < campus_today(),
        ).count(),
    }

    return render_template(
        "admin/index.html",
        stats=stats,
        students=students,
        items=items,
        transactions=transactions,
        q=q,
        overdue_only=overdue_only,
        active_tab=request.args.get("tab", "listings"),
    )


def change_account(user_id, activate):
    User.query.filter_by(
        id=user_id, role="student"
    ).first_or_404()

    try:
        user = lock_users(user_id)[user_id]

        if user.role != "student":
            raise LendingError("Only student accounts can be managed.")

        if user.is_active == activate:
            raise LendingError("Account already has this status.")

        if not activate:
            affected_ids = {
                row[0] for row in db.session.query(Item.id)
                .filter(Item.owner_id == user_id).all()
            }

            affected_ids.update(
                row[0] for row in db.session.query(
                    BorrowRequest.item_id
                ).filter(
                    BorrowRequest.borrower_id == user_id,
                    BorrowRequest.status.in_(
                        ("pending",) + ACTIVE_LOAN_STATUSES
                    ),
                ).all()
            )

            for item_id in sorted(affected_ids):
                lock_item(item_id)

            affected_requests = []

            for item_id in sorted(affected_ids):
                item = db.session.get(Item, item_id)

                for r in lock_requests(item_id):
                    if (
                        item.owner_id == user_id
                        or r.borrower_id == user_id
                    ):
                        affected_requests.append((item, r))

            if any(
                r.status in ACTIVE_LOAN_STATUSES
                for _, r in affected_requests
            ):
                raise LendingError(
                    "Complete all active loans before deactivation."
                )

            for item, r in affected_requests:
                if r.status == "pending":
                    r.status = (
                        "rejected"
                        if item.owner_id == user_id
                        else "cancelled"
                    )

        user.is_active = activate
        user.session_version += 1

        db.session.commit()

        flash(
            "Account reactivated." if activate
            else "Account deactivated.",
            "success",
        )

    except LendingError as error:
        db.session.rollback()
        flash(str(error), "warning")

    except (IntegrityError, OperationalError):
        db.session.rollback()
        flash("Account changed. Please try again.", "warning")

    return redirect(url_for("admin.index", tab="students"))


@bp.post("/admin/users/<int:user_id>/deactivate")
@admin_required
def deactivate(user_id):
    return change_account(user_id, False)


@bp.post("/admin/users/<int:user_id>/reactivate")
@admin_required
def reactivate(user_id):
    return change_account(user_id, True)


@bp.post("/admin/items/<int:item_id>/remove")
@admin_required
def remove_item(item_id):
    item = db.get_or_404(Item, item_id)
    reason = request.form.get("reason", "").strip()

    if not 3 <= len(reason) <= 500:
        flash("Enter a removal reason of 3–500 characters.", "warning")
        return redirect(url_for("admin.index", tab="listings"))

    try:
        lock_users(item.owner_id)
        item = lock_item(item_id)
        requests = lock_requests(item_id)

        if item.is_deleted:
            raise LendingError("Listing has already been removed.")

        if any(
            r.status in ACTIVE_LOAN_STATUSES
            for r in requests
        ):
            raise LendingError(
                "An actively borrowed item cannot be removed."
            )

        old_key = item.image_path

        item.is_deleted = True
        item.is_paused = True
        item.removal_reason = reason
        item.image_path = None

        for r in requests:
            if r.status == "pending":
                r.status = "rejected"

        db.session.commit()

    except LendingError as error:
        db.session.rollback()
        flash(str(error), "warning")
        return redirect(url_for("admin.index", tab="listings"))

    except (IntegrityError, OperationalError):
        db.session.rollback()
        flash("Listing changed. Please try again.", "warning")
        return redirect(url_for("admin.index", tab="listings"))

    if old_key:
        delete_item_image(old_key)

    flash("Listing removed.", "success")
    return redirect(url_for("admin.index", tab="listings"))
