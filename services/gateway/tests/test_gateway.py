import importlib.util
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("gateway_app", SERVICE_DIR / "app.py")
module = importlib.util.module_from_spec(spec)
sys.modules["gateway_app"] = module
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
        if url.endswith("/health"):
            return FakeResponse(200, {"status": "ok"})
        return FakeResponse(200, [{"id": 1, "name": "Wireless Mouse", "price": 2499.0, "stock": 25}])

    def post(self, url, json=None, timeout=5):
        return FakeResponse(201, {"id": 1, "email": json.get("email")})


def client():
    return create_app(http_client=FakeHttp()).test_client()


def test_home_page_loads():
    response = client().get("/")
    assert response.status_code == 200
    assert b"CampusMart Microservices" in response.data


def test_products_proxy():
    response = client().get("/api/products")
    assert response.status_code == 200
    assert response.get_json()[0]["name"] == "Wireless Mouse"


def test_register_proxy():
    response = client().post("/api/register", json={"name": "Sayyed Kamal Shah", "email": "kamal@example.com", "password": "secret123"})
    assert response.status_code == 201
