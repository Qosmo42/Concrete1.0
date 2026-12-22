# ai-router

**One local endpoint. Every AI backend. Automatic fallback when one goes down.**

`ai-router` is a small, self-hosted proxy that sits between your AI coding
assistant (or any tool that speaks the Anthropic or OpenAI API) and the
actual model providers. Point your tool at `http://localhost:8787` instead
of `api.anthropic.com` or `api.openai.com`, and `ai-router` decides -- by
rules you control -- which real provider and model actually handles each
request. If that provider is rate-limited or down, it automatically falls
back to the next one in your chain.

```
┌─────────────────┐        ┌───────────────┐        ┌─────────────────────┐
│  Your coding     │  HTTP  │   ai-router   │  HTTP  │  Anthropic / OpenAI  │
│  assistant/IDE   │ ─────▶ │ (this repo)   │ ─────▶ │  / Groq / Ollama /…  │
└─────────────────┘        └───────────────┘        └─────────────────────┘
                                   │
                          config/config.yaml
                     (routes, fallback chains, retries)
```

## Why

Coding assistants increasingly let you point them at a custom base URL, but
every provider's API is just different enough that switching between them
means reconfiguring the tool, not just swapping a key. Meanwhile, the
provider you like best is also the one that occasionally rate-limits you
mid-session. `ai-router` fixes both problems once, in one place:

- **Speak one API, reach any backend.** Exposes both an Anthropic-compatible
  (`/v1/messages`) and OpenAI-compatible (`/v1/chat/completions`) endpoint.
  Whichever format your tool already speaks, point it here.
- **Route by model name, with fallback chains.** `claude-*` goes to
  Anthropic; if Anthropic 429s or 5xxs, fall through to a local Ollama model
  automatically, mid-request, with no action from you.
- **Add a provider in one file.** Anthropic, OpenAI-compatible (which also
  covers Azure OpenAI, Groq, Together, Fireworks, OpenRouter, ...) and Ollama
  ship out of the box. New backends implement one small interface.
- **Self-hosted, no telemetry.** It's ~1,500 lines of TypeScript you can
  read in an afternoon. Your API keys never leave your machine.

## Quickstart

```bash
git clone https://github.com/<you>/ai-router.git
cd ai-router
npm install

cp config/config.example.yaml config/config.yaml
# edit config/config.yaml: pick the providers/routes you want

export ANTHROPIC_API_KEY=sk-ant-...
export OPENAI_API_KEY=sk-...          # only the keys your config actually uses

npm run build
npm start
# ai-router listening on http://localhost:8787
```

Then point your tool at it. For anything using the Anthropic SDK or API
format (this includes most Claude-based coding agents):

```bash
export ANTHROPIC_BASE_URL=http://localhost:8787
```

For anything using an OpenAI-compatible "custom base URL" setting:

```
Base URL:  http://localhost:8787/v1
API Key:   anything   # ai-router doesn't check this; your real keys live in config.yaml
```

## Configuration

Everything lives in one YAML file. Here's a trimmed example -- see
[`config/config.example.yaml`](config/config.example.yaml) for the full,
commented version:

```yaml
port: 8787

providers:
  - id: anthropic
    kind: anthropic
    apiKeyEnv: ANTHROPIC_API_KEY

  - id: groq
    kind: openai # Groq speaks the OpenAI wire format
    apiKeyEnv: GROQ_API_KEY
    baseUrl: https://api.groq.com/openai

  - id: local
    kind: ollama
    baseUrl: http://localhost:11434

routes:
  # First match wins. "*" at the end of a pattern is a prefix wildcard.
  - match: 'claude-*'
    targets:
      - { provider: anthropic, model: 'claude-sonnet-4-5' }

  - match: '*' # catch-all
    targets:
      - { provider: anthropic, model: 'claude-sonnet-4-5' } # try this first
      - { provider: local, model: 'qwen2.5-coder:14b' } # fall back to this

retry:
  maxAttemptsPerTarget: 2
  backoffMs: 500
```

**How fallback works:** for a request matching a route, `ai-router` tries
each target in order. A target gets retried up to `maxAttemptsPerTarget`
times if the failure looks transient (HTTP 429, 5xx, timeout); a
non-retryable failure (4xx other than 429) moves straight to the next
target. If every target in the chain fails, the caller gets a single clear
error listing what was tried.

## Supported backends

| `kind`      | Covers                                                             |
| ----------- | ------------------------------------------------------------------- |
| `anthropic` | The Claude API                                                       |
| `openai`    | OpenAI, Azure OpenAI, Groq, Together, Fireworks, OpenRouter, and any other provider that speaks the OpenAI `/v1/chat/completions` format -- just set `baseUrl` |
| `ollama`    | Locally or self-hosted open models served via [Ollama](https://ollama.com) |

Adding a new backend that doesn't fit one of the above is one file -- see
[CONTRIBUTING.md](CONTRIBUTING.md#adding-a-new-provider).

## Exposed endpoints

| Endpoint                | Wire format           | Streaming |
| ------------------------ | ---------------------- | --------- |
| `POST /v1/messages`      | Anthropic Messages API | Yes (SSE) |
| `POST /v1/chat/completions` | OpenAI Chat Completions | Yes (SSE) |
| `GET /healthz`           | `{ "status": "ok" }`   | --        |

Both endpoints accept tool/function-calling definitions and translate them
faithfully across backends, so an agent that relies on tool use keeps
working no matter which provider actually answers the request.

## Development

```bash
npm run dev          # tsx watch mode
npm test             # vitest
npm run lint          # eslint
npm run format        # prettier --write
npm run typecheck
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full checklist and how to add
a provider or a wire format.

## Roadmap

- [ ] Cost-aware routing (pick the cheapest target that satisfies a quality
      floor, not just the first in the list)
- [ ] Per-route token-budget and rate-limit tracking
- [ ] Prometheus metrics endpoint
- [ ] Google Gemini and Mistral adapters
- [ ] Response caching for identical requests

Contributions toward any of these (or anything else useful) are welcome.

## License

[MIT](LICENSE)
