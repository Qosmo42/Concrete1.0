# agent-board

A self-hosted project board that **you and your AI agents share**.

Plan in an outline, track on a Kanban board, and let agents (Claude Code, Codex, or any
MCP client) read and update the same board from any machine. Every change records **who**
made it, a person or an agent, and **any change can be undone**.

- **Outline + board, always in sync.** Type your plan like a doc (Enter, Tab, Shift+Tab).
  Anything with a status shows up as a card. Drag a card to change its status.
- **Built for agents.** A built-in [MCP](https://modelcontextprotocol.io) endpoint gives agents
  tools like `get_project`, `add_outline` and `update_item`. They read and write the same
  Markdown outline format you see.
- **Full history and undo.** Agents are allowed to act. You can see what they did and revert
  any single change. Undo refuses to overwrite newer work.
- **Live.** Changes from any tab, machine or agent appear instantly.
- **Small and private.** One Node process, one SQLite file. No accounts, no cloud.

## Quick start

Requirements: Node.js 22.13+ and [Bun](https://bun.sh) (used as the package manager).

```sh
git clone https://github.com/yagyesh-bobde/agent-board.git
cd agent-board
bun install
bun run build
bun run start          # http://127.0.0.1:7420
```

For development with hot reload (API on :7420, web on :5173):

```sh
bun run dev
```

## Connect an agent

The MCP endpoint is `http://<host>:7420/mcp` (Streamable HTTP, stateless).

```sh
claude mcp add --transport http agent-board http://127.0.0.1:7420/mcp \
  --header "x-actor-name: claude-code@$(hostname -s)"
```

The `x-actor-name` header is the name shown in the history. See [docs/agents.md](docs/agents.md)
for the full tool list, other clients and the REST API.

## Configuration

All settings are environment variables (see [.env.example](.env.example)):

| Variable               | Default          | What it does                                              |
| ---------------------- | ---------------- | --------------------------------------------------------- |
| `AGENT_BOARD_HOST`     | `127.0.0.1`      | Address to listen on.                                     |
| `AGENT_BOARD_PORT`     | `7420`           | Port.                                                     |
| `AGENT_BOARD_DATA_DIR` | `~/.agent-board` | Where `board.db` lives. Your data never goes in the repo. |
| `AGENT_BOARD_TOKEN`    | _(unset)_        | If set (16+ chars), every API and MCP call must send it.  |
| `AGENT_BOARD_WEB_DIST` | `apps/web/dist`  | Built web app to serve.                                   |

Running it for all your machines (for example over Tailscale) is covered in
[docs/self-hosting.md](docs/self-hosting.md).

## How it works

```
packages/contracts   Shared zod schemas + types (domain, inputs, outline format)
apps/server          Node HTTP server: REST API, live updates (SSE), MCP endpoint, SQLite
apps/web             React + Vite + Tailwind web app (outline + board)
```

- Items form a tree per project. Each item has one status: `none`, `todo`, `in_progress`
  or `done`. Items with status `none` live only in the outline (groups, notes, ideas).
- Every write goes through one service (`apps/server/src/board/service.ts`) that validates
  input, writes in a transaction, and appends one history event with enough data to undo it.
- Clients subscribe to `/api/stream` and refetch when anything changes.

## Development

```sh
bun run check   # typecheck + lint + format check + tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
