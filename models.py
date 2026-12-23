from datetime import datetime, timezone

from flask_login import UserMixin
from sqlalchemy import CheckConstraint, Index, text
from werkzeug.security import (
    generate_password_hash,
    check_password_hash,
)

from extensions import db
from constants import (
    ROLES,
    CATEGORIES,
    CONDITIONS,
    DEPARTMENTS,
    REQUEST_STATUSES,
    ACTIVE_LOAN_STATUSES,
    MAX_BORROW_DAYS,
    campus_today,
)


def utc_now():
    return datetime.now(timezone.utc)


def sql_choices(values):
    return ", ".join(
        "'" + value.replace("'", "''") + "'"
        for value in values
    )


class User(UserMixin, db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(100), nullable=False)
    email = db.Column(
        db.String(254), unique=True, nullable=False
    )
    usn = db.Column(db.String(40), unique=True)
    department = db.Column(db.String(60))
    password_hash = db.Column(db.Text, nullable=False)

    role = db.Column(
        db.String(10), nullable=False, default="student"
    )
    is_active = db.Column(
        db.Boolean, nullable=False, default=True
    )
    is_demo = db.Column(
        db.Boolean, nullable=False, default=False
    )
    session_version = db.Column(
        db.Integer, nullable=False, default=0
    )
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utc_now,
    )

    items = db.relationship(
        "Item", back_populates="owner",
        passive_deletes=True,
    )
    borrow_requests = db.relationship(
        "BorrowRequest", back_populates="borrower",
        passive_deletes=True,
    )

    __table_args__ = (
        CheckConstraint(
            f"role IN ({sql_choices(ROLES)})",
            name="ck_users_role",
        ),
        CheckConstraint(
            "role = 'admin' OR "
            "(usn IS NOT NULL AND department IS NOT NULL)",
            name="ck_users_student_fields",
        ),
        CheckConstraint(
            f"department IS NULL OR department IN "
            f"({sql_choices(DEPARTMENTS)})",
            name="ck_users_department",
        ),
        CheckConstraint(
            "email = lower(trim(email))",
            name="ck_users_email_normalized",
        ),
        CheckConstraint(
            "usn IS NULL OR usn = upper(trim(usn))",
            name="ck_users_usn_normalized",
        ),
        CheckConstraint(
            "session_version >= 0",
            name="ck_users_session_version",
        ),
    )

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(
            self.password_hash, password
        )

    def get_id(self):
        return f"{self.id}:{self.session_version}"

    @property
    def display_name(self):
        return self.full_name.split()[0]

    @property
    def is_admin(self):
        return self.role == "admin"


class Item(db.Model):
    __tablename__ = "items"

    id = db.Column(db.Integer, primary_key=True)

    owner_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(60), nullable=False)
    condition = db.Column(db.String(20), nullable=False)
    image_path = db.Column(db.String(512))

    max_borrow_days = db.Column(
        db.Integer, nullable=False, default=7
    )
    pickup_location = db.Column(db.String(120))

    is_paused = db.Column(
        db.Boolean, nullable=False, default=False
    )
    is_deleted = db.Column(
        db.Boolean, nullable=False, default=False
    )
    removal_reason = db.Column(db.Text)

    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utc_now,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    owner = db.relationship(
        "User", back_populates="items"
    )
    requests = db.relationship(
        "BorrowRequest", back_populates="item",
        passive_deletes=True,
    )

    __table_args__ = (
        CheckConstraint(
            f"category IN ({sql_choices(CATEGORIES)})",
            name="ck_items_category",
        ),
        CheckConstraint(
            f"condition IN ({sql_choices(CONDITIONS)})",
            name="ck_items_condition",
        ),
        CheckConstraint(
            f"max_borrow_days BETWEEN 1 AND {MAX_BORROW_DAYS}",
            name="ck_items_duration",
        ),
        CheckConstraint(
            "is_deleted OR image_path IS NOT NULL",
            name="ck_items_image_required",
        ),
    )

    @property
    def is_visible(self):
        return (
            not self.is_deleted
            and not self.is_paused
            and self.owner.is_active
        )

    @property
    def is_borrowed(self):
        return any(
            request.status in ACTIVE_LOAN_STATUSES
            for request in self.requests
        )

    @property
    def is_available(self):
        return self.is_visible and not self.is_borrowed

    @property
    def is_demo(self):
        return self.owner.is_demo


class BorrowRequest(db.Model):
    __tablename__ = "borrow_requests"

    id = db.Column(db.Integer, primary_key=True)

    item_id = db.Column(
        db.Integer,
        db.ForeignKey("items.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    borrower_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    borrow_date = db.Column(db.Date, nullable=False)
    return_date = db.Column(db.Date, nullable=False)

    pickup_location = db.Column(
        db.String(120), nullable=False
    )
    return_location = db.Column(
        db.String(120), nullable=False
    )
    message = db.Column(db.Text)

    status = db.Column(
        db.String(20),
        nullable=False,
        default="pending",
        index=True,
    )

    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utc_now,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    approved_at = db.Column(db.DateTime(timezone=True))
    return_requested_at = db.Column(
        db.DateTime(timezone=True)
    )
    completed_at = db.Column(db.DateTime(timezone=True))

    item = db.relationship(
        "Item", back_populates="requests"
    )
    borrower = db.relationship(
        "User", back_populates="borrow_requests"
    )

    __table_args__ = (
        CheckConstraint(
            f"status IN ({sql_choices(REQUEST_STATUSES)})",
            name="ck_requests_status",
        ),
        CheckConstraint(
            "return_date > borrow_date",
            name="ck_requests_dates",
        ),
        Index(
            "uq_requests_active_item",
            "item_id",
            unique=True,
            postgresql_where=text(
                "status IN ('approved', 'return_requested')"
            ),
            sqlite_where=text(
                "status IN ('approved', 'return_requested')"
            ),
        ),
        Index(
            "uq_requests_open_borrower_item",
            "item_id",
            "borrower_id",
            unique=True,
            postgresql_where=text(
                "status IN "
                "('pending', 'approved', 'return_requested')"
            ),
            sqlite_where=text(
                "status IN "
                "('pending', 'approved', 'return_requested')"
            ),
        ),
    )

    @property
    def lender(self):
        return self.item.owner

    @property
    def is_overdue(self):
        return (
            self.status in ACTIVE_LOAN_STATUSES
            and self.return_date < campus_today()
        )

    @property
    def overdue_days(self):
        if not self.is_overdue:
            return 0
        return (campus_today() - self.return_date).days
