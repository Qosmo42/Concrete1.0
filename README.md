# Web Data Workbench

Inspect web pages, extract fields with CSS selectors, compare snapshots and validate records through a browser or seven MCP tools. A paid research pack fetches up to six explicitly supplied public HTTPS pages and returns extracted fields, page inventories, hashes, validation results and a change report.

## Run and deploy

Use Node.js 22 or newer. Run `npm ci`, `npm test` and `npm run build` to check the source and build a standalone module. With the Cloudflare CLI authenticated, run `npx cf deploy` to deploy the configured Worker. No storage bindings are required.

The Worker serves `/` for the browser preview, `/mcp` for stateless JSON-RPC over HTTP, and `/payments` for payment details. MCP tools include HTML inventory, CSS extraction, snapshot comparison, record validation, crawl planning, a one-page URL preview and purchase options.

## Hosted version

The [live version URL](https://web-data-workbench-gptenv-x402-catalog.defcronyke.workers.dev/) hosts this service as a version of the existing catalog Worker. Cloudflare rejected creating a separate Worker because the account reached its 100 Worker limit. The catalog's production traffic remains on its existing version. Version URLs are subject to Cloudflare version retention and are not a production deployment of a separate Worker.

The [MCP endpoint](https://web-data-workbench-gptenv-x402-catalog.defcronyke.workers.dev/mcp) and the private plugin package in `plugin/` use that version alias. Change the target to the new Worker URL when a separate Worker can be deployed.

## Free and paid use

`POST /v1/preview` accepts one HTML document up to 64 KiB and field rules. `POST /v1/research-pack` accepts up to six public HTTPS URLs and costs US$3 in USDC on Base via x402. The service checks DNS and robots.txt, refuses redirects and limits page sizes. It reads static HTML without running JavaScript. Sites may refuse access, and the result records per-page failures.

Example request body

```json
{"urls":["https://example.com/"],"rules":[{"name":"title","selector":"title","required":true}],"schema":[{"name":"title","type":"string","required":true}],"baseline":[]}
```

For Stripe, send the same request to `POST /v1/checkout`, open the returned checkout URL, then send the request to `POST /v1/stripe-research-pack` with the session ID in the `stripe-checkout-session` header. Configure `WORKBENCH_STRIPE_SECRET_KEY` for the intended account. Delivery checks the paid session, amount, currency, product and request hash. Manual ETH or EVM, Bitcoin, Interac and PayPal instructions are available at `/payments`. Manual transfers require separate matching and delivery.

## License

MIT. See [LICENSE](LICENSE).
