#!/bin/bash
# Run ONCE on a fresh Oracle Cloud Ubuntu VM:  bash deploy/oracle-setup.sh
set -e
echo "==> Installing Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi
echo "==> Opening ports 80 and 443 in the VM firewall (Oracle images block them by default)"
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p udp --dport 443 -j ACCEPT
sudo apt-get install -y iptables-persistent >/dev/null 2>&1 || true
sudo netfilter-persistent save || true
echo "==> Daily database backup at 03:00 (keeps 14 days in ./data/database/backups)"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
( crontab -l 2>/dev/null | grep -v svt-ai-backup ; \
  echo "0 3 * * * cd $DIR && sudo docker compose exec -T app flask --app app backup-db && find $DIR/data/database/backups -name '*.db' -mtime +14 -delete # svt-ai-backup" ) | crontab -
IP=$(curl -s https://ifconfig.me || true)
echo
echo "Done. Next:"
echo "  1) cp .env.production.example .env   and fill it (DOMAIN=${IP//./-}.sslip.io)"
echo "  2) log out and back in (for docker permissions), then:  docker compose up -d --build"
