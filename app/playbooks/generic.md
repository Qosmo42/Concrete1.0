# Playbook: generic

Partner typed a free-form request. First decide whether it is really one of the known kinds:
- Asking whether a doctor/clinic/specialist is covered or in-network → finish immediately with
  `summary` = "Redispatching as verify_provider" and put `{"redispatch": {"kind": "verify_provider", "input": {"provider_name": "...", "specialty": "...", "city": "..."}}}` as the **only** content of `summary` after that sentence on a new line, JSON on its own line. The runner creates the new task.
- Anything else: research with the tools you have, record evidence where you make factual claims about coverage, and finish with a plain-English answer. If the request needs an action we cannot take yet (calling, emailing, submitting a form), say so and use `request_human` with the exact steps for Partner.
