import click

from flask.cli import with_appcontext
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from email_validator import validate_email, EmailNotValidError

from extensions import db
from models import User
from constants import (
    MIN_PASSWORD_LENGTH,
    MAX_PASSWORD_LENGTH,
)


@click.command("init-db")
@with_appcontext
def init_db():
    db.create_all()

    if db.engine.dialect.name == "postgresql":
        with db.engine.begin() as conn:
            for table in (
                "users", "items", "borrow_requests"
            ):
                conn.execute(text(
                    f"ALTER TABLE public.{table} "
                    "ENABLE ROW LEVEL SECURITY"
                ))
                conn.execute(text(
                    f"REVOKE ALL PRIVILEGES ON TABLE "
                    f"public.{table} FROM anon, authenticated"
                ))
                conn.execute(text(
                    f"REVOKE ALL PRIVILEGES ON TABLE "
                    f"public.{table} FROM PUBLIC"
                ))

    click.echo("Database schema initialized.")
    click.echo("No existing records deleted.")


@click.command("create-admin")
@with_appcontext
def create_admin():
    if User.query.filter_by(role="admin").first():
        raise click.ClickException(
            "An administrator already exists."
        )

    name = click.prompt("Administrator name").strip()

    if not name or len(name) > 100:
        raise click.ClickException("Invalid name.")

    email = click.prompt(
        "Administrator email", hide_input=True
    ).strip().lower()

    try:
        email = validate_email(
            email,
            check_deliverability=False,
        ).normalized.lower()
    except EmailNotValidError:
        raise click.ClickException("Invalid email format.")

    if User.query.filter_by(email=email).first():
        raise click.ClickException("Account already exists.")

    password = click.prompt(
        "Administrator password",
        hide_input=True,
        confirmation_prompt=True,
    )

    if not (
        MIN_PASSWORD_LENGTH
        <= len(password)
        <= MAX_PASSWORD_LENGTH
    ):
        raise click.ClickException(
            "Password must contain 12-128 characters."
        )

    admin = User(
        full_name=name,
        email=email,
        role="admin",
        is_active=True,
        is_demo=False,
    )
    admin.set_password(password)

    db.session.add(admin)

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise click.ClickException(
            "Account could not be created."
        )

    click.echo("Administrator created successfully.")


def register_commands(app):
    app.cli.add_command(init_db)
    app.cli.add_command(create_admin)
