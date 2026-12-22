# XAF transfer checks | English and French
Can a customer submit the same transfer twice? This fictional app accepts a unique reference once, then returns HTTP 409 for any repeat. No real transfers, bank code or client data.

## Review the evidence
- [Seven manual checks and an illustrative bug report](QA-REPORT.md)
- [18 passing API checks](api-results.txt) covering boundary values, malformed inputs and duplicate references
- [Postman collection](QA.postman_collection.json), [Playwright scenarios](transfer.spec.js) and [Cypress scenarios](transfer.cy.js). These suites are provided for reproduction. Only the Node API suite and manual API checks are reported as passed.

## Reproduce
Use Node 24. Run `node server.js` and open http://127.0.0.1:4173. Enter Amina, 5000 and TX-001. Switch languages and submit twice. Confirm that the second submission is rejected. The server stores references in memory and resets on restart.

In a second terminal run `npm test`. To run browser checks, install dependencies with `npm ci`, then run `npx playwright install chromium`, `npm run ui` and `npm run cy` in sequence. Each suite resets the same local fixture. Use the Postman collection only against this isolated demo.

## Scope
This demo tests reference uniqueness. It does not model settlement or persistence. Compare with [Transfer QA Lab](https://github.com/skia-dac/transfer-qa-lab), which replays the first receipt when the request is identical.
