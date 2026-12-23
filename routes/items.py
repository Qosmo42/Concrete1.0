from io import BytesIO

from flask import (
    Blueprint, render_template, request, redirect,
    url_for, flash, abort, send_file,
)
from flask_login import login_required, current_user
from sqlalchemy import or_
from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from models import Item, User, BorrowRequest
from constants import (
    CATEGORIES, CONDITIONS, LOCATIONS,
    MAX_BORROW_DAYS, ACTIVE_LOAN_STATUSES,
)
from utils.permissions import student_required
from utils.storage import (
    save_item_image, read_item_image, delete_item_image,
    ImageValidationError, StorageError,
)

from utils.lending import lock_users, lock_item, lock_requests

bp = Blueprint("items", __name__)


def visible_items():
    return Item.query.join(
        User, Item.owner_id == User.id
    ).filter(
        Item.is_deleted.is_(False),
        Item.is_paused.is_(False),
        User.is_active.is_(True),
    )


def owned_item(item_id):
    actor_id = current_user.id
    users = lock_users(actor_id)

    if not users[actor_id].is_active:
        abort(403)

    item = Item.query.filter_by(
        id=item_id,
        owner_id=actor_id,
        is_deleted=False,
    ).first_or_404()

    item = lock_item(item.id)

    if item.is_deleted or item.owner_id != actor_id:
        abort(404)

    lock_requests(item.id)
    db.session.expire(item, ["requests"])

    return item


def accessible_item(item_id):
    item = db.get_or_404(Item, item_id)

    if item.is_deleted:
        abort(404)

    if not (
        item.is_visible
        or item.owner_id == current_user.id
        or current_user.is_admin
    ):
        abort(404)

    return item


def reject_pending(item):
    for borrowing in item.requests:
        if borrowing.status == "pending":
            borrowing.status = "rejected"


def validate_listing():
    data = {
        "name": request.form.get("name", "").strip(),
        "description": request.form.get(
            "description", ""
        ).strip(),
        "category": request.form.get("category", ""),
        "condition": request.form.get("condition", ""),
        "pickup_location": request.form.get(
            "pickup_location", ""
        ).strip(),
    }

    errors = []

    if not 2 <= len(data["name"]) <= 120:
        errors.append("Item name must contain 2-120 characters.")

    if not 10 <= len(data["description"]) <= 2000:
        errors.append("Description must contain 10-2000 characters.")

    if data["category"] not in CATEGORIES:
        errors.append("Select a valid category.")

    if data["condition"] not in CONDITIONS:
        errors.append("Select a valid condition.")

    try:
        days = int(request.form.get("max_borrow_days", ""))
        if not 1 <= days <= MAX_BORROW_DAYS:
            raise ValueError
        data["max_borrow_days"] = days
    except ValueError:
        errors.append("Borrowing duration must be 1-90 days.")

    location = data["pickup_location"]

    if location == "Other":
        location = request.form.get(
            "custom_location", ""
        ).strip()

        if not location or len(location) > 120:
            errors.append("Enter a valid custom pickup location.")

    elif location and location not in LOCATIONS:
        errors.append("Select a valid pickup location.")

    data["pickup_location"] = location or None

    return data, errors


def listing_form(item=None):
    return render_template(
        "items/form.html",
        item=item,
        categories=CATEGORIES,
        conditions=CONDITIONS,
        locations=LOCATIONS,
    )


@bp.get("/")
def landing():
    return render_template("landing.html")


@bp.get("/browse")
@login_required
def browse():
    q = request.args.get("q", "").strip()[:120]
    category = request.args.get("category", "")
    availability = request.args.get("availability", "")
    sort = request.args.get("sort", "newest")

    query = visible_items().options(
        joinedload(Item.owner),
        selectinload(Item.requests),
    )

    if q:
        query = query.filter(or_(
            Item.name.icontains(q, autoescape=True),
            Item.description.icontains(q, autoescape=True),
            Item.category.icontains(q, autoescape=True),
        ))

    if category in CATEGORIES:
        query = query.filter(Item.category == category)

    active = Item.requests.any(
        BorrowRequest.status.in_(ACTIVE_LOAN_STATUSES)
    )

    if availability == "available":
        query = query.filter(~active)
    elif availability == "borrowed":
        query = query.filter(active)

    if sort == "name":
        query = query.order_by(Item.name.asc(), Item.id.asc())
    else:
        query = query.order_by(
            Item.created_at.desc(), Item.id.desc()
        )

    return render_template(
        "browse.html",
        items=query.all(),
        categories=CATEGORIES,
        q=q,
        category=category,
        availability=availability,
        sort=sort,
    )


