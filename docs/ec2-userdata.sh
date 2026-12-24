#!/bin/bash
# CampusMart EC2 user data — FREE TIER (t3.micro / t2.micro, 1 GB RAM)
# Paste at instance launch (Amazon Linux 2023). Runs once at first boot as root.
# Logs: /var/log/cloud-init-output.log
set -eux

# 2 GB swap so all containers fit in 1 GB RAM
dd if=/dev/zero of=/swapfile bs=1M count=2048
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

dnf update -y
dnf install -y docker git
systemctl enable --now docker
mkdir -p /usr/local/lib/docker/cli-plugins
curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
# Compose builds need buildx 0.17+
curl -SL https://github.com/docker/buildx/releases/latest/download/buildx-v0.19.3.linux-amd64 -o /usr/local/lib/docker/cli-plugins/docker-buildx
chmod +x /usr/local/lib/docker/cli-plugins/docker-buildx
docker buildx version

git clone https://github.com/kamalshah-hck/campusmart-devops-final-project.git /opt/campusmart
cd /opt/campusmart
docker compose up -d --build
docker compose ps
