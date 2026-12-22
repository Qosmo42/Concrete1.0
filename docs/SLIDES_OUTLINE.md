# Presentation outline (8 slides, about 7 minutes)
1. **Problem and stakeholders** - four groups, four different needs.
2. **Architecture** - 3 VMs (workstation, server, Kali attacker) + app layers.
3. **Authentication and crypto choices** - Argon2id / TOTP / AES-256-GCM / RSA-PSS / TLS, and why one algorithm is not enough.
4. **Access control and the auditability trade-off** - role table, masked view, logged reveal.
5. **Integrity** - signed loans, hash-chained audit log, signed cookies. Live: tamper -> detected.
6. **Network and human layer** - sniffing HTTP vs HTTPS, ARP spoof detected, firewall block, phishing results.
7. **Threat table + what we did not defend against.**
8. **Trade-offs accepted and next steps** (KMS/HSM, FIDO2, off-box audit anchor, CA certificate).
