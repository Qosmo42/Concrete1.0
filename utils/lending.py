from datetime import date

from flask import abort, has_request_context, session
from flask_login import current_user

from sqlalchemy import select

from extensions import db
from models import User, Item, BorrowRequest
from constants import (
    LOCATIONS,
    ACTIVE_LOAN_STATUSES,
    OPEN_REQUEST_STATUSES,
    campus_today,
)


class LendingError(Exception):
    pass


def lock_users(*user_ids):
    ids = sorted(set(user_ids))
    users = db.session.scalars(
        select(User)
        .where(User.id.in_(ids))
        .order_by(User.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).all()

    if len(users) != len(ids):
        raise LendingError("A participating account no longer exists.")

    if has_request_context() and current_user.is_authenticated:
        actor_id = current_user.id
        if actor_id in ids:
            actor = next(u for u in users if u.id == actor_id)
            if (
                not actor.is_active
                or session.get("_user_id") != actor.get_id()
            ):
                abort(403)

    return {user.id: user for user in users}


def lock_item(item_id):
    item = db.session.scalar(
        select(Item)
        .where(Item.id == item_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    if item is None:
        raise LendingError("This item no longer exists.")

    return item


def lock_requests(item_id):
    return db.session.scalars(
        select(BorrowRequest)
        .where(BorrowRequest.item_id == item_id)
        .order_by(BorrowRequest.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).all()


def validate_dates(borrow_date, return_date, max_days):
    if borrow_date < campus_today():
        raise LendingError("Borrowing cannot begin in the past.")

    duration = (return_date - borrow_date).days

    if duration <= 0:
        raise LendingError("Return date must be after borrowing date.")

    if duration > max_days:
        raise LendingError(
            f"This item can be borrowed for at most {max_days} days."
        )


def validate_eligibility(item, borrower, owner, requests):
    if not borrower.is_active or not owner.is_active:
        raise LendingError("Both accounts must be active.")

    if borrower.role != "student" or owner.role != "student":
        raise LendingError("Only students can participate in borrowing.")

    if borrower.id == owner.id:
        raise LendingError("You cannot borrow your own item.")

    if borrower.is_demo != owner.is_demo:
        raise LendingError(
            "Sample listings are for demonstration accounts only."
        )

    if item.is_deleted or item.is_paused:
        raise LendingError("This item is unavailable.")

    if any(r.status in ACTIVE_LOAN_STATUSES for r in requests):
        raise LendingError("This item already has an active loan.")


def validate_new_request(item, borrower, owner, requests):
    validate_eligibility(item, borrower, owner, requests)

    if any(
        r.borrower_id == borrower.id
        and r.status in OPEN_REQUEST_STATUSES
        for r in requests
    ):
        raise LendingError(
            "You already have an open request for this item."
        )


def parse_location(choice, custom):
    if choice not in LOCATIONS:
        raise LendingError("Select a valid campus location.")

    location = custom.strip() if choice == "Other" else choice

    if not location or len(location) > 120:
        raise LendingError("Enter a valid location.")

    return location


def parse_request_form(form, max_days):
    try:
        borrow_date = date.fromisoformat(
            form.get("borrow_date", "")
        )
        return_date = date.fromisoformat(
            form.get("return_date", "")
        )
    except ValueError:
        raise LendingError("Enter valid borrowing and return dates.")

    validate_dates(borrow_date, return_date, max_days)

    pickup = parse_location(
        form.get("pickup_location", ""),
        form.get("custom_pickup", ""),
    )

    if form.get("same_location") == "1":
        return_location = pickup
    else:
        return_location = parse_location(
            form.get("return_location", ""),
            form.get("custom_return", ""),
        )

    message = form.get("message", "").strip()

    if len(message) > 500:
        raise LendingError(
            "Your message must not exceed 500 characters."
        )

    return {
        "borrow_date": borrow_date,
        "return_date": return_date,
        "pickup_location": pickup,
        "return_location": return_location,
        "message": message or None,
    }
