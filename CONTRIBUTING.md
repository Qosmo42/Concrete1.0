# Contributing to CircuitLoft

Open a GitHub issue for a bug or feature request. For a bug, include the steps to reproduce it, the result you expected, and the browser you used. A small example circuit is helpful when the issue depends on a circuit or simulation.

The repository uses two shared branches. `main` is the release branch and `develop` is the integration branch. Open pull requests against `develop`. Once the checks pass, the maintainer can promote `develop` to `main` with a fast-forward update so both branches share the release commit.

Run these checks before submitting a change.

```sh
npm ci
npm run typecheck
npm test
npm run build
```

For changes to the 3D catalog, keep the GLB, its entry in `public/models/asset-manifest.json`, and any pin geometry changes together. Record the origin and redistribution terms of any new asset. For UI copy, update both English and Persian and check the Persian layout in right-to-left mode.
