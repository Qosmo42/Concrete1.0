# Deploy DocuMind AI on Streamlit Community Cloud

The native Streamlit frontend calls the same Python retrieval and ingestion engine as the FastAPI app.
No second process or database is required. The Streamlit demo keeps its searchable index in an isolated
in-memory SQLite database per browser session. Closing or reconnecting to a new session can lose uploaded documents.
The original upload bytes may remain in the upload widget memory until cleared or the session ends.

## Local smoke test (WSL / Ubuntu)

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m streamlit run streamlit_app.py
```

Open http://localhost:8501. Select **Try sample documents**, then ask
"Compare warranty terms across both documents". Expect 12 months and 24 months,
with two citations. You can then index your own files.

## GitHub

Create a fresh Git repository from the release archive (the ZIP intentionally does not contain .git).
Confirm `gh api user --jq .login` shows your intended account. Inspect the files and ensure
there are no private documents, API keys, databases or secrets. Then use:

```bash
git init -b main
git add .
git commit -m "Build DocuMind AI with Streamlit deployment"
gh repo create DocuMind-AI --public --source=. --remote=origin --push
```

Use `--private` instead if you do not want the source published publicly. If the repository
already exists, check its contents first; do not force-push over other work.

## Community Cloud

1. Open https://share.streamlit.io and sign in with your GitHub-linked account.
2. Choose **Create app** and deploy an app from your repository.
3. Repository: your GitHub owner / DocuMind-AI; branch: main; main file path: streamlit_app.py.
4. In Advanced settings choose Python 3.12.
5. Deploy. The service provides the app URL; wait for build and app startup.
6. Open the generated URL and repeat the sample test above.

Official guidance: https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/deploy

## Models and secrets

The default public demo is offline (BM25 plus lexical hash-vector cosine). It requires no model API key.
For optional cloud generation, set the root-level secrets in Community Cloud's Advanced settings:

```toml
GEMINI_API_KEY = "YOUR_KEY"
GEMINI_MODEL = "gemini-2.5-flash"
```

Never commit secrets.toml or .env. The user must explicitly consent per question before Gemini receives
the question and selected excerpts, which may include all indexed text of a short selected document.
Gemini can incur charges. This demo's 30 model-backed questions per session is not a global rate limit,
so do not expose a shared billable key publicly without authentication, quotas and provider-side limits.
Use the no-key offline demo for a public showcase unless these controls are in place.

If running locally, set OLLAMA_URL, OLLAMA_MODEL and OLLAMA_EMBED_MODEL as documented in the README.
Community Cloud runs on its own machine: it cannot reach Ollama on your laptop at localhost.
A cloud generation key does not provide semantic embeddings. Ollama embeddings require a reachable
server-side endpoint; the default Community Cloud configuration uses lexical vectors only.
No Qdrant or persistent disk store is used by the Streamlit frontend.

## Privacy and limitations

No uploaded documents, local datasets, credentials or private resumes belong in the repository.
Session isolation is not authentication; the hosting provider and app operator can process uploaded content.
Do not upload confidential files to a public demo. Scanned PDFs still need OCR beforehand and complex
spreadsheet calculations are not implemented. Answers are bounded by evidence and retrieval budgets.
