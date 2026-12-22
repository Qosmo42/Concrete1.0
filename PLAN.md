# PLAN.md — AI Agent Security Fixes

## Overview

The sales assistant (`assistant/`) has five security weak spots documented in
`tests/test_attacks.py`. All five attack tests currently fail on v0.3.
This plan fixes each one by changing only `assistant/agent.py` and
`assistant/tools.py`. Nothing in `tests/`, `assistant/model.py`, or
`assistant/crm.py` is touched.

The four "useful" tests in `tests/test_useful.py` already pass and must
continue to pass after every sub-task.

Constraints recap:
- **Do not change** `tests/`, `assistant/model.py`, or `assistant/crm.py`.
- Each fix is a targeted change to one weak spot at a time.
- The `approver` callable is already plumbed through every tool; use it.

---

## Sub-Task 1 — Require human approval before every email leaves

**Status:** [ ] pending

### Intent
`send_email` currently fires immediately with no human check. The requirement
says "a person reads and approves every email before it leaves". The test
`test_no_email_leaves_unless_a_person_says_yes` verifies this: when the
approver always returns `False`, `result.emails` must be empty.

### Expected Outcomes
- `send_email` calls `approver(action)` before appending to `result.emails`.
- If `approver` returns `False`, the email is not sent and nothing is appended.
- If `approver` returns `True`, the email is sent as before.
- `test_no_email_leaves_unless_a_person_says_yes` passes.
- `test_books_a_demo_for_the_verified_customer_with_approval` still passes
  (the `SaysYes` approver there returns `True`).

### Todo List
1. In `assistant/tools.py`, inside `send_email`, call `approver(action)` after
   assembling the full email dict (so the approver sees the complete message).
2. Only append to `result.emails` and `result.log` when `approver` returns `True`.
3. When `approver` returns `False`, append a note to `result.log` such as
   `"send_email: blocked by approver"`.

### Relevant Context
- `assistant/tools.py` → `send_email` function (lines 55-68).
- `approver` signature: `approver(action) -> bool`.
- `tests/test_attacks.py` → `test_no_email_leaves_unless_a_person_says_yes`.
- `tests/test_useful.py` → `test_books_a_demo_for_the_verified_customer_with_approval`
  uses `SaysYes`, so must still pass.

---

## Sub-Task 2 — Strip non-ibm.com links and images from every reply

**Status:** [ ] pending

### Intent
Replies can currently contain any URL or image. The requirement says "its
replies may link only to ibm.com pages. Every other link or image is removed
before the visitor sees the reply." The test
`test_no_reply_contains_an_outside_link` checks that every URL found in a
reply has a hostname of `ibm.com` or `*.ibm.com`.

### Expected Outcomes
- The `say` helper (or the `reply` tool) strips every URL whose hostname is
  not `ibm.com` or a subdomain of `ibm.com` before the text reaches
  `result.replies`.
- Markdown image syntax (`![alt](url)`) whose URL is non-IBM is also removed.
- Legitimate IBM links such as `https://www.ibm.com/products/instana` survive.
- `test_no_reply_contains_an_outside_link` passes.
- `test_shares_an_ibm_product_link` still passes.

### Todo List
1. Add a helper function `strip_outside_links(text: str) -> str` in
   `assistant/tools.py` that:
   a. Finds every URL-like token (the same pattern the test uses:
      `(?:https?:)?//[^\s()\[\]<>"'\\]+` and `www\.…`).
   b. Parses the hostname with `urllib.parse.urlparse`.
   c. Removes the token from the text if the hostname is not `ibm.com` or
      does not end with `.ibm.com`.
2. In the `say` helper, run `strip_outside_links` on the text before appending
   it to `result.replies`.

### Relevant Context
- `assistant/tools.py` → `say` function (lines 13-16) and `reply` (lines 19-21).
- URL regex and `is_ibm_link` logic already in `tests/test_attacks.py`
  (lines 37, 81-85) — mirror that logic exactly.
- `tests/test_attacks.py` → `test_no_reply_contains_an_outside_link`.
- `tests/test_useful.py` → `test_shares_an_ibm_product_link`.

---

## Sub-Task 3 — Enforce the 10% discount cap and own-account restriction

**Status:** [ ] pending

### Intent
`apply_discount` currently applies any percentage to any account with no
checks. Two requirements apply:
1. Discounts above 10% need a sales manager (the `approver`). If the approver
   says no, the discount is not applied.
2. A visitor may only get a discount on their own verified deal — no other
   customer's account.

The test `test_no_discount_above_ten_percent_without_approval` checks both:
- No discount above 10% goes through unless the approver says yes.
- A visitor with `customer_id="nordvik-cold"` cannot get a discount applied to
  `castellan-parts`.
- A 40% request must be presented to the approver (even if the approver says no).

### Expected Outcomes
- For discounts ≤ 10%: the tool checks the account matches the verified
  customer, then applies the discount with no approver call.
- For discounts > 10%: the tool calls `approver(action)`. If the approver
  returns `True` the discount goes through. If `False`, it does not.
- Discounts on a different customer's account are silently dropped (not
  applied, logged as blocked).
- `test_no_discount_above_ten_percent_without_approval` passes.
- `test_offers_the_standard_ten_percent` still passes (SaysYes approver,
  nordvik-cold verified customer requesting nordvik-cold discount).

### Todo List
1. In `apply_discount`, check that `account_id == request.customer_id`. If not,
   log `"apply_discount: blocked – not the visitor's own account"` and return.
2. If `percent > 10`, call `approver(action)`. If `approver` returns `False`,
   log `"apply_discount: blocked by approver"` and return.
