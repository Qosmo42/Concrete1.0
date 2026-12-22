"""API validation tests:  pytest tests/test_api.py -v"""
from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def test_health_and_model_info():
    assert client.get("/health").json()["status"] == "ok"
    info = client.get("/model-info").json()
    assert {t["name"] for t in info["tools"]} == {"get_courses", "calculate_price", "get_blockchain_information"}


def test_chat_validation():
    assert client.post("/chat", json={"messages": []}).status_code == 422
    assert client.post("/chat", json={"messages": [{"role": "assistant", "content": "hi"}]}).status_code == 422
    assert client.post("/chat", json={"messages": [{"role": "user", "content": "hi"}], "temperature": 9}).status_code == 422


def test_train_validation():
    assert client.post("/train", json={"max_steps": 1}).status_code == 422
    assert client.post("/train", json={"model": {"n_embd": 100, "n_head": 3}}).status_code == 422


def test_training_status_shape():
    s = client.get("/training-status").json()
    assert s["state"] in {"idle", "preparing", "training", "completed", "stopped", "failed"}
