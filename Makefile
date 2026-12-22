# MiniLLM convenience commands. Run `make help`.
PY ?= .venv/bin/python

help:
	@echo "make setup       create .venv and install Python + frontend dependencies"
	@echo "make data        generate synthetic data, train tokenizer, tokenise dataset"
	@echo "make train       full training run (default 2000 steps)"
	@echo "make train-quick 300-step experiment"
	@echo "make chat        chat in the terminal"
	@echo "make api         start FastAPI on :8000"
	@echo "make web         start Next.js on :3000"
	@echo "make test        run the test suite"

setup:
	python3 -m venv .venv && $(PY) -m pip install -r requirements.txt
	cd frontend && npm install

data:
	$(PY) -m scripts.generate_data
	$(PY) -m scripts.train_tokenizer
	$(PY) -m scripts.prepare_data

train:
	$(PY) -m scripts.train

train-quick:
	$(PY) -m scripts.train --max-steps 300 --eval-interval 50

chat:
	$(PY) -m scripts.chat

api:
	$(PY) -m uvicorn api.main:app --reload --port 8000

web:
	cd frontend && npm run dev

test:
	$(PY) -m pytest -q

.PHONY: help setup data train train-quick chat api web test
