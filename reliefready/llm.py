"""Optional large language model (LLM) connection.

ReliefReady works WITHOUT any API key (offline mode: it quotes the most
relevant official guidance directly).

With a key you get natural, conversational answers, full Urdu replies and
smarter follow-up questions. Set the key in ANY of these places:
  1. Admin panel -> AI Settings (saved to .streamlit/ai_settings.json, never uploaded to GitHub)
  2. .streamlit/secrets.toml   (LLM_PROVIDER + LLM_API_KEY)
  3. Environment variables      (LLM_PROVIDER + LLM_API_KEY, or GEMINI_API_KEY / GROQ_API_KEY / OPENAI_API_KEY)

Supported providers (free tiers are fine for a hackathon): gemini, groq, openai.
"""
import json
import os
import pathlib
import re

import requests
import streamlit as st

ROOT = pathlib.Path(__file__).resolve().parent.parent
SETTINGS_FILE = ROOT / ".streamlit" / "ai_settings.json"

PROVIDERS = {
    # name: (endpoint, [models to try in order])
    "gemini": ("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
               ["gemini-2.5-flash", "gemini-flash-latest", "gemini-2.0-flash"]),
    "groq": ("https://api.groq.com/openai/v1/chat/completions",
             ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "llama-3.1-8b-instant"]),
    "openai": ("https://api.openai.com/v1/chat/completions",
               ["gpt-4o-mini", "gpt-4.1-mini"]),
}
KEY_LINKS = {"gemini": "https://aistudio.google.com/apikey", "groq": "https://console.groq.com/keys",
             "openai": "https://platform.openai.com/api-keys"}

SYSTEM_PROMPT = """You are ReliefReady, a warm, calm and clear disaster safety assistant for people in Pakistan.

Rules:
- Use ONLY the information in the CONTEXT passages. Never invent facts, phone numbers, places or dates.
- If the CONTEXT does not answer the question, reply with exactly: NO_ANSWER
- Reply in {lang}. For Urdu, use simple Urdu script that ordinary people understand.
- Start with one short reassuring sentence, then give clear numbered steps (3 to 7 steps).
- Keep it short and practical (under 170 words). Use **bold** for the most important words.
- If anyone's life may be in danger, the very first line must tell them to call Rescue 1122.
- Do not give medical diagnosis; only basic first aid that is in the CONTEXT.
- Do not list sources; the app shows them.

After the answer, write a line containing only FOLLOW_UPS: and then exactly 3 short follow-up
questions the user may want to ask next (in {lang}), one per line, each starting with "- ".
Each follow-up must be answerable from disaster safety guidance."""


def _secret(name, default=None):
    try:
        if name in st.secrets:
            return st.secrets[name]
    except Exception:
        pass
    return os.environ.get(name, default)


def load_settings():
    try:
        return json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_settings(provider, key, model=""):
    SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS_FILE.write_text(json.dumps({"provider": provider, "key": key, "model": model}), encoding="utf-8")


def clear_settings():
    try:
        SETTINGS_FILE.unlink()
    except FileNotFoundError:
        pass


def config():
    s = load_settings()
    provider, key, model = (s.get("provider") or "").lower(), s.get("key"), s.get("model")
    if not (provider and key):
        provider = (_secret("LLM_PROVIDER") or "").lower().strip()
        key = _secret("LLM_API_KEY")
        model = _secret("LLM_MODEL")
        if not provider:
            for p, name in (("gemini", "GEMINI_API_KEY"), ("groq", "GROQ_API_KEY"), ("openai", "OPENAI_API_KEY")):
                if _secret(name):
                    provider, key = p, _secret(name)
                    break
        if provider and not key:
            key = _secret(f"{provider.upper()}_API_KEY")
    if provider not in PROVIDERS or not key:
        return None
    url, models = PROVIDERS[provider]
    if model:
        models = [model] + [m for m in models if m != model]
    working = st.session_state.get("_llm_working_model") if hasattr(st, "session_state") else None
    try:
        if working and working in models:
            models = [working] + [m for m in models if m != working]
    except Exception:
        pass
    return {"provider": provider, "key": key, "url": url, "models": models, "model": models[0]}


def available():
    return config() is not None


def chat(messages, temperature=0.2, max_tokens=700, cfg=None):
    cfg = cfg or config()
    if not cfg:
        raise RuntimeError("No AI key configured")
    last_error = None
    for model in cfg["models"]:
        r = requests.post(cfg["url"], timeout=45,
                          headers={"Authorization": f"Bearer {cfg['key']}", "Content-Type": "application/json"},
                          json={"model": model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens})
        if r.status_code == 200:
            try:
                st.session_state["_llm_working_model"] = model
            except Exception:
                pass
            return r.json()["choices"][0]["message"]["content"].strip()
        last_error = f"{r.status_code}: {r.text[:300]}"
        if r.status_code in (401, 403, 429):   # wrong key / quota: other models will not help
            break
    raise RuntimeError(last_error or "AI request failed")


def test_connection(provider, key, model=""):
    url, models = PROVIDERS[provider]
    if model:
        models = [model] + [m for m in models if m != model]
    cfg = {"provider": provider, "key": key, "url": url, "models": models, "model": models[0]}
    reply = chat([{"role": "user", "content": "Reply with the single word: ready"}], max_tokens=10, cfg=cfg)
    return st.session_state.get("_llm_working_model", models[0]), reply


def to_english_query(text):
    """Translate an Urdu / Roman Urdu question into a short English search query."""
    return chat([{"role": "system", "content": "Translate the user's question into a short English search query about disaster safety. Reply with the query only."},
                 {"role": "user", "content": text}], temperature=0, max_tokens=60)


def grounded_answer(question, passages, lang, history=None):
    """Returns (answer_text, follow_up_questions)."""
    ctx = "\n\n".join(f"[{i+1}] {p['title']} - {p['section']}\n{p['text']}" for i, p in enumerate(passages))
    msgs = [{"role": "system", "content": SYSTEM_PROMPT.format(lang="Urdu" if lang == "ur" else "English")}]
    for h in (history or [])[-4:]:
        msgs.append({"role": h["role"], "content": h["content"][:600]})
    msgs.append({"role": "user", "content": f"CONTEXT:\n{ctx}\n\nQUESTION: {question}"})
    raw = chat(msgs)
    answer, follow = raw, []
    if "FOLLOW_UPS:" in raw:
        answer, tail = raw.split("FOLLOW_UPS:", 1)
        follow = [re.sub(r"^[-*\d.)\s]+", "", ln).strip() for ln in tail.splitlines()]
        follow = [f for f in follow if len(f) > 6][:3]
    return answer.strip(), follow
