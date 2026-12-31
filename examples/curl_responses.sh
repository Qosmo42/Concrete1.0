#!/usr/bin/env bash
# Quickstart curl call to GPT-6.3 Astra via the OpenAI Responses API
# Usage: OPENAI_API_KEY=sk-... bash examples/curl_responses.sh "Your prompt here"

set -euo pipefail

if [[ -z "${OPENAI_API_KEY:-}" ]]; then
  echo "Error: set OPENAI_API_KEY before running this script." >&2
  exit 1
fi

PROMPT="${1:-Give me three high-leverage ways to keep GPT-6.3 Astra under the 272K context cliff.}"
EFFORT="${ASTRA_EFFORT:-medium}"

curl -fsS https://api.openai.com/v1/responses \
  -H "Authorization: Bearer ${OPENAI_API_KEY}" \
  -H "Content-Type: application/json" \
  --json "$(python3 -c 'import json,sys; print(json.dumps({"model":"gpt-6.3-astra","reasoning":{"effort":sys.argv[2]},"input":sys.argv[1]}))' "$PROMPT" "$EFFORT")"
