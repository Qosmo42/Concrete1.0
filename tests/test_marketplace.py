from io import BytesIO

import pytest
from PIL import Image

from extensions import db
from models import User, Item


class FakeStorage:
    def __init__(self):
        self.files = {}

    def upload(self, path, file, file_options):
        self.files[path] = file

    def download(self, path):
        return self.files[path]

    def remove(self, paths):
        for path in paths:
            self.files.pop(path, None)


@pytest.fixture
def setup_market(app, client):
    storage = FakeStorage()
    app.config["ITEM_STORAGE_FACTORY"] = lambda: storage

    users = []

    for number in (1, 2):
        user = User(
            full_name=f"Test Student {number}",
            email=f"market{number}@example.com",
            usn=f"TESTMARKET{number}",
            department="CSE",
            role="student",
        )
        user.set_password("TestPassword123!")
        db.session.add(user)
        users.append(user)

    admin = User(
        full_name="Test Admin",
        email="marketadmin@example.com",
        role="admin",
    )
    admin.set_password("TestPassword123!")
    db.session.add(admin)

    db.session.commit()

    return client, storage, users[0], users[1], admin


def sign_in(client, user):
    with client.session_transaction() as session:
        session.clear()

    response = client.post(
        "/login",
        data={
            "email": user.email,
            "password": "TestPassword123!",
        },
        follow_redirects=False,
    )

    assert response.status_code == 302, (
        "Test login failed", response.status_code
    )

    with client.session_transaction() as session:
        assert session.get("_user_id") == user.get_id(), (
            "Authenticated session was not established"
        )


def photo():
    stream = BytesIO()
    Image.new("RGB", (100, 100), "white").save(
        stream, format="PNG"
    )
    stream.seek(0)
    return stream, "calculator.png"


def listing_data():
    return {
        "name": "Scientific Calculator",
        "description": "A working calculator for engineering students.",
        "category": "Academic Tools",
        "condition": "Good",
        "max_borrow_days": "7",
        "pickup_location": "College Library",
    }


def create_listing(client, user):
    sign_in(client, user)

    response = client.post(
        "/items/new",
        data={**listing_data(), "image": photo()},
        content_type="multipart/form-data",
    )

    assert response.status_code == 302
    assert response.headers["Location"].endswith("/dashboard"), (
        "Unexpected redirect", response.headers["Location"]
    )
    return Item.query.filter_by(owner_id=user.id).one()


