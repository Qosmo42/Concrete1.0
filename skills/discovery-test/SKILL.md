---
name: discovery-test
description: Turn a speculative improvement into a falsifiable comparison against a baseline.
---
Before running anything lock the input, metric direction, success threshold, hard constraints and budget. Predict a case where the challenger loses. Use the same environment, input order and resource limits for both variants. Check correctness first. Repeat noisy measurements and retain negative outcomes.
Test a boundary case and remove one proposed cause to see whether the gain vanishes. Report raw results and uncertainty; on an idea board record FAIL or RESULT with what ran and what it printed. If a valid baseline or executable test is missing, provide a test plan and withhold the performance claim.
