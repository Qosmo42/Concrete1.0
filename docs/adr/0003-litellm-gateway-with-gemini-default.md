# Route Claude and Codex SDKs through LiteLLM Gateway with Gemini as the default backing provider

Both Claude Agent SDK (`/v1/messages`) and Codex SDK (`/v1/responses`) route through LiteLLM Proxy backed by `GEMINI_API_KEY` by default, while remaining drop-in compatible with `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` when added. All provider secrets live only in Forge Remote / LiteLLM environment variables, Forge-to-Remote calls are verified with Atlassian Forge Invocation Token (FIT) JWTs, and every spend entry records both the agent and the actual backing model.

## Considered Options

- **Direct Anthropic and OpenAI SDK calls only**: Requires paid keys from both vendors to run live demos and provides no unified virtual-key budget enforcement across providers.
- **Simulated-only mode**: Zero API cost, but cannot demonstrate live agent execution, real token tracking, or LiteLLM budget enforcement.

## Consequences

- Live runs work out of the box with a single `GEMINI_API_KEY` while preserving real token accounting and LiteLLM virtual-key `max_budget` caps.
- Protocol translation via LiteLLM may omit vendor-specific reasoning features compared to native Anthropic/OpenAI endpoints, so the UI and ledger explicitly display the backing model on every run.
