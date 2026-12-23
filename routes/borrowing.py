from flask import (
    Blueprint, render_template, request,
    redirect, url_for, flash, abort,
)
from flask_login import current_user
from sqlalchemy.exc import IntegrityError, OperationalError

from extensions import db
from models import Item, BorrowRequest, utc_now
from constants import LOCATIONS, campus_today
from utils.permissions import student_required
from utils.lending import (
    LendingError,
    lock_users,
    lock_item,
    lock_requests,
    validate_dates,
    validate_eligibility,
    validate_new_request,
    parse_request_form,
)

bp = Blueprint("borrowing", __name__)


def borrow_form(item, status=200):
    return render_template(
        "items/borrow.html",
        item=item,
        locations=LOCATIONS,
        today=campus_today().isoformat(),
        form=request.form,
    ), status


@bp.route("/items/<int:item_id>/borrow", methods=["GET", "POST"])
@student_required
def borrow(item_id):
    item = db.get_or_404(Item, item_id)

    if not item.is_visible:
        abort(404)

    try:
        if request.method == "GET":
            validate_new_request(
                item, current_user, item.owner, item.requests
            )
            return borrow_form(item)

        actor_id = current_user.id
        owner_id = item.owner_id

        users = lock_users(actor_id, owner_id)
        item = lock_item(item_id)
        requests = lock_requests(item_id)

        validate_new_request(
            item, users[actor_id], users[owner_id], requests
        )

        data = parse_request_form(
            request.form, item.max_borrow_days
        )

        db.session.add(BorrowRequest(
            item_id=item.id,
            borrower_id=actor_id,
            status="pending",
            **data,
        ))

        db.session.commit()

    except LendingError as error:
        db.session.rollback()
        flash(str(error), "warning")

        if request.method == "POST":
            return borrow_form(item, 400)

        return redirect(url_for("items.detail", item_id=item_id))

    except (IntegrityError, OperationalError):
        db.session.rollback()
        flash("The item changed. Please try again.", "warning")
        return redirect(url_for("items.detail", item_id=item_id))

    flash("Your borrowing request has been sent!", "success")
    return redirect(url_for("dashboard.index"))


def change_status(request_id, action):
    borrowing = db.get_or_404(BorrowRequest, request_id)

    actor_id = current_user.id
    borrower_id = borrowing.borrower_id
    owner_id = borrowing.item.owner_id
    item_id = borrowing.item_id

    owner_actions = {
        "approve", "reject", "confirm-return"
    }

    required_actor = (
        owner_id if action in owner_actions else borrower_id
    )

    if actor_id != required_actor:
        abort(403)

    try:
        users = lock_users(owner_id, borrower_id)
        item = lock_item(item_id)
        requests = lock_requests(item_id)

        borrowing = next(
            (r for r in requests if r.id == request_id),
            None,
        )

        if borrowing is None:
            raise LendingError("Request no longer exists.")

        if not all(u.is_active for u in users.values()):
            raise LendingError("A participating account is inactive.")

        transitions = {
            "approve": ("pending", "approved"),
            "reject": ("pending", "rejected"),
            "cancel": ("pending", "cancelled"),
            "request-return": ("approved", "return_requested"),
            "confirm-return": ("return_requested", "completed"),
        }

        expected, target = transitions[action]

        if borrowing.status != expected:
            raise LendingError(
                "This action is no longer available."
            )

        if action == "approve":
            validate_eligibility(
                item,
                users[borrower_id],
                users[owner_id],
                requests,
            )

            validate_dates(
                borrowing.borrow_date,
                borrowing.return_date,
                item.max_borrow_days,
            )

            for other in requests:
                if other.id != borrowing.id and other.status == "pending":
                    other.status = "rejected"

            borrowing.approved_at = utc_now()

        elif action == "request-return":
            borrowing.return_requested_at = utc_now()

        elif action == "confirm-return":
            borrowing.completed_at = utc_now()

        borrowing.status = target
        db.session.commit()

        messages = {
            "approve": "Request approved. Item reserved.",
            "reject": "Request rejected.",
            "cancel": "Request cancelled.",
            "request-return": "Return confirmation requested.",
            "confirm-return": "Return confirmed. Item available again.",
        }

        flash(messages[action], "success")

    except LendingError as error:
        db.session.rollback()
        flash(str(error), "warning")

    except (IntegrityError, OperationalError):
        db.session.rollback()
        flash(
            "Another action changed this request. Please try again.",
            "warning",
        )

    return redirect(url_for("dashboard.index"))


@bp.post("/requests/<int:request_id>/approve")
@student_required
def approve(request_id):
    return change_status(request_id, "approve")


@bp.post("/requests/<int:request_id>/reject")
@student_required
def reject(request_id):
    return change_status(request_id, "reject")


@bp.post("/requests/<int:request_id>/cancel")
@student_required
def cancel(request_id):
    return change_status(request_id, "cancel")


@bp.post("/requests/<int:request_id>/request-return")
@student_required
def request_return(request_id):
    return change_status(request_id, "request-return")


@bp.post("/requests/<int:request_id>/confirm-return")
@student_required
def confirm_return(request_id):
    return change_status(request_id, "confirm-return")
