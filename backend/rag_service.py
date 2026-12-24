"""RAG (Retrieval-Augmented Generation) Vector Indexer and Portfolio Copilot Service."""
from __future__ import annotations
import json
import math
import os
import re
import urllib.request
import urllib.error
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import List, Dict, Any, Optional
from config import settings

@dataclass
class DocumentChunk:
    id: str
    doc_type: str  # 'account' | 'meeting' | 'issue' | 'task' | 'feature'
    account_name: str
    title: str
    content: str
    metadata: Dict[str, Any]
    vector: Optional[List[float]] = None

class RAGVectorStore:
    def __init__(self):
        self.chunks: List[DocumentChunk] = []
        self.vocabulary: Dict[str, int] = {}
        self.idf: Dict[str, float] = {}
        self.is_indexed: bool = False
        self.synonyms = {
            'disconnect': 'disconnects', 'drops': 'disconnects', 'disconnected': 'disconnects',
            'wind': 'winds', 'windy': 'winds', 'camera': 'video', 'feed': 'video',
            'renew': 'renewal', 'renewing': 'renewal', 'churn': 'at_risk', 'churned': 'at_risk',
            'crash': 'fail', 'failing': 'fail', 'failure': 'fail', 'bug': 'issue',
            'expand': 'expansion', 'expanding': 'expansion', 'arr': 'revenue'
        }

    def _tokenize(self, text: str) -> List[str]:
        words = re.findall(r'[a-zA-Z0-9_\$]+', text.lower())
        tokens = []
        for w in words:
            if len(w) >= 2:
                tokens.append(self.synonyms.get(w, w))
        return tokens

    def _compute_vector(self, tokens: List[str]) -> Dict[str, float]:
        tf = {}
        for t in tokens:
            tf[t] = tf.get(t, 0) + 1
        vec = {}
        for t, count in tf.items():
            if t in self.idf:
                vec[t] = (1 + math.log(count)) * self.idf[t]
            else:
                vec[t] = 1.0
        # Normalize
        mag = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        return {k: v / mag for k, v in vec.items()}

    def index_portfolio(self, accounts: List[dict], issues: List[dict], tasks: List[dict], notes: List[dict], features: List[dict]) -> int:
        self.chunks = []
        doc_freq = {}
        total_docs = 0

        # 1. Accounts
        for a in accounts:
            content = f"Account: {a.get('name')} | Tier: {a.get('tier')} | Health: {a.get('health')} | ARR: ${a.get('arr', 0):,.0f} | Industry: {a.get('industry')} | Region: {a.get('region')} | Owner: {a.get('owner')} | Devices: {a.get('devices')}"
            chunk = DocumentChunk(
                id=a.get('id', 'acct-000'),
                doc_type='account',
                account_name=a.get('name', ''),
                title=f"Account Overview: {a.get('name')}",
                content=content,
                metadata={'tier': a.get('tier'), 'health': a.get('health'), 'arr': a.get('arr', 0), 'owner': a.get('owner')}
            )
            self.chunks.append(chunk)

        # 2. Meeting Notes
        for m in notes:
            content = f"Meeting Note {m.get('id')} for {m.get('account_name')}: Topic: {m.get('topic')} | Date: {m.get('date')} | Attendees: {m.get('attendees')}"
            chunk = DocumentChunk(
                id=m.get('id', 'MTG-0000'),
                doc_type='meeting',
                account_name=m.get('account_name', ''),
                title=f"Meeting: {m.get('topic')} ({m.get('date')})",
                content=content,
                metadata={'date': m.get('date'), 'attendees': m.get('attendees')}
            )
            self.chunks.append(chunk)

        # 3. Issues & Support Tickets
        for i in issues:
            content = f"Support Ticket {i.get('id')} for {i.get('account')}: Category: {i.get('category')} | Status: {i.get('status')} | Title: {i.get('title')}"
            chunk = DocumentChunk(
                id=i.get('id', 'ISS-0000'),
                doc_type='issue',
                account_name=i.get('account', ''),
                title=i.get('title', ''),
                content=content,
                metadata={'category': i.get('category'), 'status': i.get('status')}
            )
            self.chunks.append(chunk)

        # 4. Solution Engineering & CS Tasks
        for t in tasks:
            content = f"Task {t.get('id')} for {t.get('account')}: Priority: {t.get('priority')} | Status: {t.get('status')} | Due: {t.get('due')} | Action: {t.get('title')} | Assignee: {t.get('assignee')}"
            chunk = DocumentChunk(
                id=t.get('id', 'TASK-0000'),
                doc_type='task',
                account_name=t.get('account', ''),
                title=t.get('title', ''),
                content=content,
                metadata={'priority': t.get('priority'), 'status': t.get('status'), 'assignee': t.get('assignee'), 'due': t.get('due')}
            )
            self.chunks.append(chunk)

        # 5. Feature Requests
        for f in features:
            content = f"Feature Request: {f.get('title')} | Product Area: {f.get('product_area')} | Mentions: {f.get('mentions')} | Est ARR Impact: ${f.get('est_revenue_impact', 0):,.0f} | Requesting Accounts: {f.get('accounts_requesting')}"
            chunk = DocumentChunk(
                id=f"FEAT-{f.get('product_area', 'core')}",
                doc_type='feature',
                account_name='Multiple',
                title=f.get('title', ''),
                content=content,
                metadata={'area': f.get('product_area'), 'impact': f.get('est_revenue_impact', 0), 'mentions': f.get('mentions')}
            )
            self.chunks.append(chunk)

        # Build IDF table
        total_docs = len(self.chunks)
        for ch in self.chunks:
            tokens = set(self._tokenize(ch.content))
            for t in tokens:
                doc_freq[t] = doc_freq.get(t, 0) + 1

        self.idf = {t: math.log((total_docs + 1) / (df + 1)) + 1.0 for t, df in doc_freq.items()}
        self.is_indexed = True
        return len(self.chunks)

    def retrieve(self, query: str, top_k: int = 6, account_filter: Optional[str] = None) -> List[Dict[str, Any]]:
        if not self.chunks:
            return []

        q_tokens = self._tokenize(query)
        q_vec = self._compute_vector(q_tokens)

        scored = []
        for ch in self.chunks:
            if account_filter and ch.account_name.lower() != account_filter.lower() and ch.account_name != 'Multiple':
                continue

            ch_tokens = self._tokenize(ch.content)
            ch_vec = self._compute_vector(ch_tokens)

            # Cosine similarity
            score = sum(q_vec.get(t, 0) * ch_vec.get(t, 0) for t in set(q_vec) & set(ch_vec))

            # Exact keyword boosting (account name, ticket ID)
            for t in q_tokens:
                if t in ch.content.lower():
                    score += 0.15
                if t in ch.id.lower():
                    score += 0.50

            if score > 0.05:
                scored.append((score, ch))

        scored.sort(key=lambda x: x[0], reverse=True)
        results = []
        for score, ch in scored[:top_k]:
            results.append({
                'id': ch.id,
                'type': ch.doc_type,
                'account': ch.account_name,
                'title': ch.title,
                'content': ch.content,
                'score': round(score, 3),
                'metadata': ch.metadata
            })
        return results

