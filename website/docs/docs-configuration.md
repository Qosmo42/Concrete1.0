/docs/configuration/
Configuration and cache
Manage the local SQLite index, project roots and automatic workers.

Each command refreshes the index. CodeAtlas checks device, inode, size, mtime and ctime against SQLite. If metadata changes, it reads the source and compares its hash to decide whether to parse it again. The index caches module resolution probes. A change to the indexed file set or a probed path, including inherited configuration files, invalidates the cache. Unchanged maps can load without importing TypeScript. It verifies source hashes before returning code. Watch mode batches file events. Press Ctrl+C to stop it.

Add `.codeatlas/` to the target project's `.gitignore`. The directory holds `index.db`, `project-map.json`, `symbols.json`, `dependencies.json` and `architecture.md`. Semantic search adds `vectors.db`. The index contains terms from source and comments. Keep it private. After stopping all processes, you can remove the generated index files and rebuild them. Keep downloaded models separately if you want to avoid downloading them again.

## Daemon and environment

Rerun `codeatlas setup` to update existing agent instructions. Codex, Claude Code and Cursor are prompted to use `codeatlas edit "short task" --auto-daemon`. It reuses the project daemon or starts a detached worker on demand. A new worker receives the first edit over its private parent channel and answers from the index it just opened. Later requests refresh the index. An automatically started daemon stops after five idle minutes. On Unix, a denied socket listen (EPERM or EACCES) switches the worker to private files under `.codeatlas/`. The child keeps its sandbox restrictions. If neither transport works, automatic mode runs the same query in the CLI. Set `CODEATLAS_DAEMON=0` to skip automatic startup or `CODEATLAS_TRACE=1` to print the chosen transport to stderr. Ordinary `edit` stays standalone.

Keep `.codeatlas/` out of version control. The file transport writes query and response text to a worker-specific directory (0700) using unique files (0600) and atomic rename. It removes messages after exchange and removes the worker directory on normal shutdown. Abrupt termination can leave files behind. Clients ignore stale worker heartbeats. Use only trusted worktrees.

To verify reuse, issue two requests in the same project with tracing enabled. The second successful response should have the same worker ID and a higher sequence number. Diagnostics go to stderr, leaving source output unchanged.

```sh
CODEATLAS_TRACE=1 codeatlas edit "cart validation" --auto-daemon
CODEATLAS_TRACE=1 codeatlas edit "checkout form" --auto-daemon
```

For manual control, keep one terminal running `codeatlas daemon` in the project directory. In another terminal run `codeatlas edit "add checkout validation" --daemon`. Ctrl+C stops the process. This opt-in process keeps the tokenizer and TypeScript language service in memory and checks for changes on each request. The first request initializes the program. It uses local IPC. On Unix, keep the project path short enough for the socket and restrict write access to the owner of `.codeatlas`. Ordinary CLI usage needs no background service.
