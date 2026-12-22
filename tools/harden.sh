#!/bin/bash
# harden.sh - baseline hardening for the server and workstation VMs. Run with sudo.
set -e
apt-get update && apt-get -y upgrade                      # 1. patch known vulnerabilities
apt-get install -y unattended-upgrades clamav clamav-daemon fail2ban ufw >/dev/null
dpkg-reconfigure -f noninteractive unattended-upgrades    # 2. automatic security updates (low maintenance burden)

# 3. SSH: keys only, no root login
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config   # only after you installed your SSH key!
sed -i 's/^#\?MaxAuthTries.*/MaxAuthTries 3/' /etc/ssh/sshd_config
systemctl restart ssh || systemctl restart sshd

# 4. fail2ban: ban IPs with repeated failed SSH logins
systemctl enable --now fail2ban

# 5. disable services we do not use (adjust to what `ss -tulpn` shows on YOUR machine)
for s in cups avahi-daemon bluetooth; do systemctl disable --now "$s" 2>/dev/null || true; done

# 6. antimalware: update signatures, scan the app folder
systemctl stop clamav-freshclam 2>/dev/null || true; freshclam || true; systemctl start clamav-freshclam 2>/dev/null || true
clamscan -r --infected "$HOME" || true

# 7. protect secrets
chmod 600 data/*.key data/*.pem certs/key.pem 2>/dev/null || true
echo "Hardening done. Check open ports with: ss -tulpn"
