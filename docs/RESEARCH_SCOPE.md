# Research Scope

This project studies defensive detection and risk reduction for MITM-related threats.

| ID | Threat family | Defensive focus |
|---|---|---|
| MITMA-RES-001 | ARP spoofing / cache poisoning | Trusted IP-MAC baselines, switch protections, corroboration |
| MITMA-RES-002 | Rogue DHCP | Authorized server inventory, lease and gateway consistency |
| MITMA-RES-003 | DNS spoofing / cache poisoning | Resolver integrity, DNSSEC validation, configuration monitoring |
| MITMA-RES-004 | LLMNR / NBT-NS / mDNS poisoning | Reduce unnecessary name-resolution exposure and monitor unexpected responders |
| MITMA-RES-005 | Evil twin / rogue Wi-Fi | Authorized AP inventory, authentication validation, wireless monitoring coverage |
| MITMA-RES-006 | TLS downgrade / validation failure | Modern TLS policy, certificate and hostname validation |
| MITMA-RES-007 | SMB relay | SMB signing, Kerberos preference, NTLM reduction, identity correlation |
| MITMA-RES-008 | BGP hijacking / route leaks | RPKI/ROA, route-origin validation, routing-policy monitoring |
| MITMA-RES-009 | Unauthorized traffic capture | Least privilege, capture-session auditing, encryption, segmentation |
| MITMA-RES-010 | Session hijacking | Secure cookie policy, session rotation, revocation, reauthentication |

## Classification note

The ten families are a project research scope. They are not all direct sub-techniques of MITRE ATT&CK T1557. Some are adjacent network and application-layer threats that can contribute to interception or impersonation risk.

## Safe validation approach

- Prefer synthetic events and prebuilt fixtures.
- Use isolated, explicitly authorized lab environments for any future integration testing.
- Do not capture third-party traffic or collect real credentials, cookies, or private payloads.
- Validate false positives, missing-data behavior, provenance, and analyst explainability.
- Do not interpret a single indicator as proof of compromise.
