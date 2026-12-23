import pytest

from extensions import db

from test_marketplace import (
    setup_market,
    sign_in,
    create_listing,
    add_request,
)


def test_admin_tabs_and_search(setup_market):
    client, storage, owner, other, admin = setup_market
    create_listing(client, owner)

    sign_in(client, admin)

    for tab in ("students", "listings", "transactions"):
        assert client.get(
            f"/admin?tab={tab}"
        ).status_code == 200

    response = client.get(
        "/admin?tab=students&q=TESTMARKET1"
    )

    assert b"Test Student 1" in response.data
    assert b"Test Student 2" not in response.data


@pytest.mark.parametrize("participant", ["owner", "borrower"])
def test_active_loan_blocks_deactivation(
    setup_market, participant
):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = add_request(item, other, "approved")

    target = owner if participant == "owner" else other

    sign_in(client, admin)

    client.post(
        f"/admin/users/{target.id}/deactivate"
    )

    db.session.refresh(target)
    db.session.refresh(borrowing)

    assert target.is_active
    assert borrowing.status == "approved"


def test_active_loan_blocks_removal(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = add_request(item, other, "approved")

    sign_in(client, admin)

    client.post(
        f"/admin/items/{item.id}/remove",
        data={"reason": "Test moderation"},
    )

    db.session.refresh(item)
    db.session.refresh(borrowing)

    assert not item.is_deleted
    assert borrowing.status == "approved"


@pytest.mark.parametrize(
    "participant, expected",
    [("owner", "rejected"), ("borrower", "cancelled")],
)
def test_deactivation_resolves_pending_requests(
    setup_market, participant, expected
):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = add_request(item, other, "pending")

    target = owner if participant == "owner" else other
    version = target.session_version

    sign_in(client, admin)

    assert client.post(
        f"/admin/users/{target.id}/deactivate"
    ).status_code == 302

    db.session.refresh(target)
    db.session.refresh(borrowing)

    assert not target.is_active
    assert target.session_version == version + 1
    assert borrowing.status == expected

    assert client.post(
        f"/admin/users/{target.id}/reactivate"
    ).status_code == 302

    db.session.refresh(target)
    db.session.refresh(borrowing)

    assert target.is_active
    assert borrowing.status == expected


def test_admin_removal(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = add_request(item, other, "pending")

    key = item.image_path

    sign_in(client, admin)

    assert client.post(
        f"/admin/items/{item.id}/remove",
        data={"reason": "Inappropriate listing"},
    ).status_code == 302

    db.session.refresh(item)
    db.session.refresh(borrowing)

    assert item.is_deleted
    assert item.removal_reason == "Inappropriate listing"
    assert item.image_path is None
    assert borrowing.status == "rejected"
    assert key not in storage.files


def test_removal_requires_reason(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    sign_in(client, admin)

    client.post(
        f"/admin/items/{item.id}/remove",
        data={"reason": ""},
    )

    db.session.refresh(item)
    assert not item.is_deleted


def test_student_cannot_moderate(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    assert client.post(
        f"/admin/users/{other.id}/deactivate"
    ).status_code == 403

    assert client.post(
        f"/admin/items/{item.id}/remove",
        data={"reason": "Unauthorized"},
    ).status_code == 403

    db.session.refresh(item)
    db.session.refresh(other)

    assert not item.is_deleted
    assert other.is_active
