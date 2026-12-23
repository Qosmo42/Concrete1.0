/docs/quickstart/
Quickstart
Go from an empty index to a focused code snippet, then connect a coding agent.

## 1. Install in your project

```sh
npm install -D @internet-kid/codeatlas
```

Add `.codeatlas/` to `.gitignore`. For [other package managers](/docs/installation/), use the matching local runner.

## 2. Describe a change

```sh
npx codeatlas edit "fix session token refresh" --tokens 600
```

Replace the example with a task from your application. Expect file paths, line ranges and snippets. If the results are ambiguous, inspect another match with `--pick 2`. [Explore the sample app](/#commands) to see output for this exact query.

## 3. Connect an agent

```sh
npx codeatlas setup --dry-run
npx codeatlas setup
```

Review the generated project instructions and start a fresh agent session. Ask for a change that touches multiple files. Check the command history for `codeatlas edit`. If detection missed a tool, [choose it explicitly](/integrations/).

## Troubleshooting

If npm cannot find the command, confirm that you installed the scoped package in the current project. If results look incomplete, check ignore rules, inspect the map with `npx codeatlas map` and raise the token budget. Verify edits using your project's tests.
