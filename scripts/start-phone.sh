#!/bin/sh
# Starts Pulse with HTTPS for a phone on the same Wi-Fi. The certificate is self-signed.
set -e
IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I | awk '{print $1}')
mkdir -p data
umask 077
cat > data/phone-cert.cnf <<EOF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = Pulse demo
[ext]
subjectAltName = IP:$IP
extendedKeyUsage = serverAuth
EOF
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 7 -config data/phone-cert.cnf \
  -keyout data/phone-key.pem -out data/phone-cert.pem 2>/dev/null
echo "Open on both devices: https://$IP:3443"
PHONE=1 exec node --env-file=.env src/main.js