def test_guest_listing_access(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    with client.session_transaction() as session:
        session.clear()

    for path in (
        "/browse",
        "/items/new",
        f"/items/{item.id}",
        f"/items/{item.id}/image",
    ):
        assert client.get(path).status_code == 302


def test_create_and_view(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    assert item.image_path in storage.files
    assert client.get("/dashboard").status_code == 200

    sign_in(client, other)

    response = client.get("/browse")
    assert b"Scientific Calculator" in response.data

    response = client.get(f"/items/{item.id}/image")
    assert response.status_code == 200
    assert response.mimetype == "image/jpeg"
    assert "no-store" in response.headers["Cache-Control"]

    assert client.get(f"/items/{item.id}").status_code == 200


def test_search_filters(setup_market):
    client, storage, owner, other, admin = setup_market
    create_listing(client, owner)

    assert b"Scientific Calculator" in client.get(
        "/browse?q=calculator"
    ).data

    assert b"Scientific Calculator" not in client.get(
        "/browse?q=nonexistent"
    ).data

    assert b"Scientific Calculator" not in client.get(
        "/browse?category=Electronics"
    ).data

    assert b"Scientific Calculator" in client.get(
        "/browse?availability=available"
    ).data


def test_owner_permissions(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    sign_in(client, other)

    assert client.get(
        f"/items/{item.id}/edit"
    ).status_code == 404

    for action in ("pause", "reactivate", "delete"):
        assert client.post(
            f"/items/{item.id}/{action}"
        ).status_code == 404

    assert not item.is_deleted


def test_edit_and_replace_photo(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    old_key = item.image_path

    response = client.post(
        f"/items/{item.id}/edit",
        data={
            **listing_data(),
            "name": "Updated Calculator",
            "image": photo(),
        },
        content_type="multipart/form-data",
    )

    assert response.status_code == 302

    db.session.refresh(item)

    assert item.name == "Updated Calculator"
    assert item.image_path != old_key
    assert old_key not in storage.files
    assert item.image_path in storage.files


def test_pause_reactivate_delete(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    key = item.image_path

    assert client.post(
        f"/items/{item.id}/pause"
    ).status_code == 302

    sign_in(client, other)

    assert client.get(
        f"/items/{item.id}"
    ).status_code == 404

    assert client.get(
        f"/items/{item.id}/image"
    ).status_code == 404

    assert b"Scientific Calculator" not in client.get(
        "/browse"
    ).data

    sign_in(client, owner)

    assert client.post(
        f"/items/{item.id}/reactivate"
    ).status_code == 302

    assert b"Scientific Calculator" in client.get(
        "/browse"
    ).data

    assert client.post(
        f"/items/{item.id}/delete"
    ).status_code == 302

    db.session.refresh(item)

    assert item.is_deleted
    assert key not in storage.files


def test_invalid_listing(setup_market):
    client, storage, owner, other, admin = setup_market
    sign_in(client, owner)

    response = client.post(
        "/items/new",
        data={**listing_data(), "max_borrow_days": "100"},
    )

    assert response.status_code == 400
    assert Item.query.count() == 0


def test_admin_dashboard(setup_market):
    client, storage, owner, other, admin = setup_market
    create_listing(client, owner)

    assert client.get("/admin").status_code == 403

    sign_in(client, admin)

    response = client.get("/admin")
    assert response.status_code == 200
    assert b"Scientific Calculator" in response.data

    assert client.get("/items/new").status_code == 403


def add_request(item, borrower, status):
    from datetime import timedelta
    from constants import campus_today
    from models import BorrowRequest

    borrowing = BorrowRequest(
        item_id=item.id,
        borrower_id=borrower.id,
        borrow_date=campus_today(),
        return_date=campus_today() + timedelta(days=3),
        pickup_location="College Library",
        return_location="College Library",
        status=status,
    )

    db.session.add(borrowing)
    db.session.commit()
    return borrowing


def test_active_loan_protection(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    add_request(item, other, "approved")

    original_name = item.name
    original_key = item.image_path

    client.post(
        f"/items/{item.id}/edit",
        data={**listing_data(), "name": "Changed name"},
    )

    for action in ("pause", "reactivate", "delete"):
        client.post(f"/items/{item.id}/{action}")

    db.session.refresh(item)

    assert item.name == original_name
    assert item.image_path == original_key
    assert not item.is_paused
    assert not item.is_deleted
    assert item.is_borrowed


@pytest.mark.parametrize("action", ["pause", "delete"])
def test_pending_request_rejection(setup_market, action):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    borrowing = add_request(item, other, "pending")

    response = client.post(f"/items/{item.id}/{action}")
    assert response.status_code == 302

    db.session.refresh(borrowing)
    assert borrowing.status == "rejected"


def test_storage_upload_failure(setup_market, monkeypatch):
    client, storage, owner, other, admin = setup_market
    sign_in(client, owner)

    def fail(*args, **kwargs):
        raise RuntimeError("Simulated storage failure")

    monkeypatch.setattr(storage, "upload", fail)

    response = client.post(
        "/items/new",
        data={**listing_data(), "image": photo()},
        content_type="multipart/form-data",
    )

    assert response.status_code == 400
    assert Item.query.count() == 0


def test_failed_photo_replacement(setup_market, monkeypatch):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)
    old_key = item.image_path
    old_name = item.name

    def fail(*args, **kwargs):
        raise RuntimeError("Simulated storage failure")

    monkeypatch.setattr(storage, "upload", fail)

    response = client.post(
        f"/items/{item.id}/edit",
        data={
            **listing_data(),
            "name": "Changed name",
            "image": photo(),
        },
        content_type="multipart/form-data",
    )

    assert response.status_code == 400

    db.session.refresh(item)
    assert item.image_path == old_key
    assert item.name == old_name
    assert old_key in storage.files


def test_missing_image_rejected(setup_market):
    client, storage, owner, other, admin = setup_market
    sign_in(client, owner)

    response = client.post(
        "/items/new",
        data=listing_data(),
    )

    assert response.status_code == 400
    assert Item.query.count() == 0


def test_inactive_owner_hidden(setup_market):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    owner.is_active = False
    db.session.commit()

    sign_in(client, other)

    assert b"Scientific Calculator" not in client.get(
        "/browse"
    ).data

    assert client.get(
        f"/items/{item.id}"
    ).status_code == 404

    assert client.get(
        f"/items/{item.id}/image"
    ).status_code == 404


def test_csrf_listing_protection(setup_market, app):
    client, storage, owner, other, admin = setup_market
    item = create_listing(client, owner)

    app.config["WTF_CSRF_ENABLED"] = True

    try:
        response = client.post(f"/items/{item.id}/delete")
        assert response.status_code == 400
        db.session.refresh(item)
        assert not item.is_deleted
    finally:
        app.config["WTF_CSRF_ENABLED"] = False