@bp.get("/items/<int:item_id>")
@login_required
def detail(item_id):
    return render_template(
        "items/detail.html",
        item=accessible_item(item_id),
    )


@bp.get("/items/<int:item_id>/image")
@login_required
def image(item_id):
    item = accessible_item(item_id)

    try:
        content = read_item_image(item.image_path)
    except StorageError:
        abort(404)

    response = send_file(
        BytesIO(content),
        mimetype="image/jpeg",
        max_age=0,
    )

    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"

    return response


@bp.route("/items/new", methods=["GET", "POST"])
@student_required
def create():
    if request.method == "GET":
        return listing_form()

    data, errors = validate_listing()
    photo = request.files.get("image")

    if not photo or not photo.filename:
        errors.append("An item photo is required.")

    if errors:
        for error in errors:
            flash(error, "danger")
        return listing_form(), 400

    try:
        key = save_item_image(photo, current_user.id)
    except (ImageValidationError, StorageError) as error:
        flash(str(error), "danger")
        return listing_form(), 400

    try:
        actor_id = current_user.id
        users = lock_users(actor_id)

        if not users[actor_id].is_active:
            raise ValueError("Account inactive")

        item = Item(
            owner_id=actor_id,
            image_path=key,
            **data,
        )

        db.session.add(item)
        db.session.commit()

    except Exception:
        db.session.rollback()
        delete_item_image(key)
        flash("Listing could not be saved. Try again.", "danger")
        return listing_form(), 500

    flash("Your item has been listed!", "success")
    return redirect(url_for("dashboard.index"))


@bp.route(
    "/items/<int:item_id>/edit",
    methods=["GET", "POST"],
)
@student_required
def edit(item_id):
    item = owned_item(item_id)

    if item.is_borrowed:
        flash("An actively borrowed item cannot be edited.", "warning")
        return redirect(url_for("dashboard.index"))

    if request.method == "GET":
        return listing_form(item)

    data, errors = validate_listing()

    if errors:
        for error in errors:
            flash(error, "danger")
        return listing_form(item), 400

    photo = request.files.get("image")
    old_key = item.image_path
    new_key = None

    if photo and photo.filename:
        try:
            new_key = save_item_image(photo, current_user.id)
        except (ImageValidationError, StorageError) as error:
            flash(str(error), "danger")
            return listing_form(item), 400

    try:
        for field, value in data.items():
            setattr(item, field, value)

        if new_key:
            item.image_path = new_key

        db.session.commit()

    except Exception:
        db.session.rollback()

        if new_key:
            delete_item_image(new_key)

        flash("Changes could not be saved.", "danger")
        return listing_form(item), 500

    if new_key:
        delete_item_image(old_key)

    flash("Listing updated.", "success")
    return redirect(url_for("dashboard.index"))


@bp.post("/items/<int:item_id>/pause")
@student_required
def pause(item_id):
    item = owned_item(item_id)

    if item.is_borrowed:
        flash("An actively borrowed item cannot be paused.", "warning")
    else:
        item.is_paused = True
        reject_pending(item)
        db.session.commit()
        flash("Listing paused.", "success")

    return redirect(url_for("dashboard.index"))


@bp.post("/items/<int:item_id>/reactivate")
@student_required
def reactivate(item_id):
    item = owned_item(item_id)

    if item.is_borrowed:
        flash("An actively borrowed item cannot be changed.", "warning")
    else:
        item.is_paused = False
        db.session.commit()
        flash("Listing is visible again.", "success")

    return redirect(url_for("dashboard.index"))


@bp.post("/items/<int:item_id>/delete")
@student_required
def delete(item_id):
    item = owned_item(item_id)

    if item.is_borrowed:
        flash("An actively borrowed item cannot be deleted.", "warning")
        return redirect(url_for("dashboard.index"))

    old_key = item.image_path

    item.is_deleted = True
    item.is_paused = True
    item.image_path = None

    reject_pending(item)
    db.session.commit()

    delete_item_image(old_key)

    flash("Listing removed.", "success")
    return redirect(url_for("dashboard.index"))
