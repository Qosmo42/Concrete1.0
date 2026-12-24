import importlib.util
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("user_service_app", SERVICE_DIR / "app.py")
module = importlib.util.module_from_spec(spec)
sys.modules["user_service_app"] = module
spec.loader.exec_module(module)
create_app = module.create_app


def client():
    return create_app("sqlite:///:memory:").test_client()


def test_health():
    assert client().get("/health").status_code == 200


def test_register_login_and_get_user():
    c = client()
    created = c.post("/register", json={"name": "Sayyed Kamal Shah", "email": "kamal@example.com", "password": "secret123"})
    assert created.status_code == 201
    user_id = created.get_json()["id"]
    login = c.post("/login", json={"email": "kamal@example.com", "password": "secret123"})
    assert login.status_code == 200
    fetched = c.get(f"/users/{user_id}")
    assert fetched.get_json()["email"] == "kamal@example.com"


def test_duplicate_email_rejected():
    c = client()
    payload = {"name": "Muhammad Uzair", "email": "uzair@example.com", "password": "secret123"}
    assert c.post("/register", json=payload).status_code == 201
    assert c.post("/register", json=payload).status_code == 409
