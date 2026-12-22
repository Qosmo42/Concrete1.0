# Agents and the API

agent-board treats agents as first-class users. They connect over MCP (recommended) or the
REST API, and every change they make is attributed to them in the history.

## MCP

Endpoint: `POST http://<host>:7420/mcp`. Streamable HTTP in **stateless** mode, so any number
of agents on any number of machines can connect without sessions.

### Claude Code

```sh
claude mcp add --transport http agent-board http://<host>:7420/mcp \
  --header "x-actor-name: claude-code@$(hostname -s)"
```

If the server has a token, add `--header "Authorization: Bearer <token>"`.

### Other clients

Any MCP client that supports Streamable HTTP can use the same URL and headers. For clients
that only speak stdio, use a bridge such as `mcp-remote`:

```sh
npx mcp-remote http://<host>:7420/mcp --header "x-actor-name: my-agent"
```

### Identity

| Header                  | Meaning                                                       |
| ----------------------- | ------------------------------------------------------------- |
| `x-actor-name`          | Name shown in the history, e.g. `codex@laptop`.               |
| `x-actor-kind`          | `human` or `agent` (REST only; MCP calls are always `agent`). |
| `Authorization: Bearer` | Required when the server runs with `AGENT_BOARD_TOKEN`.       |

Without `x-actor-name`, the history uses the client's user agent name (for example `curl`).

### Tools

| Tool              | What it does                                                      |
| ----------------- | ----------------------------------------------------------------- |
| `list_projects`   | Projects with key and goal.                                       |
| `get_project`     | The full outline as an indented list with short ids and statuses. |
| `list_items`      | Items filtered by project and/or status (the board view).         |
| `create_project`  | New project. Key is derived from the name when omitted.           |
| `add_item`        | One item, optionally under a parent and after a sibling.          |
| `add_outline`     | Many nested items from a Markdown list in one call.               |
| `update_item`     | Change title, status or notes.                                    |
| `move_item`       | Re-parent and/or reorder.                                         |
| `delete_item`     | Delete an item and its children (undoable).                       |
| `recent_activity` | Recent changes with event ids.                                    |
| `undo`            | Revert one change by event id.                                    |

Items are referenced by short id (`WEB-12`) or full id; projects by key (`WEB`) or id.

### Outline format

`get_project` returns, and `add_outline` accepts, the same format:

```md
- [x] WEB-1 Pick a stack
- WEB-3 Launch work
  - [~] WEB-4 Build the app
  - [ ] WEB-5 Marketing site
    - WEB-6 Landing page
```

`[ ]` todo, `[~]` in progress, `[x]` done, no marker means no status (outline only). Two
spaces per level. When adding, leave out the short ids; they are assigned for you.

## REST API

All endpoints are under `/api` and return JSON. Errors are `{ "error": "message" }` with
status 400 (invalid), 401 (token), 404 (not found) or 409 (conflict).

| Method | Path                         | Body / query                                                 |
| ------ | ---------------------------- | ------------------------------------------------------------ |
| GET    | `/api/health`                | No auth needed.                                              |
| GET    | `/api/board`                 | All projects and items in one payload.                       |
| GET    | `/api/projects`              | `?archived=true` to include archived.                        |
| POST   | `/api/projects`              | `{ name, key?, goal?, description?, color? }`                |
| PATCH  | `/api/projects/:ref`         | `{ name?, goal?, description?, color?, archived? }`          |
| POST   | `/api/projects/:ref/outline` | `{ outline, parentId? }`                                     |
| GET    | `/api/items`                 | `?project=WEB&status=todo,in_progress`                       |
| POST   | `/api/items`                 | `{ projectId, title, parentId?, status?, notes?, afterId? }` |
| PATCH  | `/api/items/:ref`            | `{ title?, status?, notes? }`                                |
| POST   | `/api/items/:ref/move`       | `{ parentId, afterId? }`                                     |
| DELETE | `/api/items/:ref`            |                                                              |
| GET    | `/api/events`                | `?project=&item=&limit=&before=`                             |
| POST   | `/api/events/:id/undo`       |                                                              |
| GET    | `/api/stream`                | Server-sent events: `ready`, `change`, `ping`.               |

`afterId`: omit to append, `null` to put first, or a sibling id to insert after it.
