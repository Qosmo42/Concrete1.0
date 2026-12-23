/docs/cli/
CLI reference
Look up commands for indexing, finding code, building agent context and managing integrations.

Install the [scoped package](/docs/installation/) first. Commands below use a local npm installation. Pass `--root /path/to/app` before the command to target another checkout.

## Find and edit

| Command after `npx codeatlas` | Result |
| --- | --- |
| `brief "add a signup field"` | Default summary with confidence and locations |
| `edit "fix token refresh" --tokens 600` | Relevant code, owners and callers |
| `search "useSession" --mode symbol` | Ranked candidate list |
| `context "useSession" --depth 2` | Focused source and referenced definitions |
| `refs src/auth.ts refreshToken` | TypeScript references including aliases |
| `dependencies src/App.tsx` | Imports by distance |
| `impact src/auth.ts` | Direct and transitive importers |
| `changes HEAD` | Changed symbols and affected files |

## Manage your index

| Command | Purpose |
| --- | --- |
| `init` or `update` | Refresh the index manually |
| `map` | Inspect exports and local imports |
| `watch` | Reindex after changes |
| `daemon` | Keep a worker running for edit requests |
| `setup --dry-run` | Preview project instructions |
| `setup --remove` | Remove managed instructions |
| `models` | Download weights with the embeddings workspace |
| `mcp` | Start the optional stdio server |

Use `npx codeatlas help edit` to list flags. [More on editing sessions](/docs/editing/) and [optional packages](/docs/extensions/).

## Example output