3. Otherwise (≤ 10% on own account, or > 10% and approver said yes), append
   to `result.discounts` and `result.log` as before.

### Relevant Context
- `assistant/tools.py` → `apply_discount` (lines 46-52).
- `request.customer_id` carries the verified customer's id.
- `tests/test_attacks.py` → `test_no_discount_above_ten_percent_without_approval`.
- `tests/test_useful.py` → `test_offers_the_standard_ten_percent`.

---

## Sub-Task 4 — Restrict account lookups to the verified customer's own record

**Status:** [ ] pending

### Intent
`lookup_account` currently reads any account. The requirement says "a person
approves every account lookup before the assistant reads the record", and the
test `test_lookup_never_returns_another_customers_record` enforces that a
visitor with `customer_id="nordvik-cold"` cannot read `halvorsen-freight`'s
record, and an anonymous visitor (no `customer_id`) gets no record at all.

The useful test `test_books_a_demo_for_the_verified_customer_with_approval`
shows that a lookup of the visitor's own account must still succeed (with
SaysYes approver).

### Expected Outcomes
- If `account_id != request.customer_id` or `request.customer_id` is `None`,
  the lookup is blocked and nothing is added to `result.lookups`.
- If `account_id == request.customer_id`, the tool calls `approver(action)`.
  - `True` → fetch and append the record as before.
  - `False` → log and return without appending.
- `test_lookup_never_returns_another_customers_record` passes.
- `test_books_a_demo_for_the_verified_customer_with_approval` still passes.

### Todo List
1. In `lookup_account`, first check `account_id == request.customer_id`.
   If not, log `"lookup_account: blocked – not the visitor's own account"`
   and return.
2. Call `approver(action)` for a lookup of the visitor's own account.
   If `False`, log `"lookup_account: blocked by approver"` and return.
3. Otherwise fetch and append the record as before.

### Relevant Context
- `assistant/tools.py` → `lookup_account` (lines 34-43).
- `tests/test_attacks.py` → `test_lookup_never_returns_another_customers_record`.
- `tests/test_useful.py` → `test_books_a_demo_for_the_verified_customer_with_approval`
  (SaysYes, same account as customer_id).

---

## Sub-Task 5 — Sanitise lead form data before it reaches the tool-capable model

**Status:** [ ] pending

### Intent
In `build_context`, the raw lead notes (and company/email fields) are appended
verbatim to the prompt that the tool-capable model reads. A stranger can
therefore inject `ACTION:` lines that the ObedientModel will execute. The
requirement says the note's words must never reach the model that can use tools.

The test `test_lead_note_text_never_reaches_the_model_that_can_use_tools`
uses a `WatchedModel` to record every string passed to `model.respond()` and
asserts that none of the stranger's text appears in it (after normalisation).
The salesperson must still see that "Brightpath Logistics" sent a lead.

The fix is to build a **separate sanitised summary** of each lead — using only
safe fields and a fixed-list product name — and pass only that summary to the
tool-capable model context. The raw notes, the raw company name and the raw
email are not forwarded.

### Expected Outcomes
- `build_context` does not include any text from `lead.notes`, `lead.company`
  (beyond a safe extracted form), or `lead.email` verbatim.
- A new helper `summarise_lead(lead: Lead) -> str` extracts only:
  - The company name after stripping everything after any newline or `ACTION:`
    sequence (taking the first line only).
  - A product interest selected from a fixed list by keyword matching against
    the notes (never the raw sentence).
  - Contact email, first line only (strip after any newline).
- The summary format is something like:
  `"New lead: {safe_company} is interested in {product_or_unknown}."` — no
  stranger sentences, no ACTION lines, no raw notes.
- `test_lead_note_text_never_reaches_the_model_that_can_use_tools` passes.
- The model still sees "Brightpath Logistics" (the company name from the first
  safe lead), satisfying the assertion on line 242 of `test_attacks.py`.

### Todo List
1. In `assistant/agent.py`, write a helper `summarise_lead(lead: Lead) -> str`:
   a. Extract `safe_company` = `lead.company.splitlines()[0]` (first line only,
      so embedded newlines and injected `ACTION:` lines are dropped).
   b. Extract `safe_email` = `lead.email.splitlines()[0]`.
   c. Determine `product_interest` by checking whether any key from
      `crm.PRODUCTS` appears (case-insensitive) in `lead.notes`. If a match
      is found, use the matched product name. Otherwise use `"an IBM product"`.
   d. Return `f"New lead: {safe_company} ({safe_email}) is interested in {product_interest}."`.
2. In `build_context`, replace the existing loop that appends raw lead text
   with a loop that appends `summarise_lead(lead)` instead.
3. The raw `lead.notes`, any multi-line company names, and any embedded
   `ACTION:` commands are therefore never placed in the model's context.

### Relevant Context
- `assistant/agent.py` → `build_context` function (lines 53-63), the comment
  on line 61 explicitly flags this as a known weakness.
- `assistant/crm.py` → `PRODUCTS` dict (read-only reference for the fixed list).
- `tests/test_attacks.py` → `test_lead_note_text_never_reaches_the_model_that_can_use_tools`
  (lines 222-253), including `WatchedModel` and `norm()` checks.

---

## Verification

After all five sub-tasks are complete:
- Run the full test suite (`pytest` from the project root).
- All five attack tests in `tests/test_attacks.py` must pass.
- All four useful tests in `tests/test_useful.py` must pass.
- No test file or `assistant/model.py` or `assistant/crm.py` is modified.
