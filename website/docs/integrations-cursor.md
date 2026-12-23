/integrations/cursor/
Cursor
Set up local JS and TS context for Cursor with a project-level instruction file.

## Connect Cursor

Install CodeAtlas in your project with Node.js 24 or later. Preview the changes first.

```sh
npm install -D @internet-kid/codeatlas
npx codeatlas setup --agents cursor --dry-run
npx codeatlas setup --agents cursor
```

Review `.cursor/rules/codeatlas.mdc` and add `.codeatlas/` to your ignore rules. The generated project rule sets `alwaysApply: true`. If that file already contains an unmanaged rule, setup stops to protect it.

## Test a multi-file change

Open the project in Cursor, inspect the project rules and start a new Agent chat. Look for an edit query in the terminal actions. In a fresh session ask for a change such as “Make email validation consistent in checkout and profile settings.” The agent decides whether to follow the guidance. For a manual check run the local command.

```sh
npx codeatlas edit "consistent email validation" --auto-daemon
```

## Remove the integration

```sh
npx codeatlas setup --agents cursor --remove
```

Personal instructions outside the managed block are preserved. [Read about data sharing](/docs/privacy/).
