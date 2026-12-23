from backend import atelier
from backend.services import openrouter
from conftest import H, login_as, make_user


def test_atelier_documents_hide_answers_until_reveal(client):
    docs = client.get("/api/atelier").json["documents"]
    assert len(docs) == len(atelier.DOCS) >= 5
    d = client.get(f"/api/atelier/{docs[0]['id']}").json["document"]
    assert "model" not in d and all("expected" not in s for s in d["steps"])
    r = client.post(f"/api/atelier/{docs[0]['id']}/reveal").json["document"]
    assert r["model"] and all(s["expected"] for s in r["steps"])
    assert client.get("/api/atelier/nope").status_code == 404


def test_atelier_ai_correction_uses_free_models_and_is_labelled(app, monkeypatch):
    make_user(app, "ali", "student")
    c = login_as(app, "ali")
    doc = atelier.DOCS[0]["id"]
    assert c.post(f"/api/atelier/{doc}/correct", json={"answers": {}}, headers=H).status_code == 400
    app.config["OPENROUTER_API_KEY"] = "test-key"
    monkeypatch.setattr(openrouter.OpenRouterClient, "candidates", lambda self, preferred, **kw: ["m:free"])

    def fake_stream(self, messages, models, max_tokens=1800):
        assert "Éléments attendus" in messages[1]["content"] and "glucose" in messages[1]["content"]
        yield {"type": "model", "model": "m:free"}
        yield {"type": "delta", "text": "**Décrire : 1,5/2**"}
    monkeypatch.setattr(openrouter.OpenRouterClient, "stream_chat", fake_stream)
    r = c.post(f"/api/atelier/{doc}/correct", json={"answers": {"decrire": "Le glucose est consommé"}}, headers=H).json
    assert r["correction"].startswith("**Décrire") and r["verified"] is False
