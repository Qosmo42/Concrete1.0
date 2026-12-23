# OpenClaw Social

Open-source TypeScript framework for agent-driven social media automation.

## Design Goals

- **Fork-friendly**: Core stays tiny. Platform logic lives in adapters.
- **Deterministic execution**: TypeScript handles scheduling, retries, posting. No tokens burned on every run.
- **Agent-ready**: MCP server layer so Claude / OpenClaw / any agent can drive it conversationally.
- **Voice-aware**: Ingest past posts → generate style profile → draft in the user's voice.
- **Local-first**: Runs on your machine. Credentials never leave your runner.

## Architecture

```
core/          # queue, scheduler, retry, config — no platform knowledge
adapters/      # one folder per platform, all implement the same interface
mcp/           # optional MCP server that exposes the engine as tools
voice/         # post ingestion + style profile generation
```

## Quick Start

```bash
npm install
npx openclaw-social run --manifest examples/manifest.yaml
```

## Adapter Interface

Every platform implements:

```ts
interface SocialAdapter {
  authenticate(credentials: Record<string, string>): Promise<void>;
  publish(post: Post): Promise<PostResult>;
  schedule(post: Post, when: Date): Promise<string>;
  fetchAnalytics(postId: string): Promise<Analytics>;
  engage?(action: EngageAction): Promise<void>;
}
```

See `src/types.ts` for the full contract.

## Status

Scaffold only. X adapter is a stub. MCP server is a stub. Voice pipeline is sketched.

MIT License.
