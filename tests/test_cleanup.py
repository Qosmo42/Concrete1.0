from __future__ import annotations

import json

import httpx
import pytest

from app.cleanup import TranscriptCleaner, VocabularyData, build_whisper_prompt
from app.config import Settings


@pytest.mark.asyncio
async def test_cleanup_skips_when_disabled():
    vocab = VocabularyData(whisper_prompt_hint="BuildWise", terms=("BuildWise", "chantier"))
    cleaner = TranscriptCleaner(Settings(cleanup_enabled=False, anthropic_api_key="sk-test"), vocab)

    res = await cleaner.clean("montre moi le chantié des oliviers")
    assert res.applied is False
    assert res.skipped_reason == "disabled"
    assert res.text == "montre moi le chantié des oliviers"


@pytest.mark.asyncio
async def test_cleanup_skips_when_api_key_missing():
    vocab = VocabularyData(whisper_prompt_hint="BuildWise", terms=("BuildWise",))
    cleaner = TranscriptCleaner(Settings(cleanup_enabled=True, anthropic_api_key=""), vocab)

    res = await cleaner.clean("hello build wise")
    assert res.applied is False
    assert res.skipped_reason == "missing_api_key"
    assert res.text == "hello build wise"


@pytest.mark.asyncio
async def test_cleanup_calls_anthropic_and_returns_corrected_text():
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["headers"] = dict(request.headers)
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            json={
                "content": [
                    {"type": "text", "text": "Montre-moi le chantier Résidence Les Oliviers et le bon de livraison SOTACIB."}
                ]
            },
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        vocab = VocabularyData(whisper_prompt_hint="BuildWise", terms=("BuildWise", "bon de livraison"))
        settings = Settings(
            cleanup_enabled=True,
            anthropic_api_key="sk-ant-demo",
            cleanup_model="claude-haiku-4-5",
        )
        cleaner = TranscriptCleaner(settings, vocab, client=client)
        res = await cleaner.clean(
            "montre moi le chantié résidence les olivier et le bon de livrason sota cible",
            language="fr",
            context_terms=["Résidence Les Oliviers", "SOTACIB"],
        )

    assert res.applied is True
    assert res.model == "claude-haiku-4-5"
    assert "Résidence Les Oliviers" in res.text
    assert "SOTACIB" in res.text
    assert captured["url"] == "https://api.anthropic.com/v1/messages"
    assert captured["headers"]["x-api-key"] == "sk-ant-demo"
    assert "SOTACIB" in captured["body"]["system"]


@pytest.mark.asyncio
async def test_cleanup_fails_open_on_api_error():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "overloaded"})

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        vocab = VocabularyData(whisper_prompt_hint="BuildWise", terms=("BuildWise",))
        settings = Settings(cleanup_enabled=True, anthropic_api_key="sk-ant-demo")
        cleaner = TranscriptCleaner(settings, vocab, client=client)
        res = await cleaner.clean("raw transcript text")

    assert res.applied is False
    assert res.text == "raw transcript text"
    assert res.skipped_reason == "error:HTTPStatusError"


def test_build_whisper_prompt_combines_vocab_and_context():
    vocab = VocabularyData(whisper_prompt_hint="BuildWise, chantier", terms=())
    prompt = build_whisper_prompt(vocab, "extra hint", ["SOTACIB", "Lot 2"])
    assert prompt is not None
    assert "BuildWise, chantier" in prompt
    assert "SOTACIB, Lot 2" in prompt
    assert "extra hint" in prompt
