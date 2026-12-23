from flask import (
    Blueprint,
    render_template,
    request,
    redirect,
    url_for,
    flash,
    session,
)
from flask_login import (
    current_user,
    login_user,
    logout_user,
    login_required,
    fresh_login_required,
)
from sqlalchemy.exc import IntegrityError

from extensions import db, limiter
from models import User
from constants import DEPARTMENTS, MAX_PASSWORD_LENGTH
from utils.validators import (
    normalize_email,
    validate_profile,
    validate_password,
    safe_redirect,
)

bp = Blueprint("auth", __name__)


def account_destination():
    if current_user.role == "admin":
        return url_for("admin.index")
    return url_for("dashboard.index")


@bp.route("/register", methods=["GET", "POST"])
@limiter.limit("10 per hour", methods=["POST"])
def register():
    if current_user.is_authenticated:
        return redirect(account_destination())

    values = {}

    if request.method == "POST":
        name = request.form.get("full_name", "").strip()
        raw_email = request.form.get("email", "").strip()
        email = normalize_email(raw_email)
        usn = request.form.get("usn", "").strip().upper()
        department = request.form.get("department", "")
        password = request.form.get("password", "")
        confirmation = request.form.get("confirm_password", "")

        values = {
            "full_name": name,
            "email": raw_email,
            "usn": usn,
            "department": department,
        }

        errors = validate_profile(name, department)
        errors += validate_password(password, confirmation)

        if not email or len(email) > 254:
            errors.append("Enter a valid email address.")

        if not 1 <= len(usn) <= 40:
            errors.append("Enter a valid USN.")

        if usn.startswith("DEMO-"):
            errors.append("This USN prefix is reserved.")

        if raw_email.lower().endswith("@example.invalid"):
            errors.append("This email domain is reserved.")

        if not errors:
            existing = User.query.filter(
                (User.email == email) | (User.usn == usn)
            ).first()

            if existing:
                errors.append(
                    "An account with these details already exists."
                )

        if not errors:
            user = User(
                full_name=name,
                email=email,
                usn=usn,
                department=department,
                role="student",
                is_active=True,
                is_demo=False,
            )

            user.set_password(password)
            db.session.add(user)

            try:
                db.session.commit()
            except IntegrityError:
                db.session.rollback()
                errors.append("Account could not be created.")
            else:
                flash(
                    "Account created. You can now sign in.",
                    "success",
                )
                return redirect(url_for("auth.login"))

        for error in errors:
            flash(error, "danger")

    return render_template(
        "auth/register.html",
        departments=DEPARTMENTS,
        values=values,
    )


@bp.route("/login", methods=["GET", "POST"])
@limiter.limit("10 per minute", methods=["POST"])
def login():
    if current_user.is_authenticated:
        return redirect(account_destination())

    if request.method == "POST":
        raw_email = request.form.get("email", "").strip()
        email = normalize_email(raw_email)

        # Private demo accounts use reserved email addresses.
        if raw_email.lower().endswith("@example.invalid"):
            email = raw_email.lower()

        password = request.form.get("password", "")

        user = (
            User.query.filter_by(email=email).first()
            if email else None
        )

        if (
            user
            and user.is_active
            and len(password) <= MAX_PASSWORD_LENGTH
            and user.check_password(password)
        ):
            session.clear()
            login_user(user, remember=False)
            session.permanent = True

            flash("Welcome back!", "success")

            target = request.args.get("next")

            if safe_redirect(target):
                return redirect(target)

            return redirect(account_destination())

        flash("Invalid email or password.", "danger")

    return render_template("auth/login.html")


@bp.post("/logout")
@login_required
def logout():
    logout_user()
    session.clear()
    flash("You have been signed out.", "success")
    return redirect(url_for("items.landing"))


@bp.route("/profile", methods=["GET", "POST"])
@login_required
def profile():
    if request.method == "POST":
        name = request.form.get("full_name", "").strip()

        if current_user.role == "student":
            department = request.form.get("department", "")
            errors = validate_profile(name, department)
        else:
            department = current_user.department
            errors = []

            if not 2 <= len(name) <= 100:
                errors.append("Enter a valid name.")

        if errors:
            for error in errors:
                flash(error, "danger")
        else:
            current_user.full_name = name
            current_user.department = department
            db.session.commit()

            flash("Profile updated.", "success")
            return redirect(url_for("auth.profile"))

    return render_template(
        "auth/profile.html",
        departments=DEPARTMENTS,
    )


@bp.route("/profile/password", methods=["GET", "POST"])
@fresh_login_required
@limiter.limit("5 per minute", methods=["POST"])
def change_password():
    if request.method == "POST":
        old = request.form.get("current_password", "")
        new = request.form.get("password", "")
        confirmation = request.form.get("confirm_password", "")

        errors = validate_password(new, confirmation)

        if (
            len(old) > MAX_PASSWORD_LENGTH
            or not current_user.check_password(old)
        ):
            errors.append("Current password is incorrect.")

        if old == new:
            errors.append("Choose a different password.")

        if errors:
            for error in errors:
                flash(error, "danger")
        else:
            user = db.session.get(User, current_user.id)

            user.set_password(new)
            user.session_version += 1

            db.session.commit()

            logout_user()
            session.clear()
            login_user(user, remember=False, fresh=True)
            session.permanent = True

            flash("Password changed successfully.", "success")
            return redirect(url_for("auth.profile"))

    return render_template("auth/password.html")
