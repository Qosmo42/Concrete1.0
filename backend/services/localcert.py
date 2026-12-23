"""HTTPS for local use (python app.py --https).

Why: phones on the same Wi-Fi reach the PC by its LAN address (http://192.168.x.x:5000), and
browsers only give camera, microphone, screen sharing, service workers and push notifications to
secure pages (HTTPS, or http://localhost on the same machine).

Two ways, both free and offline:
  1. Recommended: mkcert (open source) creates a local certificate authority you install once on
     the PC and the phones; every browser then trusts the site, push notifications included.
     Set SSL_CERT_FILE and SSL_KEY_FILE to the files it produced.
  2. Automatic: without those variables a self-signed certificate is generated in database/certs/
     for localhost and this PC's LAN addresses. Browsers show a warning once ("Continue to site");
     after that camera, microphone and calls work. Service workers / push need option 1.
"""
from __future__ import annotations

import ipaddress
import os
import socket
from datetime import datetime, timedelta, timezone
from pathlib import Path


def lan_addresses() -> list[str]:
    found = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))            # no packet is sent: only picks the outgoing interface
        found.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.add(info[4][0])
    except OSError:
        pass
    return sorted(a for a in found if not a.startswith("127."))


def _generate(cert: Path, key: Path, ips: list[str]) -> None:
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import NameOID

    pk = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Ilmova (local)")])
    sans = [x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
    sans += [x509.IPAddress(ipaddress.ip_address(ip)) for ip in ips]
    now = datetime.now(timezone.utc)
    c = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(pk.public_key())
         .serial_number(x509.random_serial_number()).not_valid_before(now - timedelta(days=1))
         .not_valid_after(now + timedelta(days=397))
         .add_extension(x509.SubjectAlternativeName(sans), critical=False)
         .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
         .add_extension(x509.ExtendedKeyUsage([x509.oid.ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
         .sign(pk, hashes.SHA256()))
    cert.parent.mkdir(parents=True, exist_ok=True)
    key.write_bytes(pk.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                     serialization.NoEncryption()))
    try:
        os.chmod(key, 0o600)
    except OSError:
        pass
    cert.write_bytes(c.public_bytes(serialization.Encoding.PEM))


def _covers(cert: Path, ips: list[str]) -> bool:
    from cryptography import x509
    try:
        c = x509.load_pem_x509_certificate(cert.read_bytes())
        if c.not_valid_after_utc < datetime.now(timezone.utc) + timedelta(days=7):
            return False
        have = {str(i) for i in c.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
                .get_values_for_type(x509.IPAddress)}
        return set(ips) <= have
    except Exception:  # noqa: BLE001 - unreadable: make a new one
        return False


def ssl_context(base_dir: Path) -> tuple[tuple[str, str], str]:
    """Returns ((cert, key), description)."""
    cert_env, key_env = os.environ.get("SSL_CERT_FILE", ""), os.environ.get("SSL_KEY_FILE", "")
    if cert_env and key_env:
        return (cert_env, key_env), "certificat fourni (SSL_CERT_FILE / SSL_KEY_FILE)"
    ips = lan_addresses()
    cert, key = base_dir / "database" / "certs" / "local-cert.pem", base_dir / "database" / "certs" / "local-key.pem"
    if not (cert.exists() and key.exists() and _covers(cert, ips)):
        _generate(cert, key, ips)
    return (str(cert), str(key)), "certificat auto-signé (database/certs) : acceptez l'avertissement une fois"
