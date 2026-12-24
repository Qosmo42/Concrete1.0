# Photo Lab V3 - complete reference repository

This archive contains a working reference to compare with your V2 implementation.
Use Photo_Lab_Student_Guide.pdf for the full assignment and cloud configuration.

## Start
1. Extract the archive, including hidden .github and .gitignore files.
2. Copy its CONTENTS to the Git repository root. Do not nest the repository inside this folder.
3. Keep only .github/workflows/aws.yml OR azure.yml for your selected cloud, before your first push.
4. From app/, create a Python 3.12 virtual environment, install requirements-dev.txt,
   and run python -m pytest -q. Expected: 14 tests.
5. For a local demo set PHOTO_BACKEND=memory, GENAI_ENABLED=false and a fresh
   LAB_ACCESS_TOKEN of at least 24 characters. Run python -m uvicorn app:app.
   Open http://127.0.0.1:8000/. The app does not load .env automatically.
6. Configure model access, runtime identity, CI OIDC identity and GitHub environment
   variables/secrets exactly as listed in the PDF before deploying.

## Contents
- app/: FastAPI UI/API, requirements, tests, sample, cloud adapters and Dockerfiles.
- infra/: CloudFormation (AWS) and ARM JSON (Azure) for separate V3 compute.
- .github/workflows/: test, OIDC login, image build/push, IaC deployment and smoke test.
- bootstrap/aws-ci-policy.json: scope and replace all placeholders before use.
- tools/: deployment scripts and real-cloud upload/read smoke test.

Storage, registries, identities and model access must already exist from V1/V2 and
bootstrap. The templates reuse them. No cloud credentials are included.
An upload does not call the model; the user triggers analysis separately.
Memory tests and mocked analysis do not verify real IAM or model access.
Never commit tokens or cloud keys. Follow the PDF cleanup instructions.
