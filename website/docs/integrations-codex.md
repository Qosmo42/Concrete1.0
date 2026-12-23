/integrations/codex/
Codex
Set up local JS and TS context for Codex with a project-level instruction file.

## Connect Codex

Install CodeAtlas in your project with Node.js 24 or later. Preview the changes first.

```sh
npm install -D @internet-kid/codeatlas
npx codeatlas setup --agents codex --dry-run
npx codeatlas setup --agents codex
```

Review `AGENTS.md` and add `.codeatlas/` to your ignore rules. If a nonempty `AGENTS.override.md` exists it takes precedence. Existing MCP registrations stay unchanged.

## Test a multi-file change

Check the Codex command history. In a sandbox that blocks Unix sockets, automatic mode can use private mailbox files. In a fresh session ask for a change such as “Make email validation consistent in checkout and profile settings.” The agent decides whether to follow the guidance. For a manual check run the local command.

```sh
npx codeatlas edit "consistent email validation" --auto-daemon
```

## Remove the integration

```sh
npx codeatlas setup --agents codex --remove
```

Personal instructions outside the managed block are preserved. [Read about data sharing](/docs/privacy/).
