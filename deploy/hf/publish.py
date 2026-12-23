"""Create/update the Hugging Face Space from this folder. Run by .github/workflows/deploy-hf.yml.

Needs env: HF_TOKEN (write). Optional: OPENROUTER_API_KEY, SECRET_KEY, SPACE_NAME (default svt-ai),
SMTP_* settings. SECRET_KEY is generated once, when the Space is first created, if not given.
"""
import os
import secrets
import shutil
import sys
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[2]
api = HfApi(token=os.environ["HF_TOKEN"])
user = api.whoami()["name"]
name = os.environ.get("SPACE_NAME") or "svt-ai"
space = f"{user}/{name}"
data_repo = f"{user}/{name}-data"
host = f"{user}-{name}".lower().replace("_", "-").replace(".", "-")
url = f"https://{host}.hf.space"

new_space = not api.repo_exists(space, repo_type="space")
api.create_repo(data_repo, repo_type="dataset", private=True, exist_ok=True)
api.create_repo(space, repo_type="space", space_sdk="docker", private=False, exist_ok=True)

# Secrets are hidden even though the Space is public. Only set what we were given.
sec = {"HF_TOKEN": os.environ["HF_TOKEN"]}
for key in ("OPENROUTER_API_KEY", "SECRET_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER",
            "SMTP_PASSWORD", "SMTP_FROM", "SMTP_SSL", "CALL_ICE_SERVERS", "ADMIN_USERNAME", "ADMIN_PASSWORD"):
    if os.environ.get(key):
        sec[key] = os.environ[key]
if new_space and "SECRET_KEY" not in sec:
    sec["SECRET_KEY"] = secrets.token_urlsafe(48)
for k, v in sec.items():
    api.add_space_secret(space, k, v)
for k, v in {"DATA_REPO": data_repo, "APP_BASE_URL": url, "OPENROUTER_APP_URL": url,
             "FLASK_ENV": "production",
             **{k: os.environ[k] for k in ("OPENROUTER_MODELS", "ALLOW_STUDENT_REGISTRATION") if os.environ.get(k)}}.items():
    api.add_space_variable(space, k, v)

with tempfile.TemporaryDirectory() as tmp:
    stage = Path(tmp) / "space"
    shutil.copytree(ROOT, stage, ignore=shutil.ignore_patterns(
        ".git", ".github", "node_modules", "dist", "__pycache__", ".env", "database", "uploads",
        "tests", "*.zip", "data"))
    shutil.copy(ROOT / "deploy/hf/Dockerfile", stage / "Dockerfile")
    shutil.copy(ROOT / "deploy/hf/SPACE_README.md", stage / "README.md")
    api.upload_folder(repo_id=space, repo_type="space", folder_path=stage,
                      delete_patterns=["*"], commit_message="Deploy from GitHub")

print(f"Space: https://huggingface.co/spaces/{space}")
print(f"Site:  {url}")
print(f"Data (private): https://huggingface.co/datasets/{data_repo}")
sys.exit(0)
