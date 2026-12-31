# Improving a control

Pick one customer outcome. Check the [catalog](catalog.yaml) for an existing control. For a new one, copy the [template](templates/control.md) into its module and choose a unique, permanent ID. Keep the folder name, front matter and catalog path in sync. The catalog and front matter use JSON syntax, a subset of YAML, so the validator needs only Python 3.

Explain the priority in business terms. Use fictional examples, cite the original technical source and name the behavior each test should observe. Update the module overview, related controls, product profile and [change history](CHANGELOG.md) where appropriate. Keep IDs stable when revising text and increment the control version for a material change.

Run the CI checks from the repository root. On Windows, use `py -3` in place of `python3` if you use the Python launcher.

```sh
python3 scripts/validate-catalog.py
python3 scripts/check-review-example.py
python3 examples/payment_timeout.py
```

Keep the template headings and include observable acceptance checks. The example check expects the fictional service to exhibit the documented eligibility gap. Update the worked report and expectations together when the exercise changes.

Ask a peer with relevant domain experience to review a new or materially changed control. When marking a control reviewed, put each of `Reviewer: <name>`, `Reviewed on: YYYY-MM-DD` and `Review record: <decision reference>` on its own line under Maintenance. Use a traceable review decision, such as the accepted review on a pull request. Money movement and custody changes need a reviewer familiar with settlement or custody respectively.

Have a lesson from a payment failure? Describe the customer outcome, the trust decision and one check that would have caught it. Use fictional names, references and amounts.

Keep customer records, private incident evidence and secrets out of contributions. See [security reporting](SECURITY.md) for sensitive findings.
