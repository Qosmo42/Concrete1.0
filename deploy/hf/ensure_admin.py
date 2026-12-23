"""Create the first super admin from ADMIN_USERNAME / ADMIN_PASSWORD (Space secrets), once.

If that account already exists it is left alone, so a password changed on the site is
never reset by a restart.
"""
import os

from backend import create_app
from backend.extensions import db
from backend.models import User
from backend.services.validation import password_error

username, password = os.environ.get("ADMIN_USERNAME", "").strip(), os.environ.get("ADMIN_PASSWORD", "")
if username and password:
    app = create_app()
    with app.app_context():
        if User.query.filter_by(username=username).first():
            print(f"Admin '{username}' already exists: left unchanged.")
        elif err := password_error(password):
            print(f"ADMIN_PASSWORD refused: {err}")
        else:
            user = User(username=username, full_name=username, role="super_admin", is_active=True)
            user.set_password(password)
            db.session.add(user)
            db.session.commit()
            print(f"Super admin '{username}' created.")
