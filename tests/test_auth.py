from extensions import db
from models import User


PASSWORD = "SyntheticTestPassword123!"
NEW_PASSWORD = "SyntheticNewPassword456!"


def register(client, **overrides):
    data = {
        "full_name": "Test Student",
        "email": "student@example.com",
        "usn": "TEST001",
        "department": "AIML",
        "password": PASSWORD,
        "confirm_password": PASSWORD,
    }
    data.update(overrides)

    return client.post(
        "/register",
        data=data,
        follow_redirects=True,
    )


def login(client, password=PASSWORD):
    return client.post(
        "/login",
        data={
            "email": "student@example.com",
            "password": password,
        },
        follow_redirects=True,
    )


def test_public_pages(client):
    for path in ("/", "/login", "/register"):
        assert client.get(path).status_code == 200


def test_guest_marketplace_requires_login(client):
    response = client.get("/browse")
    assert response.status_code == 302
    assert "/login" in response.headers["Location"]


def test_health_endpoint(client):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json == {"status": "ok"}


def test_registration(client):
    response = register(client)
    assert b"Account created" in response.data

    user = User.query.filter_by(
        email="student@example.com"
    ).one()

    assert user.role == "student"
    assert user.password_hash != PASSWORD
    assert user.check_password(PASSWORD)
    assert user.is_active
    assert not user.is_demo


def test_normalized_duplicate(client):
    register(client)

    response = register(
        client,
        email=" STUDENT@EXAMPLE.COM ",
        usn="test001",
    )

    assert b"already exists" in response.data
    assert User.query.count() == 1


def test_duplicate_usn(client):
    register(client)

    response = register(
        client,
        email="another@example.com",
        usn="test001",
    )

    assert b"already exists" in response.data
    assert User.query.count() == 1


def test_invalid_email(client):
    register(client, email="not-an-email")
    assert User.query.count() == 0


def test_short_password(client):
    register(
        client,
        password="short",
        confirm_password="short",
    )
    assert User.query.count() == 0


def test_password_mismatch(client):
    register(client, confirm_password="different")
    assert User.query.count() == 0


def test_reserved_demo_identity(client):
    register(client, usn="DEMO-001")
    register(client, email="fake@example.invalid")
    assert User.query.count() == 0


def test_role_injection(client):
    register(
        client,
        role="admin",
        is_demo="true",
    )

    user = User.query.one()
    assert user.role == "student"
    assert not user.is_demo


def test_wrong_password(client):
    register(client)

    response = login(client, "incorrect-password")

    assert b"Invalid email or password" in response.data
    assert client.get("/dashboard").status_code == 302


def test_login_logout(client):
    register(client)
    login(client)

    assert client.get("/dashboard").status_code == 200

    client.post("/logout")

    assert client.get("/dashboard").status_code == 302


def test_logout_requires_post(client):
    assert client.get("/logout").status_code == 405


def test_student_cannot_access_admin(client):
    register(client)
    login(client)

    assert client.get("/admin").status_code == 403


def test_guest_cannot_access_profile(client):
    assert client.get("/profile").status_code == 302


def test_inactive_account(client):
    register(client)

    user = User.query.one()
    user.is_active = False
    db.session.commit()

    login(client)

    assert client.get("/dashboard").status_code == 302


def test_stale_session(client):
    register(client)
    login(client)

    user = User.query.one()
    user.session_version += 1
    db.session.commit()

    assert client.get("/dashboard").status_code == 302


def test_profile_edit(client):
    register(client)
    login(client)

    client.post("/profile", data={
        "full_name": "Updated Student",
        "department": "CSE",
        "email": "changed@example.com",
        "usn": "CHANGED",
    })

    user = User.query.one()

    assert user.full_name == "Updated Student"
    assert user.department == "CSE"
    assert user.email == "student@example.com"
    assert user.usn == "TEST001"


def test_password_change(client):
    register(client)
    login(client)

    client.post("/profile/password", data={
        "current_password": PASSWORD,
        "password": NEW_PASSWORD,
        "confirm_password": NEW_PASSWORD,
    })

    user = User.query.one()

    assert user.check_password(NEW_PASSWORD)
    assert not user.check_password(PASSWORD)
    assert user.session_version == 1

    assert client.get("/dashboard").status_code == 200


def test_wrong_current_password(client):
    register(client)
    login(client)

    client.post("/profile/password", data={
        "current_password": "wrong",
        "password": NEW_PASSWORD,
        "confirm_password": NEW_PASSWORD,
    })

    assert User.query.one().check_password(PASSWORD)


def test_admin_access(client):
    admin = User(
        full_name="Test Administrator",
        email="admin@example.com",
        role="admin",
    )
    admin.set_password(PASSWORD)

    db.session.add(admin)
    db.session.commit()

    client.post("/login", data={
        "email": "admin@example.com",
        "password": PASSWORD,
    })

    assert client.get("/admin").status_code == 200
    assert client.get("/dashboard").status_code == 403


def test_csrf_protection(app, client):
    app.config["WTF_CSRF_ENABLED"] = True

    response = client.post("/register", data={})

    assert response.status_code == 400
    assert User.query.count() == 0


def test_external_redirect_rejected(client):
    register(client)

    response = client.post(
        "/login?next=https://example.com",
        data={
            "email": "student@example.com",
            "password": PASSWORD,
        },
    )

    assert response.location == "/dashboard"


def test_private_fields_not_public(client):
    register(client)

    for path in ("/", "/browse"):
        response = client.get(path)

        assert b"student@example.com" not in response.data
        assert b"TEST001" not in response.data
        assert PASSWORD.encode() not in response.data
