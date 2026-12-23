import click

from .extensions import db
from .models import User
from .services.validation import password_error


def register(app):
    @app.cli.command("create-admin")
    @click.argument("username")
    @click.password_option()
    def create_admin(username, password):
        """Create a SUPER ADMIN, or reset an existing account's password and make it super admin."""
        if (err := password_error(password)) or len(password) < 10:
            raise click.ClickException(err or "Le mot de passe doit contenir au moins 10 caractères.")
        user = User.query.filter_by(username=username).first() or User(username=username, full_name=username)
        user.role = "super_admin"
        user.is_active = True
        user.set_password(password)
        user.session_version = (user.session_version or 0) + 1
        db.session.add(user)
        db.session.commit()
        click.echo(f"Super administrateur « {username} » prêt.")

    @app.cli.command("seed-library")
    def seed_library():
        """Insert the built-in 2BAC SVT library (AI-written, unverified). Never overwrites existing items."""
        from .seed import load_library
        click.echo(f"Éléments ajoutés : {load_library()}")

    @app.cli.command("seed-videos")
    def seed_videos():
        """Add the missing lesson videos (YouTube links). Never edits or deletes an existing video.
        Note: re-adds a listed video an admin removed; the automatic upgrade runs only once."""
        from .seed.media import load_videos
        n = load_videos()
        db.session.commit()
        click.echo(f"Vidéos ajoutées : {n}")

    @app.cli.command("backup-db")
    @click.option("--to", "dest", default=None, help="Dossier de destination (par défaut : database/backups)")
    def backup_db(dest):
        """Verified copy of the SQLite database (safe while the app runs)."""
        from datetime import datetime
        from pathlib import Path

        from .migrations import make_verified_backup
        url = app.config["SQLALCHEMY_DATABASE_URI"]
        if not url.startswith("sqlite:///"):
            raise click.ClickException("Sauvegarde automatique disponible pour SQLite uniquement.")
        src = url[len("sqlite:///"):]
        folder = Path(dest) if dest else Path(app.root_path).parent / "database" / "backups"
        target = make_verified_backup(src, folder / f"svt_ai-{datetime.now():%Y%m%d-%H%M%S}.db")
        click.echo(f"Sauvegarde vérifiée : {target}")


def register_security(app):
    @app.cli.command("security-audit")
    def security_audit_cmd():
        """Configuration checks + every API route and its guard (exit code 1 if something is wrong)."""
        from .services import security_audit
        bad = 0
        click.echo("== Configuration ==")
        for c in security_audit.config_checks(app):
            mark = "OK " if c["ok"] else ("!! " if c["severity"] != "info" else "-- ")
            bad += (not c["ok"] and c["severity"] == "critical")
            click.echo(f"  {mark} [{c['severity']}] {c['label']}")
        rows = security_audit.route_inventory(app)
        review = [r for r in rows if r["status"] == "review"]
        click.echo(f"== Routes API : {len(rows)} ({sum(r['status'] == 'ok' for r in rows)} protégées, "
                   f"{sum(r['status'] == 'public' for r in rows)} publiques justifiées, {len(review)} à vérifier) ==")
        for r in review:
            click.echo(f"  ?? {r['method']:6} {r['rule']}")
        click.echo("Tests d'attaque : lancez `pytest tests/test_security.py -v`.")
        raise SystemExit(1 if bad else 0)


def register_reminders(app):
    @app.cli.command("reminders")
    def reminders():
        """Send due reminders and scheduled notifications once (for cron / scheduled tasks)."""
        from .services import scheduler
        click.echo(scheduler.run_due())
