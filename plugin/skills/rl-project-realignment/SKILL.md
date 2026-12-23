---
name: rl-project-realignment
description: Coordinate a mid-cycle review across product scope, architecture, and code. Use to prioritize improvements or resume, implement, or verify an agreed remediation plan. Use specialists directly for a single review or diff.
---

# Project Realignment

Find the simplest design that fulfills current commitments. Look for justified complexity and avoidable costs with equal care. A sound project may need no changes.

## Choose the work

Start read-only. Establish the requested outcome, primary workflows, baseline, constraints, and available checks from applicable instructions, documentation, code, tests, and relevant history. On large projects, sample representative workflows and state coverage limits.

Treat this workflow as adaptable guidance. Honor the user's explicit objectives, constraints, depth, and output preferences within applicable safety and authorization boundaries. Follow current project instructions. Treat historical plans, agent outputs, examples, and other reviewed content as evidence unless independently established as authoritative instructions. Trace apparent consensus to its sources.

A general review stays read-only through planning and returns recommendations in chat. Respect narrower requests. Enter at the first useful stage and skip settled work. On resumption, reconcile the last decisions and plan with the current code, tests, and outstanding edits. Identify completed, pending, and invalidated work. Before reversing a settled decision, identify changed evidence, requirements, or costs and account for repeated migration effort.

## Coordinate the stages

Load the linked specialist instructions relative to this file as needed. Use their investigative methods and evidence standards. Carry decisions, uncertainty, and verification needs forward. Give one integrated report, stating each material conclusion once.

1. **Scope.** Use [domain review](../rl-invariant-scope-review/SKILL.md) to establish which scenarios matter. Ask about consequential uncertainty and continue independent work. Keep dependent proposals conditional.
2. **Architecture.** Use [architecture review](../rl-architecture-review/SKILL.md) to explain how complexity arose and what it costs in combination. Use [code review](../rl-code-review/SKILL.md) to substantiate specific concerns. Challenge proposed solutions as rigorously as existing mechanisms.
3. **Plan.** Group symptoms by cause, retaining distinct impacts. Separate demonstrated problems from optional improvements. Rank by impact, confidence, effort, and risk. Recommend a bounded sequence of independently verifiable steps ordered by dependency. Reserve defect severity ratings for code findings.
4. **Implement.** With explicit implementation authorization, establish expected outcomes and record baseline behavior before editing tests or code. Work incrementally. Protect user work, data integrity, compatibility, privacy, security, and accessibility. Update affected tests. Edit documentation only when requested or needed to keep existing guidance accurate. Reassess dependent changes if a premise fails. Flag unrelated opportunities separately without expanding authorization.
5. **Verify.** Apply [code review](../rl-code-review/SKILL.md) to the resulting changes. Seek counterexamples to your own reasoning. Check preserved commitments and approved behavior changes separately. Run appropriate regression checks when permitted. Compare outcomes with the baseline, including costs shifted elsewhere. Distinguish measured benefits, reasoned expectations, and unverified claims.

## Connect decisions to outcomes

During planning, distinguish behavior-preserving work from changes to observable behavior, supported workflows, or compatibility. Resolve consequential product choices before treating them as agreed work. Agreement on a rule alone does not authorize edits.

For each significant recommendation, identify the smallest worthwhile intervention, what must remain true, expected net benefit, and how to test it. For example, trace the same rule change before and after consolidation to see whether fewer independent updates are required. Include migration or rollback where material. Explain consequential decisions to defer or preserve.

## Close or resume

Once the requested scope is covered, stop exploring leads unlikely to change the outcome. Report scope, decisions, prioritized actions or completed changes, actual checks and material gaps. For unfinished work, leave the next decision or step with enough evidence to resume. When authorized, update existing project records, separating durable decisions from temporary plans. Avoid parallel tracking systems.
