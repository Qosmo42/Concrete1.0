from pathlib import Path
from datetime import timedelta
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import app
from extensions import db
from models import User, Item, BorrowRequest
from constants import campus_today
from utils.lending import lock_users, lock_item, lock_requests

SAMPLES = [
    ("Engineering Mathematics Textbook", 2, "pending", 0, 3),
    ("Engineering Mathematics Textbook", 3, "pending", 0, 5),
    ("Scientific Calculator", 4, "approved", -3, 0),
    ("USB Keyboard", 6, "approved", -5, -2),
    ("Engineering Drawing Kit", 5, "return_requested", -2, 1),
    ("Geometry Box", 2, "completed", -5, -3),
    ("Badminton Racket", 4, "rejected", -2, 0),
    ("Basketball", 5, "cancelled", -2, 0),
]

with app.app_context():
    today = campus_today()
    created = 0
    skipped = 0

    try:
        students = {}

        for n in range(1, 7):
            user = User.query.filter_by(
                email=f"shareshelf.demo{n}@example.com",
                is_demo=True,
                is_active=True,
                role="student",
            ).one()

            students[n] = user

        for index, sample in enumerate(SAMPLES, 1):
            name, borrower_number, status, start, end = sample

            item = Item.query.join(User).filter(
                Item.name == name,
                Item.is_deleted.is_(False),
                Item.is_paused.is_(False),
                User.is_demo.is_(True),
                User.is_active.is_(True),
            ).one()

            borrower = students[borrower_number]

            assert item.owner_id != borrower.id
            assert 0 < end - start <= item.max_borrow_days

            lock_users(item.owner_id, borrower.id)
            lock_item(item.id)
            lock_requests(item.id)

            marker = f"[ShareShelf demo transaction {index}]"

            existing = BorrowRequest.query.filter_by(
                item_id=item.id,
                borrower_id=borrower.id,
                message=marker,
            ).first()

            if existing:
                print("Already exists:", name, status)
                skipped += 1
                continue

            conflict = BorrowRequest.query.filter(
                BorrowRequest.item_id == item.id,
                BorrowRequest.status.in_(
                    ["pending", "approved", "return_requested"]
                ),
                ~BorrowRequest.message.in_([
                    f"[ShareShelf demo transaction {n}]"
                    for n in range(1, 9)
                ]) | BorrowRequest.message.is_(None),
            ).first()

            if conflict:
                raise RuntimeError(
                    f"Existing borrowing activity on {name}; stopping safely."
                )

            active = BorrowRequest.query.filter(
                BorrowRequest.item_id == item.id,
                BorrowRequest.status.in_(
                    ["approved", "return_requested"]
                ),
            ).first()

            if active:
                raise RuntimeError(f"Active loan on {name}; stopping safely.")

            borrowing = BorrowRequest(
                item_id=item.id,
                borrower_id=borrower.id,
                borrow_date=today + timedelta(days=start),
                return_date=today + timedelta(days=end),
                pickup_location=item.pickup_location or "College Library",
                return_location="College Library",
                message=marker,
                status=status,
            )

            db.session.add(borrowing)
            db.session.flush()
            created += 1

            print("Prepared:", name, "-", status)

        db.session.commit()

    except Exception:
        db.session.rollback()
        raise

    print("\n===== DEMO TRANSACTIONS COMPLETE =====")
    print("Created:", created)
    print("Already exists:", skipped)
    print("Real user accounts and listings were not modified.")
