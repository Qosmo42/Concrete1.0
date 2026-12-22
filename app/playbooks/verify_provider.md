# Playbook: verify_provider

Goal: decide whether the named provider is in-network for our plan, with evidence Partner can read.

Steps:
1. `get_plan_facts` first. If `network_type` is missing or "unknown", you cannot give a yes/no — finish with `unclear` and say the plan facts need filling.
2. `npi_lookup` to resolve the provider (name, specialty, practice address, phone). If several match, prefer the one in the requested city; if still ambiguous, list the candidates in your summary and finish `unclear`.
3. `find_contact` — reuse anything we already know about this office.
4. Directory checks with `web_search` / `web_fetch`:
   - MultiPlan / PHCS provider search (multiplan.com → "Find a provider", network = PHCS or as `plan_facts.network_type` says).
   - The plan's own directory if `plan_facts` names one.
   Confirm the **practice address** matches the NPPES location — the same NPI can be in-network at one site and not another.
5. `record_evidence` once per source (`phcs_directory`, `plan_directory`, `npi_registry`, `web`). Quote what the page said and the date.
6. Decision rule:
   - Office or PHCS-line confirmation → `yes` / `no`.
   - Directory-only evidence → `unclear`, and say office confirmation is still needed.
7. When office confirmation is needed and you have no phone tool, call `request_human` with the exact script. The script **always leads with the network name and payer ID from `plan_facts`**, never with "Do you take the insurer?". Template:
   "Hi, I'm checking coverage for a patient. Are you a participating provider in the **{network_type}** network (MultiPlan)? Our card shows the {card_logos} logo; the payer ID is {payer_id}. If you need to verify, the provider line on our card is {phcs_provider_line}."
8. `upsert_contact` with whatever you learned (phone, fax, address, outcome).
9. `finish` with a two-sentence summary for Partner and the verdict.
