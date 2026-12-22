#!/bin/bash
# firewall.sh - host firewall for the SERVER VM (Ubuntu/Kali).  Usage: sudo bash tools/firewall.sh <workstation-ip> [admin-ip]
# Policy: DENY everything inbound, then open ONLY what the business needs (default-deny = least privilege).
set -e
WS="${1:?usage: firewall.sh <workstation-ip> [admin-ip]}"
ADMIN="${2:-$WS}"
apt-get install -y ufw >/dev/null
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow from "$WS" to any port 8443 proto tcp comment 'SecureVault HTTPS from office LAN'
ufw allow from "$ADMIN" to any port 22 proto tcp comment 'SSH from admin machine only'
ufw limit 22/tcp comment 'rate-limit SSH brute force'
ufw logging medium          # blocked packets are logged -> /var/log/ufw.log (evidence for the demo)
ufw --force enable
ufw status verbose
echo
echo "DEMO: from the attacker VM run  nmap -Pn -p 22,80,8080,8443 <server-ip>  -> everything except 8443 (and only from the workstation) is filtered."
echo "      sudo tail -f /var/log/ufw.log   shows the [UFW BLOCK] lines."
