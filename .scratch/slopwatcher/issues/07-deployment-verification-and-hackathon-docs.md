# 07: Live Deployment, Verification & Hackathon Setup Guide

**What to build:** Finalize container-ready deployment configuration (Docker Compose for LiteLLM Gateway + Forge Remote, `.env.example`, environment variable setup), deploy and install SlopWatcher onto the Atlassian Cloud development site (`shivamsworkspace-45851633.atlassian.net`), verify end-to-end flows across Jira and Confluence, confirm all Vitest suites pass cleanly, and write a comprehensive README with setup, security, architecture, and Codegeist 2026 demo instructions.

**Blocked by:** 02: Forge Remote Service, Auth & LiteLLM/Gemini Live Execution, 04: Global & Project Dashboards, Trends & Employee Rankings, 05: Roles, Pricing Snapshots & Audit Log Governance, 06: On-Demand Confluence Spend Reports

**Status:** resolved

- [x] Docker Compose and `.env.example` allow starting LiteLLM Gateway + Forge Remote with only `GEMINI_API_KEY` (or zero keys for **Simulated** mode) and optional `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`
- [x] SlopWatcher builds cleanly (`forge lint` passes with zero errors) and deploys/installs to `shivamsworkspace-45851633.atlassian.net` (App ID: `ari:cloud:ecosystem::app/488dcc5f-d54e-41fc-a19d-822895fd456d`, version `2.0.0`, installed in Jira `development`)
- [x] Full Vitest test suite passes across Forge backend (36/36), Forge Remote (7/7), and React Custom UI (14/14)
- [x] README documents architecture (referencing `GLOSSARY.md` and ADRs), security & credential handling, **Actual** vs **Estimated** vs **Simulated** cost semantics, local/remote deployment steps, and a step-by-step Codegeist 2026 demo script
