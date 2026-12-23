# Security Policy

## Supported use

MITMA LAB DZ is intended for defensive security research, education, and authorized network monitoring.

## Reporting a vulnerability

Do not publish secrets, personal data, captured credentials, session tokens, private keys, or sensitive network captures in issues. Share a minimal, sanitized reproduction and describe the affected version and impact.

## Data handling rules

- Never commit API keys, passwords, access tokens, private keys, or production connection strings.
- Do not store authentication secrets or session tokens in event records or logs.
- Minimize packet and payload collection; metadata should be preferred.
- Use synthetic fixtures in tests and demonstrations.
- Restrict access to evidence and apply tenant boundaries before deployment.

## Operational boundaries

The project must not be used to intercept third-party communications, collect credentials, bypass access controls, evade monitoring, or disrupt networks. Active response features must remain disabled until authorization, safety checks, auditability, and human approval are implemented and tested.

## Current maturity

This repository is an early development scaffold, not a production security product. Do not deploy it as a network defense control or rely on its demonstration detections for incident decisions.