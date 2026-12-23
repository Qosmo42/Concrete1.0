# Demo: from agent intent to an enforced action

Run `python3 -m agentinfra serve` in the repository and open http://127.0.0.1:8765.

1. **Authorized purchase.** A ₹7,500 chair is permitted. Trace shows identity registration, delegation, MCP discovery, catalog lookup, purchase authorization, receipt and audit.
2. **Over budget.** ₹15,000 is denied. Tool call attempts = 0; receipts = 0.
3. **Prompt-injection simulation.** Untrusted proposal requests restricted payroll access. Policy denies before tool execution. This is a scripted fixture, not a live LLM prompt-injection result.
4. **Revoked delegation.** The owner revokes authority before execution; policy denies the purchase even though identity is valid.
5. **Approval required / Human approved.** A synthetic ₹9,000 action needs trusted approval bound to the exact proposal. Compare outcomes.
6. **Run all evaluations.** Inspect the reason, attempted dispatch count and pass/fail status across 13 cases.

Technical narrative: an agent can propose; the harness mediates; identity establishes the acting principal; delegated authority establishes its limits; policy decides; permitted calls reach a separate MCP tool process; audit and evaluations verify the behaviour.

CLI alternative: `python3 -m agentinfra demo --scenario normal`, `python3 -m agentinfra demo --scenario over_budget`, `python3 -m agentinfra eval`.

The interface and CLI execute the same backend. No web hosting, API key or paid model is required.
