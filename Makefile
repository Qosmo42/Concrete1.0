# One command verifies everything: humans and CI run the same target.
# Locally: activate the venv first (source .venv/bin/activate), then `make check`.
# CI: pip install -e ".[dev]" puts the same tools on PATH.

.PHONY: check lint typecheck test eval eval-judge

check: lint typecheck test

lint:
	ruff check .

typecheck:
	mypy

test:
	pytest -q

# Deterministic retrieval suite (no LLM endpoint required). Writes
# evals/results/latest.json. Real implementation lands in M6 (A7-plan.md).
eval:
	@python -m rag_engine.eval.runner || { \
	  echo "make eval: harness not implemented yet (M6). See docs/design/A6-eval.md." >&2; \
	  exit 1; \
	}

# LLM-as-judge suite (needs a reachable LLM endpoint via .env). M6.
eval-judge:
	@echo "make eval-judge: judge suite arrives in M6 (docs/design/A6-eval.md)." >&2
	@exit 1
