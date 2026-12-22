import getpass
import os

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

User = get_user_model()


class Command(BaseCommand):
    help = "Securely create a Platform Owner account with no hardcoded credentials."

    def add_arguments(self, parser):
        parser.add_argument("--username", type=str, help="Platform Owner username")
        parser.add_argument("--email", type=str, help="Platform Owner email address")
        parser.add_argument("--first-name", type=str, default="Platform", help="First name")
        parser.add_argument("--last-name", type=str, default="Owner", help="Last name")
        parser.add_argument(
            "--password-env",
            type=str,
            default="PLATFORM_OWNER_PASSWORD",
            help="Environment variable name to read the password from (non-interactive mode)",
        )
        parser.add_argument(
            "--no-input",
            action="store_true",
            help="Run non-interactively using flags and password environment variable",
        )

    def handle(self, *args, **options):
        username = options["username"] or os.getenv("PLATFORM_OWNER_USERNAME")
        email = options["email"] or os.getenv("PLATFORM_OWNER_EMAIL")
        first_name = options["first_name"]
        last_name = options["last_name"]
        password_env = options["password_env"]

        if options["no_input"]:
            if not username or not email:
                raise CommandError(
                    "In --no-input mode, provide --username and --email (or set PLATFORM_OWNER_USERNAME / PLATFORM_OWNER_EMAIL)."
                )
            password = os.getenv(password_env)
            if not password:
                raise CommandError(
                    f"Environment variable '{password_env}' is not set."
                )
        else:
            if not username:
                username = input("Platform Owner Username: ").strip()
            if not email:
                email = input("Platform Owner Email: ").strip().lower()
            password = os.getenv(password_env)
            if not password:
                password = getpass.getpass("Platform Owner Password: ")
                confirm = getpass.getpass("Confirm Password: ")
                if password != confirm:
                    raise CommandError("Passwords do not match.")

        email = email.strip().lower()
        if not username or not email:
            raise CommandError("Username and email are required.")

        if User.objects.filter(username__iexact=username).exists():
            raise CommandError(f"A user with username '{username}' already exists.")
        if User.objects.filter(email__iexact=email).exists():
            raise CommandError(f"A user with email '{email}' already exists.")

        try:
            validate_password(password)
        except ValidationError as exc:
            raise CommandError("Password validation failed: " + "; ".join(exc.messages))

        user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
            first_name=first_name,
            last_name=last_name,
            role=User.Role.PLATFORM_OWNER,
            institute=None,
            designation="Platform Owner",
            is_staff=True,
            is_superuser=True,
            is_active=True,
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Platform Owner '{user.username}' ({user.email}) created successfully."
            )
        )
