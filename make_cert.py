"""make_cert.py - self-signed TLS certificate (RSA-2048, SHA-256). Usage: python make_cert.py [server-ip]"""
import sys, datetime, ipaddress, os
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
import config

ip = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1"
key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "securevault.lab")])
san = [x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
       x509.IPAddress(ipaddress.ip_address(ip))]
now = datetime.datetime.now(datetime.timezone.utc)
cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
        .serial_number(x509.random_serial_number()).not_valid_before(now)
        .not_valid_after(now + datetime.timedelta(days=365))
        .add_extension(x509.SubjectAlternativeName(san), critical=False)
        .sign(key, hashes.SHA256()))
os.makedirs(os.path.dirname(config.CERT_PATH), exist_ok=True)
with open(config.KEY_PATH, "wb") as f:
    os.fchmod(f.fileno(), 0o600)
    f.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                              serialization.NoEncryption()))
with open(config.CERT_PATH, "wb") as f:
    f.write(cert.public_bytes(serialization.Encoding.PEM))
print(f"Certificate written to {config.CERT_PATH} (valid for localhost, 127.0.0.1, {ip})")
