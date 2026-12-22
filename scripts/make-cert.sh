#!/bin/bash
# Self-signed TLS cert for the LAN. Uses an openssl config file for the SAN because the
# mini's openssl is LibreSSL 3.3 (no -addext guarantee).
#   make-cert.sh [tls_dir]   env: PUBLIC_HOST (homeserver.local), LAN_IP or WIFI_IF (en0)
set -euo pipefail
TLS="${1:-$HOME/.config/insuranceAgent/tls}"
HOST="${PUBLIC_HOST:-homeserver.local}"
IP="${LAN_IP:-$(ipconfig getifaddr "${WIFI_IF:-en0}" 2>/dev/null || echo 127.0.0.1)}"
mkdir -p "$TLS"; chmod 700 "$TLS"
if [ -s "$TLS/cert.pem" ] && [ -s "$TLS/key.pem" ]; then
  echo "cert exists: $TLS/cert.pem (delete it to regenerate)"
  exit 0
fi
CONF="$(mktemp)"
trap 'rm -f "$CONF"' EXIT
cat >"$CONF" <<EOF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $HOST
O = insuranceAgent
[ext]
subjectAltName = DNS:$HOST, IP:$IP
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
EOF
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -config "$CONF" \
  -keyout "$TLS/key.pem" -out "$TLS/cert.pem"
chmod 600 "$TLS/key.pem"
echo "wrote $TLS/cert.pem (SAN DNS:$HOST, IP:$IP, 10 years)"
