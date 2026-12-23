import os
from pathlib import Path
from uuid import uuid4
from datetime import timedelta
from threading import Barrier
from concurrent.futures import ThreadPoolExecutor
import sys

from sqlalchemy.engine import URL
from sqlalchemy.exc import IntegrityError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Explicitly isolate all database and storage configuration.
socket = Path(os.environ["SS_TEST_PG"]).resolve()

assert socket.parent == Path("/tmp").resolve()
assert socket.name.startswith("shareshelf-pg.")
assert (socket / ".s.PGSQL.55432").exists()

url = URL.create(
    "postgresql+psycopg",
    username="shareshelf_test",
    database="shareshelf_test",
    query={"host": str(socket), "port": "55432"},
)

os.environ.update({
    "APP_ENV": "testing",
    "DATABASE_URL": url.render_as_string(hide_password=False),
    "SECRET_KEY": "isolated-postgresql-test-only",
    "SUPABASE_URL": "",
    "SUPABASE_SECRET_KEY": "",
})

from app import create_app
from extensions import db
from models import User, Item, BorrowRequest
from constants import campus_today

app = create_app({
    "TESTING": True,
    "WTF_CSRF_ENABLED": False,
    "RATELIMIT_ENABLED": False,
    "SESSION_COOKIE_SECURE": False,
})

def prepare():
    token = uuid4().hex[:12]

    with app.app_context():
        assert db.engine.url.database == "shareshelf_test"
        assert db.engine.url.query["host"] == str(socket)

        db.create_all()

        users = []
        for n in range(3):
            user = User(
                full_name=f"Concurrency Student {n}",
                email=f"test-{token}-{n}@example.com",
                usn=f"PG-{token.upper()}-{n}",
                department="CSE",
                role="student",
            )
            user.set_password("IsolatedTest123!")
            db.session.add(user)
            users.append(user)

        db.session.flush()

        item = Item(
            owner_id=users[0].id,
            name="Concurrency Test Calculator",
            description="Isolated database testing item.",
            category="Academic Tools",
            condition="Good",
            image_path="test-only.jpg",
            max_borrow_days=7,
        )
        db.session.add(item)
        db.session.flush()

        requests = []
        for borrower in users[1:]:
            borrowing = BorrowRequest(
                item_id=item.id,
                borrower_id=borrower.id,
                borrow_date=campus_today(),
                return_date=campus_today() + timedelta(days=3),
                pickup_location="College Library",
                return_location="College Library",
                status="pending",
            )
            db.session.add(borrowing)
            requests.append(borrowing)

        db.session.commit()

        return (
            users[0].email,
            item.id,
            [r.id for r in requests],
        )

def test_concurrent_approval():
    email, item_id, ids = prepare()
    barrier = Barrier(2)

    def approve(request_id):
        with app.test_client() as client:
            response = client.post("/login", data={
                "email": email,
                "password": "IsolatedTest123!",
            })
            assert response.status_code == 302

            with client.session_transaction() as session:
                assert session.get("_user_id")

            barrier.wait(timeout=15)

            response = client.post(
                f"/requests/{request_id}/approve"
            )
            return response.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(approve, ids))

    assert responses == [302, 302], responses

    with app.app_context():
        rows = BorrowRequest.query.filter_by(
            item_id=item_id
        ).all()

        statuses = sorted(r.status for r in rows)

        assert statuses == ["approved", "rejected"], statuses

        print("PASS: simultaneous approvals")
        print("Final statuses:", statuses)

        rejected = next(
            r for r in rows if r.status == "rejected"
        )
        rejected.status = "approved"

        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            print("PASS: database blocks duplicate active loans")
        else:
            raise AssertionError("Duplicate active loan accepted")

        statuses = sorted(
            r.status for r in BorrowRequest.query.filter_by(
                item_id=item_id
            ).all()
        )

        assert statuses == ["approved", "rejected"]
        print("PASS: transaction rollback preserves data")

for n in range(5):
    print(f"\n===== CONCURRENCY ROUND {n + 1}/5 =====")
    test_concurrent_approval()

print("\nALL POSTGRESQL CONCURRENCY CHECKS PASSED")


def test_conflicting_action(action):
    email, item_id, ids = prepare()

    with app.app_context():
        owner = User.query.filter_by(email=email).one()
        owner_id = owner.id

        admin = User(
            full_name="Concurrency Admin",
            email=f"admin-{uuid4().hex}@example.com",
            role="admin",
        )
        admin.set_password("IsolatedTest123!")
        db.session.add(admin)
        db.session.commit()
        admin_email = admin.email

    barrier = Barrier(2)

    def perform(credentials, path):
        with app.test_client() as client:
            response = client.post("/login", data={
                "email": credentials,
                "password": "IsolatedTest123!",
            })
            assert response.status_code == 302

            with client.session_transaction() as session:
                assert session.get("_user_id")

            barrier.wait(timeout=15)
            return client.post(path).status_code

    if action == "deactivate":
        second_email = admin_email
        second_path = f"/admin/users/{owner_id}/deactivate"
    else:
        second_email = email
        second_path = f"/items/{item_id}/pause"

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(
            perform, email, f"/requests/{ids[0]}/approve"
        )
        second = pool.submit(
            perform, second_email, second_path
        )

        assert first.result(timeout=30) in (302, 403)
        assert second.result(timeout=30) == 302

    with app.app_context():
        item = db.session.get(Item, item_id)
        owner = db.session.get(User, owner_id)

        statuses = sorted(
            r.status for r in BorrowRequest.query.filter_by(
                item_id=item_id
            ).all()
        )

        if "approved" in statuses:
            assert owner.is_active
            assert not item.is_paused
            assert statuses == ["approved", "rejected"]
        else:
            assert statuses == ["rejected", "rejected"]

            if action == "deactivate":
                assert not owner.is_active
            else:
                assert item.is_paused

        print(f"PASS: approval versus {action}")


def test_stale_session():
    email, item_id, ids = prepare()

    with app.test_client() as client:
        response = client.post("/login", data={
            "email": email,
            "password": "IsolatedTest123!",
        })
        assert response.status_code == 302

        with client.session_transaction() as session:
            assert session.get("_user_id")

        with app.app_context():
            user = User.query.filter_by(email=email).one()
            user.session_version += 2
            db.session.commit()

        response = client.post(f"/requests/{ids[0]}/approve")
        assert response.status_code in (302, 403)

    with app.app_context():
        assert db.session.get(
            BorrowRequest, ids[0]
        ).status == "pending"

    print("PASS: outdated session cannot approve requests")


for action in ("deactivate", "pause"):
    for _ in range(3):
        test_conflicting_action(action)

test_stale_session()

print("\nADDITIONAL POSTGRESQL CHECKS PASSED")
