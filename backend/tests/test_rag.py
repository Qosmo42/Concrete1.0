import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import startup, chat_endpoint, rag_status, ChatQueryIn
from rag_service import rag_store

def test_rag_indexing():
    startup()
    assert rag_store.is_indexed is True
    assert len(rag_store.chunks) > 1000
    status = rag_status()
    assert status['is_indexed'] is True
    assert status['total_chunks'] >= 1000

def test_rag_query_meridian_risks():
    startup()
    query = ChatQueryIn(message="What are the top open risks for Meridian AgriTech?")
    response = chat_endpoint(query)
    assert response['query'] == query.message
    assert len(response['sources']) > 0
    assert any("Meridian AgriTech" in s['account'] for s in response['sources'])
    assert "Meridian AgriTech" in response['answer']
    assert "75,000" in response['answer'] or "ISS-" in response['answer']

def test_rag_query_revenue_overview():
    startup()
    query = ChatQueryIn(message="What is our total at-risk revenue?")
    response = chat_endpoint(query)
    assert len(response['sources']) > 0
    assert "2,487,000" in response['answer'] or "767,000" in response['answer']
