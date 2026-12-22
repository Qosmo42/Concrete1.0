# cmd0: overview

[Summary](README.md) · **Overview** · [Features](features.md) · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

## What it does

An autonomous software-building platform. You give it a goal; it turns the goal into small missions, routes each mission to a worker by capability, runs every step through a policy gate, then checks, scores and accepts the result or retries it. It has a planner, an execution runtime, a self-healing repair loop, a delegation and roles system, and a policy and sandbox gateway for high-risk missions.

## The problem it solves

Coding agents tend to report success when the work is not really done, and they can take risky actions without anyone noticing. cmd0 is built around the opposite idea: every step is checked by policy before it runs and verified with independent evidence after it runs, so a mission only counts as done when the evidence says so.

## Intended users and use cases

- Engineers who want to hand a coding goal to agents and get verified results back
- Teams experimenting with multi-agent workflows that need human approval for risky steps

## My contributions

- Fixed planner and healer bugs that let test suites pass without a real implementation
- Hardened sandbox enforcement so high-risk missions cannot bypass human-in-the-loop review
- Drove circular-import and test-isolation cleanups across a 750+ test suite
- Worked on plan-gated delegation between agent roles

## Development status

Pre-release; in active development (last update October 2026).

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
