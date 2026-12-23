/docs/extensions/
Optional packages
Build the MCP server or local E5 embeddings from a matching source checkout. Only the core CLI is published to npm.

| Package | Provides |
| --- | --- |
| `@internet-kid/codeatlas` | CLI, JavaScript API, index, task search, dependencies and context |
| `@internet-kid/codeatlas-mcp` | Optional stdio server for `codeatlas mcp` |
| `@internet-kid/codeatlas-embeddings` | Optional `codeatlas models` command, semantic and hybrid modes |

Only the CLI is published on npm. MCP and embeddings are optional source builds. To build local packages, clone the matching version and run the following commands.

```sh
git clone --branch v0.5.1 https://github.com/internet-kid/CodeAtlas.git
cd CodeAtlas
npm ci
npm run build
npm pack --workspaces --include-workspace-root
```

From your application directory, replace the path with the checkout location. Install either optional package independently alongside the CLI.

```sh
atlas=/absolute/path/to/CodeAtlas
npm install -D "$atlas/internet-kid-codeatlas-0.5.1.tgz"
npx --no-install codeatlas "validate email"
# Optional MCP server
npm install -D "$atlas/internet-kid-codeatlas-mcp-0.5.1.tgz"
# Optional local vectors
npm install -D "$atlas/internet-kid-codeatlas-embeddings-0.5.1.tgz"
npx --no-install codeatlas models
```

For development, `npm ci` links both workspaces. Run `npm test` to build and test them. Run `npm run test:packages` to check isolated tarball installs. The npm CLI install skips both workspaces. If upgrading an older checkout, rerun `npm ci` and `npm run build` to keep all features and the existing Codex command.

## Local embeddings

With the embeddings workspace built, download the pinned multilingual-e5-small q8 model with curl. The files take about 130 MiB under `.codeatlas/models/embedding`. Search runs offline. If you launch from another directory, set `CODEATLAS_MODEL` to the absolute model directory in your shell or MCP configuration.

```sh
npm run models
node dist/cli.js --root /path/to/app search "switch languages" --mode semantic
node dist/cli.js --root /path/to/app context "delete notifications" --mode hybrid --depth 2 --tokens 800
```

```js
const rows = await atlas.searchSemantic("cancel a subscription", "semantic");
const context = await atlas.getSemanticContext({
  query: "where are payments processed", mode: "hybrid", maxTokens: 800
});
console.log(atlas.embeddingStats);
```

CodeAtlas embeds a symbol's name, path and selected terms from comments and code. The cache key combines model metadata with the description. The first query embeds every distinct description. Later queries reuse unchanged vectors. The asynchronous API defaults to hybrid search. CLI and MCP users select vector modes explicitly. The default auto mode does not load a model.

## Codex and MCP

After building the MCP workspace, register the server from the CodeAtlas checkout. Skip registration if the server is already configured. The model path is optional and only needed for semantic and hybrid queries.

```sh
codex mcp add codeatlas --env CODEATLAS_MODEL="$PWD/.codeatlas/models/embedding" --env CODEATLAS_CACHE_BASE="$PWD/.codeatlas/workspaces" -- "$(command -v node)" "$PWD/dist/cli.js" mcp
codex mcp get codeatlas
```

The server uses the client's working directory and starts indexing on the first tool call. `CODEATLAS_CACHE_BASE` keeps each project's cache in a separate directory. In a new project session, ask Codex to call `codeatlas.context` in auto mode. To unregister the server, run `codex mcp remove codeatlas`. See the [Codex MCP guide](https://developers.openai.com/codex/mcp/).

Other stdio clients can use an explicit project root.

```json
{
  "mcpServers": {
    "codeatlas": {
      "command": "node",
      "args": ["/path/to/CodeAtlas/dist/cli.js", "--root", "/path/to/app", "mcp"]
    }
  }
}
```

The server exposes `brief`, `map`, `search`, `dependencies`, `impact` and `context`. Search and context accept `mode`. Dependencies and context accept `depth`. Use trusted projects and clients. Clients may forward snippets to external providers. Exclude sensitive files before indexing.
