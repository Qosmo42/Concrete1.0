from datetime import timedelta

import pytest

from extensions import db
from models import User, BorrowRequest
from constants import campus_today

from test_marketplace import (
    setup_market,
    sign_in,
    create_listing,
    add_request,
)


def request_data(**changes):
    today = campus_today()

    data = {
        "borrow_date": today.isoformat(),
        "return_date": (
            today + timedelta(days=3)
        ).isoformat(),
        "pickup_location": "College Library",
        "same_location": "1",
        "message": "Needed for an assignment.",
    }

    data.update(changes)
    return data


def submit_request(client, item, borrower):
    sign_in(client, borrower)

    response = client.post(
        f"/items/{item.id}/borrow",
        data=request_data(),
    )

    assert response.status_code == 302

    return BorrowRequest.query.filter_by(
        item_id=item.id,
        borrower_id=borrower.id,
    ).one()


def third_student():
    user = User(
        full_name="Third Test Student",
        email="third@example.com",
        usn="TESTMARKET3",
        department="CSE",
        role="student",
    )

    user.set_password("TestPassword123!")
    db.session.add(user)
    db.session.commit()

    return user


def test_borrow_form_and_submission(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    sign_in(client, other)

    assert client.get(
        f"/items/{item.id}/borrow"
    ).status_code == 200

    borrowing = submit_request(client, item, other)

    assert borrowing.status == "pending"
    assert borrowing.pickup_location == "College Library"
    assert borrowing.return_location == "College Library"
    assert borrowing.message == "Needed for an assignment."
    assert item.is_available

    assert client.get("/dashboard").status_code == 200


def test_cannot_borrow_own_item(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    response = client.post(
        f"/items/{item.id}/borrow",
        data=request_data(),
    )

    assert response.status_code == 400
    assert BorrowRequest.query.count() == 0


def test_duplicate_request_blocked(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    submit_request(client, item, other)

    response = client.post(
        f"/items/{item.id}/borrow",
        data=request_data(),
    )

    assert response.status_code == 400
    assert BorrowRequest.query.count() == 1


@pytest.mark.parametrize(
    "case",
    ["past", "same_day", "too_long", "invalid_date",
     "invalid_location", "empty_custom", "long_message"],
)
def test_invalid_request(setup_market, case):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    sign_in(client, other)
    today = campus_today()

    changes = {
        "past": {
            "borrow_date": (
                today - timedelta(days=1)
            ).isoformat(),
        },
        "same_day": {
            "return_date": today.isoformat(),
        },
        "too_long": {
            "return_date": (
                today + timedelta(days=8)
            ).isoformat(),
        },
        "invalid_date": {
            "borrow_date": "invalid",
        },
        "invalid_location": {
            "pickup_location": "Invalid",
        },
        "empty_custom": {
            "pickup_location": "Other",
            "custom_pickup": "",
        },
        "long_message": {
            "message": "x" * 501,
        },
    }

    response = client.post(
        f"/items/{item.id}/borrow",
        data=request_data(**changes[case]),
    )

    assert response.status_code == 400
    assert BorrowRequest.query.count() == 0


def test_demo_real_separation(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    owner.is_demo = True
    db.session.commit()

    sign_in(client, other)

    response = client.post(
        f"/items/{item.id}/borrow",
        data=request_data(),
    )

    assert response.status_code in (400, 403, 404)
    assert BorrowRequest.query.count() == 0


def test_complete_borrowing_lifecycle(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = submit_request(client, item, other)

    sign_in(client, owner)

    assert client.post(
        f"/requests/{borrowing.id}/approve"
    ).status_code == 302

    db.session.refresh(borrowing)
    db.session.refresh(item)

    assert borrowing.status == "approved"
    assert borrowing.approved_at is not None
    assert not item.is_available

    assert client.get("/dashboard").status_code == 200

    sign_in(client, other)

    assert client.post(
        f"/requests/{borrowing.id}/request-return"
    ).status_code == 302

    db.session.refresh(borrowing)

    assert borrowing.status == "return_requested"
    assert borrowing.return_requested_at is not None
    assert not item.is_available

    sign_in(client, owner)

    assert client.post(
        f"/requests/{borrowing.id}/confirm-return"
    ).status_code == 302

    db.session.refresh(borrowing)
    db.session.refresh(item)

    assert borrowing.status == "completed"
    assert borrowing.completed_at is not None
    assert item.is_available

    assert client.get("/dashboard").status_code == 200


def test_competing_requests(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    third = third_student()

    first = submit_request(client, item, other)
    second = submit_request(client, item, third)

    sign_in(client, owner)

    client.post(f"/requests/{first.id}/approve")

    db.session.refresh(first)
    db.session.refresh(second)

    assert first.status == "approved"
    assert second.status == "rejected"

    client.post(f"/requests/{second.id}/approve")

    db.session.refresh(second)

    assert second.status == "rejected"


@pytest.mark.parametrize(
    "action, expected",
    [("cancel", "cancelled"), ("reject", "rejected")],
)
def test_pending_actions(setup_market, action, expected):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = submit_request(client, item, other)

    sign_in(
        client,
        other if action == "cancel" else owner,
    )

    assert client.post(
        f"/requests/{borrowing.id}/{action}"
    ).status_code == 302

    db.session.refresh(borrowing)

    assert borrowing.status == expected
    assert item.is_available


def test_unauthorized_actions(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = submit_request(client, item, other)

    assert client.post(
        f"/requests/{borrowing.id}/approve"
    ).status_code == 403

    sign_in(client, owner)

    assert client.post(
        f"/requests/{borrowing.id}/cancel"
    ).status_code == 403

    third = third_student()
    sign_in(client, third)

    assert client.post(
        f"/requests/{borrowing.id}/reject"
    ).status_code == 403

    sign_in(client, admin)

    assert client.post(
        f"/requests/{borrowing.id}/approve"
    ).status_code == 403

    db.session.refresh(borrowing)
    assert borrowing.status == "pending"


def test_invalid_status_transition(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = submit_request(client, item, other)

    client.post(
        f"/requests/{borrowing.id}/request-return"
    )

    db.session.refresh(borrowing)
    assert borrowing.status == "pending"


def test_overdue_detection(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    borrowing = add_request(item, other, "approved")

    borrowing.borrow_date = (
        campus_today() - timedelta(days=5)
    )
    borrowing.return_date = (
        campus_today() - timedelta(days=2)
    )

    db.session.commit()

    assert borrowing.is_overdue
    assert borrowing.overdue_days == 2

    sign_in(client, admin)

    response = client.get(
        "/admin?tab=transactions&overdue=1"
    )

    assert response.status_code == 200
    assert b"Scientific Calculator" in response.data


def test_borrowing_csrf(setup_market, app):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    sign_in(client, other)

    app.config["WTF_CSRF_ENABLED"] = True

    try:
        response = client.post(
            f"/items/{item.id}/borrow",
            data=request_data(),
        )

        assert response.status_code == 400
        assert BorrowRequest.query.count() == 0
    finally:
        app.config["WTF_CSRF_ENABLED"] = False