# Global Singleton Vector Store
rag_store = RAGVectorStore()

def query_gemini_or_openai(prompt: str, context_str: str) -> Optional[str]:
    """Attempts LLM response if GEMINI_API_KEY or OPENAI_API_KEY is configured."""
    # 1. Google Gemini API
    if settings.GEMINI_API_KEY:
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={settings.GEMINI_API_KEY}"
            payload = json.dumps({
                "contents": [{
                    "parts": [{"text": f"You are RelayIQ, a senior Customer Success & Solutions Engineering Intelligence Copilot for B2B Drone/Edge hardware fleets.\nUse the following ground-truth retrieved portfolio context:\n{context_str}\n\nUser Question: {prompt}\n\nProvide a concise, professional answer with bullet points and cite source IDs in brackets (e.g. [ISS-0003], [MTG-0001])."}]
                }],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 800}
            }).encode('utf-8')
            req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode('utf-8'))
                return data['candidates'][0]['content']['parts'][0]['text']
        except Exception:
            pass

    # 2. OpenAI API
    if settings.OPENAI_API_KEY:
        try:
            url = "https://api.openai.com/v1/chat/completions"
            payload = json.dumps({
                "model": "gpt-4o-mini",
                "messages": [
                    {"role": "system", "content": f"You are RelayIQ, an expert CS and SE Copilot. Ground your answers strictly in the retrieved context:\n{context_str}"},
                    {"role": "user", "content": prompt}
                ],
                "temperature": 0.2
            }).encode('utf-8')
            req = urllib.request.Request(url, data=payload, headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}", "Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode('utf-8'))
                return data['choices'][0]['message']['content']
        except Exception:
            pass

    return None

def synthesize_rag_response(query: str, retrieved_docs: List[Dict[str, Any]], accounts_summary: Dict[str, Any]) -> str:
    """Build a grounded fallback answer only from the currently indexed dataset."""
    if not retrieved_docs:
        return (
            f"I couldn't find matching records for '{query}' in the currently indexed dataset. "
            "Try a customer name, issue ID, product area, or a few different keywords."
        )
    lines = [
        f"### Portfolio results for: *{query}*",
        "",
        "I found these relevant records in the currently loaded dataset:",
        ""
    ]
    for doc in retrieved_docs[:6]:
        lines.append(
            f"* **[{doc.get('id', 'Record')}]** ({doc.get('type', 'record')}) — "
            f"{doc.get('account', 'Unknown account')}: {doc.get('title', doc.get('content', ''))}"
        )
    lines.extend([
        "",
        "These are retrieved dataset records, not inferred lifecycle updates. "
        "Open the referenced record to view its latest stored status and history."
    ])
    return "\n".join(lines)

def answer_portfolio_query(query: str, account_id: Optional[str] = None) -> Dict[str, Any]:
    """Complete RAG pipeline: Retrieve + Reason + Synthesize."""
    # 1. Retrieve top-k context chunks
    retrieved = rag_store.retrieve(query, top_k=6, account_filter=account_id)
    
    # 2. Format context string for LLM
    context_str = "\n\n".join([f"[{d['id']}] ({d['type']}) {d['account']}: {d['content']}" for d in retrieved])
    
    # 3. Try Cloud LLM (Gemini/OpenAI) first
    llm_answer = query_gemini_or_openai(query, context_str)
    
    # 4. If no LLM or failed, use deterministic factual synthesizer
    answer = llm_answer if llm_answer else synthesize_rag_response(query, retrieved, {})
    
    # 5. Extract mentioned accounts and sources
    accounts_found = list({d['account'] for d in retrieved if d['account'] and d['account'] != 'Multiple'})
    
    return {
        'query': query,
        'answer': answer,
        'sources': retrieved,
        'relevant_accounts': accounts_found,
        'provider': 'gemini-1.5' if settings.GEMINI_API_KEY else 'openai' if settings.OPENAI_API_KEY else 'rag-local-vector-engine',
        'timestamp': datetime.utcnow().isoformat()
    }
