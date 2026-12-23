# Contributing to CodeAtlas

Use Node.js 24 or later and a checkout with Git tags. Read [MITNC-1.0](LICENSE) before contributing. For vulnerabilities use [private reporting](SECURITY.md).

## CLI and extensions

```sh
npm ci
npm test
npm run test:packages
```

Tests build the CLI and both workspaces. Package checks install local tarballs in temporary directories on Unix. To require socket transport on supported systems run `REQUIRE_SOCKET=1 npm test`.

Use small public or synthetic fixtures. For search changes report the task, expected files, token budget and observed output. Run `npm run benchmark` for the bundled benchmark. Keep raw private logs, caches and project snapshots out of commits.

## Website

```sh
npm --prefix website ci
(cd website && npx playwright install chromium --only-shell)
npm run site:build
npm run site:test
npm run site
```

Each Markdown file in `website/docs` starts with a trailing-slash URL, title and description on separate lines, then a blank line and the article. Review Markdown as source code because the renderer permits HTML. Restart the dev server after editing articles. The build prerenders pages and generates metadata, a sitemap and crawler rules. The browser suite tests the development UI SDK bridge and the production build.

To update the recorded demo, run `npm run build:cli` followed by `npm --prefix website run record`. Review `website/src/examples.json` against the sample in `website/example`. Publish only sanitized benchmark data. Keep failed lookups and configuration limitations visible.

## Releases and deployment

Use an annotated semantic version tag with a short title, blank line and one bullet per user-facing change. Pages builds from master with full history on relevant pushes, version tags, published releases and manual dispatch. The changelog reads Git tags. Publishing a GitHub Release does not publish to npm. Check the packed files and version before a separate npm release.

### Optional site services

Both integrations are disabled by default. Repository Actions variables are public build inputs. Never supply account credentials or API keys. Only after approval, set the relevant variable and rerun the Pages workflow.

- `GOOGLE_SITE_VERIFICATION` accepts the content value of the Search Console HTML tag. Verify the URL-prefix property and submit [sitemap.xml](https://codeatlas.internetkid.me/sitemap.xml) separately.
- `CLOUDFLARE_WEB_ANALYTICS_TOKEN` accepts a 32-character hexadecimal site token. Setting this enables the analytics beacon. Check privacy disclosures and avoid enabling a second injected beacon.

Remove the variable and redeploy to disable either integration. Verify the live HTML after deployment.
