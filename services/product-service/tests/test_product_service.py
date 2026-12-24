import importlib.util
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("product_service_app", SERVICE_DIR / "app.py")
module = importlib.util.module_from_spec(spec)
sys.modules["product_service_app"] = module
spec.loader.exec_module(module)
create_app = module.create_app


def client():
    return create_app("sqlite:///:memory:").test_client()


def test_products_seeded():
    products = client().get("/products").get_json()
    assert len(products) >= 4
    assert products[0]["name"] == "Wireless Mouse"


def test_reserve_reduces_stock():
    c = client()
    before = c.get("/products/1").get_json()["stock"]
    reserved = c.post("/products/1/reserve", json={"quantity": 2})
    assert reserved.status_code == 200
    assert reserved.get_json()["stock"] == before - 2


def test_reserve_rejects_excess_quantity():
    assert client().post("/products/1/reserve", json={"quantity": 9999}).status_code == 409


def test_restock_increases_stock():
    c = client()
    before = c.get("/products/2").get_json()["stock"]
    restocked = c.post("/products/2/restock", json={"quantity": 5})
    assert restocked.status_code == 200
    assert restocked.get_json()["stock"] == before + 5
