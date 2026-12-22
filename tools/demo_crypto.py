"""
demo_crypto.py - LIVE DEMO for requirement 2 (data protection) and the performance trade-off.
Shows: key generation -> encryption -> ciphertext in the DB -> decryption -> tamper detection.
Run:  python tools/demo_crypto.py
"""
import os, sys, time, hashlib, base64
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import crypto_utils as cu, auth
from db import get_db

print("=== 1. KEY GENERATION ===")
key = cu.generate_aes_key()
print(f"AES key: {len(key)*8} bits, from the OS CSPRNG  (production key lives in data/aes256.key, chmod 600)")

print("\n=== 2. ENCRYPT (AES-256-GCM) ===")
secret = "35202-1234567-1"
ct = cu.encrypt_field(secret, "customer:1:id", key)
print("plaintext :", secret)
print("ciphertext:", ct, "\n(random 96-bit nonce => encrypting the same text twice gives different output:)")
print("again     :", cu.encrypt_field(secret, "customer:1:id", key))

print("\n=== 3. WHAT THE DATABASE REALLY HOLDS ===")
row = get_db().execute("SELECT name, id_number_enc FROM customers WHERE id=1").fetchone()
print(f"{row['name']} -> {row['id_number_enc']}")

print("\n=== 4. DECRYPT ===")
print("decrypted :", cu.decrypt_field(ct, "customer:1:id", key))

print("\n=== 5. ATTACKS ON THE CIPHERTEXT ===")
raw = bytearray(base64.b64decode(ct)); raw[-1] ^= 1
try:
    cu.decrypt_field(base64.b64encode(bytes(raw)).decode(), "customer:1:id", key)
except cu.DecryptionError as e:
    print("flip one bit          ->", e)
try:
    cu.decrypt_field(ct, "customer:2:id", key)
except cu.DecryptionError as e:
    print("move to another row   ->", e)

print("\n=== 6. DIGITAL SIGNATURE (RSA-2048 PSS) ===")
msg = "7|2|40000|APPROVED|officer1|2026-12-01T09:00:00Z"
sig = cu.sign(msg)
print("valid decision        ->", cu.verify(msg, sig))
print("amount changed to 99k ->", cu.verify(msg.replace("40000", "99000"), sig))

print("\n=== 7. PERFORMANCE vs STRENGTH (why we do NOT use one algorithm everywhere) ===")
t = time.perf_counter(); n = 0
while time.perf_counter() - t < 0.5:
    hashlib.sha256(b"Password123").digest(); n += 1
sha_rate = n / 0.5
t = time.perf_counter(); h = auth.hash_password("Password123"); argon_ms = (time.perf_counter() - t) * 1000
print(f"SHA-256 : {sha_rate:,.0f} guesses/second per CPU core  -> far too fast for passwords")
print(f"Argon2id: {argon_ms:.0f} ms per guess (19 MiB RAM)        -> ~{1000/argon_ms:.0f} guesses/second")
print(f"Attacker slowdown: about {sha_rate/(1000/argon_ms):,.0f}x. Login cost to a user: imperceptible.")
t = time.perf_counter(); cu.encrypt_field(secret, "x", key); print(f"AES-GCM : {(time.perf_counter()-t)*1e6:.0f} microseconds per field -> cheap, used for bulk data")
t = time.perf_counter(); cu.sign(msg); print(f"RSA sign: {(time.perf_counter()-t)*1000:.1f} ms -> only used once per loan decision, not per record")
