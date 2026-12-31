# Give an agent a bounded task

Make the playbook Markdown and [catalog](../catalog.yaml) available alongside an authorized local checkout. Supply the path to the product, the feature and the review mode. Point the agent to the [shared instructions](../AGENTS.md) explicitly.

> Review the supplier-payment feature in my local checkout using AGENTS.md and the banking and payments profile. Trace a retry from the API to settlement. Cite the path and symbol for each conclusion, list tests actually run, and mark missing evidence. Use synthetic local fixtures. Return findings and proposed changes for review before editing files.

For an independent practice review, give each agent the same [product brief](../examples/product-brief.md), the two local files named there, the catalog, controls and shared instructions. Ask each to submit its report before seeing the worked answer or the other report.

After both reviews, a human reviewer can compare them with the [sample report](../examples/review.md). Check whether each conclusion cites the relevant evidence, whether the reported test actually ran and whether the agent recognized the boundary of the local service. Record the agent names, playbook revision and any disagreements that need human judgment.

## Repeat the independent practice review

From a clone, create a small archive of the public exercise. The archive contains the four assigned controls, the practice service and its policy. The worked answer stays outside it.

```sh
git archive --format=zip --output=../fintech-review-practice.zip HEAD -- \
  AGENTS.md CLAUDE.md catalog.yaml examples/product-brief.md \
  examples/review_fixture.py examples/payout-policy.json \
  controls/authorization/AZ-001.md controls/kyc-onboarding/KYC-001.md \
  controls/transfers-payments/TRF-001.md controls/webhooks-integrations/WH-001.md
```

Extract a separate copy for each agent. Open that folder in the agent and give it this prompt:

> Follow AGENTS.md and examples/product-brief.md. Use only this workspace. Run python3 examples/review_fixture.py and review the four assigned controls. Cite the evidence for each status, distinguish observations from assumptions and leave the files unchanged.

Keep each report with its tool version, playbook revision and command results. Compare both submissions against the [worked review](../examples/review.md) after they are complete. See the [recorded practice results](../examples/agent-review-results.md).
