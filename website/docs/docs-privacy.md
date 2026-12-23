/docs/privacy/
Privacy and limitations
Understand what the CLI stores, what connected agents may share and where static analysis can miss code.

## On your machine

The default CLI parses local source. No remote model or API key is required. Add `.codeatlas/` to `.gitignore` and keep indexes and generated maps private. Review ignored and generated files before searching sensitive projects. [Index details](/docs/configuration/).

## Connected services

Your coding assistant can forward snippets to its model provider. Check the provider's data policy. Optional vector search requires a model download before local inference. The playground uses bundled example files and has no access to your repository.

## Limits

CodeAtlas indexes TS, JS, TSX, JSX, CJS, MJS, CTS and MTS. It supports root tsconfig.json or jsconfig.json, first-level project references within the root, relative paths and literal imports. It skips symbolic links, common build folders, node_modules and ignored paths. Computed paths, bundler plugins and some CommonJS exports remain unresolved. Shadowed names can cause false matches. Namespace imports appear in the file graph but do not expand into individual definitions. Large-repository scan performance remains unmeasured.
