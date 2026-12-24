import importlib.util
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("order_service_app", SERVICE_DIR / "app.py")
module = importlib.util.module_from_spec(spec)
sys.modules["order_service_app"] = module
spec.loader.exec_module(module)
create_app = module.create_app


class FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload
        self.text = str(payload)

    def json(self):
        return self._payload


class FakeHttp:
    def get(self, url, timeout=5):
        return FakeResponse(200, {"id": 1, "name": "Sayyed Kamal Shah", "email": "kamal@example.com"})

    def post(self, url, json=None, timeout=5):
        return FakeResponse(200, {"id": 1, "name": "Wireless Mouse", "price": 2499.0, "stock": 24})


def client():
    return create_app("sqlite:///:memory:", http_client=FakeHttp()).test_client()


def test_create_order_calls_user_and_product_services():
    response = client().post("/orders", json={"user_id": 1, "product_id": 1, "quantity": 2})
    assert response.status_code == 201
    assert response.get_json()["total"] == 4998.0
    assert response.get_json()["status"] == "confirmed"


def test_create_order_validation():
    assert client().post("/orders", json={"user_id": 0, "product_id": 1, "quantity": 1}).status_code == 400
