#!/usr/bin/env bash
# Build, sign (Secure Boot V2 ECDSA-P256), flash via USB, or push authenticated Wi-Fi OTA.
# NEVER commit secure_boot_signing_key.pem or OTA_PSK to git!
#
# Usage:
#   ./scripts/sign_and_flash.sh keygen                       # Generate local ECDSA-P256 signing key
#   ./scripts/sign_and_flash.sh sign                         # Build Rust ELF -> image -> ECDSA-P256 sign
#   ./scripts/sign_and_flash.sh flash /dev/ttyACM0           # USB flash signed binary
#   OTA_PSK="secret" ./scripts/sign_and_flash.sh ota 192.168.1.50  # Authenticated Wi-Fi OTA push
#
# WARNING: Enabling Secure Boot V2 / Flash Encryption burns OTP eFuse bits on ESP32-C6
# and is IRREVERSIBLE. Test unsigned/signed boot first before burning eFuses.

set -euo pipefail
cd "$(dirname "$0")/.."

KEY_FILE="${SIGNING_KEY:-secure_boot_signing_key.pem}"
ELF="target/riscv32imac-unknown-none-elf/release/loxone-presence-sensor"
RAW_BIN="target/firmware-unsigned.bin"
SIGNED_BIN="target/firmware-signed.bin"

case "${1:-sign}" in
  keygen)
    if [[ -f "$KEY_FILE" ]]; then
      echo "Refusing to overwrite existing key: $KEY_FILE" >&2
      exit 1
    fi
    espsecure.py generate_signing_key --version 2 --scheme ecdsa256 "$KEY_FILE"
    chmod 600 "$KEY_FILE"
    echo "Generated ECDSA-P256 Secure Boot V2 key: $KEY_FILE (keep offline, never commit!)"
    ;;
  sign)
    [[ -f "$KEY_FILE" ]] || { echo "Missing $KEY_FILE — run '$0 keygen' first." >&2; exit 1; }
    cargo build --release
    espflash save-image --chip esp32c6 --partition-table partitions.csv "$ELF" "$RAW_BIN"
    espsecure.py sign_data --version 2 --keyfile "$KEY_FILE" --output "$SIGNED_BIN" "$RAW_BIN"
    espsecure.py verify_signature --version 2 --keyfile "$KEY_FILE" "$SIGNED_BIN"
    echo "Signed image ready: $SIGNED_BIN"
    ;;
  flash)
    PORT="${2:-/dev/ttyACM0}"
    [[ -f "$SIGNED_BIN" ]] || { echo "Missing $SIGNED_BIN — run '$0 sign' first." >&2; exit 1; }
    esptool.py --chip esp32c6 --port "$PORT" write_flash 0x20000 "$SIGNED_BIN"
    ;;
  ota)
    HOST="${2:?Usage: OTA_PSK=<secret> $0 ota <sensor_ip> [port]}"
    PORT="${3:-8080}"
    : "${OTA_PSK:?Set OTA_PSK env var matching the firmware build}"
    [[ -f "$SIGNED_BIN" ]] || { echo "Missing $SIGNED_BIN — run '$0 sign' first." >&2; exit 1; }
    python3 - "$HOST" "$PORT" "$SIGNED_BIN" <<'PY'
import hashlib, hmac, os, socket, struct, sys

host, port, bin_path = sys.argv[1], int(sys.argv[2]), sys.argv[3]
psk = os.environ["OTA_PSK"].encode()
data = open(bin_path, "rb").read()
img_sha = hashlib.sha256(data).digest()
size_le = struct.pack("<I", len(data))

with socket.create_connection((host, port), timeout=15) as s:
    nonce = b""
    while len(nonce) < 32:
        chunk = s.recv(32 - len(nonce))
        if not chunk:
            raise RuntimeError("Closed before nonce")
        nonce += chunk
    tag = hmac.new(psk, nonce + size_le + img_sha, hashlib.sha256).digest()
    s.sendall(b"OTA1" + size_le + img_sha + tag)
    resp = s.recv(64).decode(errors="replace").strip()
    if resp != "READY":
        raise RuntimeError(f"OTA rejected: {resp}")
    print(f"Authenticated! Streaming {len(data)} bytes to {host}:{port}...")
    s.sendall(data)
    final = s.recv(64).decode(errors="replace").strip()
    print(f"Sensor response: {final}")
    if final != "OK_REBOOT":
        sys.exit(1)
PY
    ;;
  *)
    echo "Usage: $0 {keygen|sign|flash [port]|ota <sensor_ip> [port]}" >&2
    exit 1
    ;;
esac
