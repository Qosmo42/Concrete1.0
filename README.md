# ReliefReady

**AI Disaster Preparedness & Response Assistant for Pakistan**, built with Streamlit for the Pak Angels Generative & Agentic AI Hackathon.

ReliefReady brings verified emergency contacts, guidance for 15 disasters, area-based checklists, official alerts and an AI assistant (English and Urdu) together in one place. The AI answers come from official documents through Retrieval-Augmented Generation, and every answer shows its source.

## Features
- Emergency contacts with one-tap calling and an SOS button on every screen
- AI chat in English and Urdu, grounded in official documents with sources shown (works offline without an API key)
- Guides for 15 disasters with Before / During / After steps
- Checklists for your city or district, with progress tracking and PDF download
- Alerts and notices with colour-coded, text-labelled risk levels
- FAQs
- Admin panel: upload and approve documents, edit contacts and FAQs, publish alerts, view analytics

## Quick start
```bash
pip install -r requirements.txt
streamlit run app.py
```
Admin panel: `http://localhost:8501/admin` (default password `reliefready-admin`; change it in `.streamlit/secrets.toml`).

For full instructions on AI keys, GitHub, free online deployment and an optional online database, see **HOW_TO_RUN.txt**.

## Tech
Streamlit · SQLAlchemy (SQLite by default, PostgreSQL optional) · scikit-learn TF-IDF retrieval · optional Gemini / Groq / OpenAI · pypdf · python-docx · fpdf2

Icons: Lucide (ISC licence). Fonts: Inter, Plus Jakarta Sans, Noto Sans Arabic (SIL Open Font Licence).
