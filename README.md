# Cloud Spend Allocation Studio

Allocate cloud billing CSV costs to teams, reconcile invoice totals, compare chargeback scenarios and check budgets. The service uses decimal arithmetic with nine fractional digits and conserves each row's cost across weighted splits, including credits.

## Production

The [Cloudflare Pages Functions production service](https://cloud-spend-allocation-studio.pages.dev/) runs a module Worker in advanced mode. Its [MCP endpoint](https://cloud-spend-allocation-studio.pages.dev/mcp) exposes nine tools. Cloudflare Pages Functions use the account's Workers request and CPU quotas. Usage is subject to the account's plan and limits.

## Use

Send a JSON object to `POST /v1/preview` with a `csv` string and optional `rules`, `invoices` and `budgets`. The free preview supports 20 rows. The paid `POST /v1/spend-report` endpoint supports up to 10,000 rows within a 256 KiB request and costs US$3 in USDC on Base.

Required CSV columns are `BillingCurrency` and `BilledCost`. Invoice reconciliation also uses `InvoiceId`. Rules match exact CSV field values in order and split costs by positive integer weights. Unmatched rows go to `unallocated`. Currency conversion is unsupported. This is a subset of FOCUS validation.

Example

```json
{"csv":"BillingCurrency,BilledCost,InvoiceId,BillingAccountId\nUSD,120.50,inv-1,shared","rules":[{"match":{"BillingAccountId":"shared"},"split":[{"team":"Product","weight":3},{"team":"Platform","weight":1}]}],"invoices":[{"currency":"USD","invoiceId":"inv-1","cost":"120.50"}]}
```

The `/payments` endpoint lists payment options. Stripe checkout uses `POST /v1/checkout` and `POST /v1/stripe-report` with the same input and a `stripe-checkout-session` header. Configure `STUDIO_STRIPE_SECRET_KEY` as a Pages secret for the intended account. Manual transfers require matching and delivery.

## Build and deploy

Use Node.js 22 or newer. Run `npm ci`, `npm test` and `npm run build:pages`. The output is `pages/_worker.js`. Deploy it as a Cloudflare Pages advanced-mode module Worker to the project's production branch. The project requires the `nodejs_compat` compatibility flag. See `scripts/deploy-pages.py` for the authenticated Cloudflare CLI deployment command.

No billing data is stored by the application. Sending data to the hosted endpoint still transmits it to Cloudflare. Review your organization's data handling requirements before use.

MIT. See [LICENSE](LICENSE).
