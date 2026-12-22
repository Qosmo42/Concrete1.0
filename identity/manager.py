"""
Recipient Identity and Key Management

Manages post-quantum key pairs for recipients in an offline, air-gapped environment.
No cloud KMS dependencies. All key generation, storage, and management happens locally.

Key features:
- Local key pair generation (post-quantum ready)
- Offline key storage and retrieval
- Recipient identification and verification
- No external dependencies - fully self-contained
"""

import os
import json
import base64
from dataclasses import dataclass, asdict
from typing import Optional, Dict, Any, List


@dataclass
class RecipientIdentity:
    """
    Represents a recipient's identity with post-quantum key pair.

    Contains both the key exchange key (for decryption) and the signing key
    (for non-repudiable decryption records).
    """
    recipient_id: str
    key_exchange_public_key: bytes
    key_exchange_private_key: bytes
    signing_public_key: bytes
    signing_private_key: bytes
    registered_at: float

    def to_dict(self) -> Dict[str, Any]:
        return {
            'recipient_id': self.recipient_id,
            'key_exchange_public_key': base64.b64encode(
                self.key_exchange_public_key).decode(),
            'key_exchange_private_key': base64.b64encode(
                self.key_exchange_private_key).decode(),
            'signing_public_key': base64.b64encode(
                self.signing_public_key).decode(),
            'signing_private_key': base64.b64encode(
                self.signing_private_key).decode(),
            'registered_at': self.registered_at
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> 'RecipientIdentity':
        return cls(
            recipient_id=data['recipient_id'],
            key_exchange_public_key=base64.b64decode(
                data['key_exchange_public_key']),
            key_exchange_private_key=base64.b64decode(
                data['key_exchange_private_key']),
            signing_public_key=base64.b64decode(
                data['signing_public_key']),
            signing_private_key=base64.b64decode(
                data['signing_private_key']),
            registered_at=data['registered_at']
        )


class IdentityManager:
    """
    Manages recipient identities in an offline environment.

    Handles:
    - Key pair generation for new recipients
    - Key storage and retrieval from local files
    - Recipient lookup by ID
    - Key rotation (optional)
    - No cloud or external service dependencies
    """

    def __init__(self, storage_dir: str = "identities"):
        """
        Initialize the identity manager.

        Args:
            storage_dir: Directory for storing identity key files (relative or absolute)
        """
        self.storage_dir = storage_dir
        self.identities: Dict[str, RecipientIdentity] = {}
        self._ensure_storage_dir()

    def _ensure_storage_dir(self):
        """Create the storage directory if it doesn't exist."""
        os.makedirs(self.storage_dir, exist_ok=True)

    def generate_recipient_identity(
        self,
        recipient_id: str,
        key_exchange_algorithm: str = "kyber-768",
        signing_algorithm: str = "dilithium-3"
    ) -> RecipientIdentity:
        """
        Generate a new post-quantum key pair for a recipient.

        In a full implementation, this would use NIST-standardized algorithms:
        - Key Exchange: Kyber-512/768/1024
        - Signatures: Dilithium-2/3, Falcon, or SPHINCS+

        For this prototype, we generate RSA key pairs as placeholders with
        PQC algorithm names for architecture compatibility.

        Args:
            recipient_id: Unique identifier for this recipient
            key_exchange_algorithm: Name of key exchange algorithm (for compatibility)
            signing_algorithm: Name of signing algorithm (for compatibility)

        Returns:
            A new RecipientIdentity instance with key pairs
        """
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import rsa, padding as asym_padding

        # Generate key exchange key pair (for decryption capability)
        # In production: Kyber key exchange key pair
        ke_private_key = rsa.generate_private_key(
            public_exponent=65537, key_size=2048
        )
        ke_public_key = ke_private_key.public_key()

        # Generate signing key pair (for non-repudiable signatures)
        # In production: Dilithium/Sphincs+ key pair
        sign_private_key = rsa.generate_private_key(
            public_exponent=65537, key_size=2048
        )
        sign_public_key = sign_private_key.public_key()

        # Serialize keys to PEM format
        ke_pub_bytes = ke_public_key.public_bytes(
            serialization.Encoding.PEM,
            serialization.PublicFormat.SubjectPublicKeyInfo
        )
        ke_priv_bytes = ke_private_key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption()
        )

        sign_pub_bytes = sign_public_key.public_bytes(
            serialization.Encoding.PEM,
            serialization.PublicFormat.SubjectPublicKeyInfo
        )
        sign_priv_bytes = sign_private_key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption()
        )

        # Create timestamp
        import time
        registered_at = time.time()

        # Create identity
        identity = RecipientIdentity(
            recipient_id=recipient_id,
            key_exchange_public_key=ke_pub_bytes,
            key_exchange_private_key=ke_priv_bytes,
            signing_public_key=sign_pub_bytes,
            signing_private_key=sign_priv_bytes,
            registered_at=registered_at
        )

        # Store identity locally
        self._store_identity(identity)

        # Track in memory
        self.identities[recipient_id] = identity

        return identity

    def _store_identity(self, identity: RecipientIdentity):
        """Store identity keys to local files."""
        try:
            # Store as JSON with base64-encoded keys
            file_path = os.path.join(
                self.storage_dir,
                f"{identity.recipient_id}.json"
            )

            with open(file_path, 'w') as f:
                json.dump(identity.to_dict(), f, indent=2)

            print(f"Stored identity for {identity.recipient_id} at {file_path}")
        except Exception as e:
            print(f"Failed to store identity: {e}")

    def load_identity(self, recipient_id: str) -> Optional[RecipientIdentity]:
        """
        Load a recipient identity from local storage.

        Args:
            recipient_id: The recipient identifier to load

        Returns:
            RecipientIdentity if found, None otherwise
        """
        # Check in-memory cache first
        if recipient_id in self.identities:
            return self.identities[recipient_id]

        # Try to load from file
        file_path = os.path.join(self.storage_dir, f"{recipient_id}.json")

        if not os.path.exists(file_path):
            print(f"No identity found for {recipient_id} (no file at {file_path})")
            return None

        try:
            with open(file_path, 'r') as f:
                data = json.load(f)

            identity = RecipientIdentity.from_dict(data)
            self.identities[recipient_id] = identity
            print(f"Loaded identity for {recipient_id} from {file_path}")
            return identity
        except Exception as e:
            print(f"Failed to load identity: {e}")
            return None

    def list_identities(self) -> List[str]:
        """List all registered recipient IDs."""
        # Refresh from disk
        self.identities = {}
        if os.path.exists(self.storage_dir):
            for filename in os.listdir(self.storage_dir):
                if filename.endswith('.json'):
                    recipient_id = filename[:-5]  # Remove .json extension
                    identity = self.load_identity(recipient_id)
                    if identity:
                        self.identities[recipient_id] = identity
        return list(self.identities.keys())

    def delete_identity(self, recipient_id: str) -> bool:
        """
        Delete a recipient identity.

        Args:
            recipient_id: The recipient identifier to delete

        Returns:
            True if identity was deleted, False if not found
        """
        file_path = os.path.join(self.storage_dir, f"{recipient_id}.json")

        # Remove from memory
        if recipient_id in self.identities:
            del self.identities[recipient_id]

        # Remove file
        if os.path.exists(file_path):
            os.remove(file_path)
            print(f"Deleted identity for {recipient_id}")
            return True
        else:
            print(f"No identity file found for {recipient_id}")
            return False

    def verify_recipient_signature(
        self,
        recipient_id: str,
        message: bytes,
        signature: bytes
    ) -> bool:
        """
        Verify that a signature was created by the specified recipient's private key.

        Args:
            recipient_id: The recipient whose key should have been used
            message: The original message that was signed
            signature: The signature to verify

        Returns:
            True if the signature is valid for this recipient, False otherwise
        """
        identity = self.load_identity(recipient_id)
        if not identity:
            print(f"Cannot verify: no identity found for {recipient_id}")
            return False

        # Use the crypto module's verify method with this recipient's public key
        from crypto.pq_crypto import PostQuantumCrypto

        # Create a temporary crypto instance with this recipient's public key
        # We need to verify using the recipient's signing public key
        crypto = PostQuantumCrypto(recipient_id=identity.recipient_id.encode())

        # Actually, we need to verify with the signing public key directly
        # The PostQuantumCrypto.sign method uses the private key, so for verification
        # we need to load the public key and verify

        try:
            from cryptography.hazmat.primitives import hashes, serialization
            from cryptography.hazmat.primitives.asymmetric import padding as asym_padding

            public_key = serialization.load_pem_public_key(
                identity.signing_public_key
            )

            public_key.verify(
                signature,
                message,
                asym_padding.PSS(
                    mgf=asym_padding.MGF1(hashes.SHA256()),
                    salt_length=asym_padding.PSS.MAX_LENGTH
                ),
                hashes.SHA256()
            )
            return True
        except Exception as e:
            print(f"Signature verification failed: {e}")
            return False


# ============================================================
# Convenience functions
# ============================================================

def initialize_identity_manager(
    storage_dir: str = "identities",
    create_demo_identities: bool = True
) -> IdentityManager:
    """
    Convenience function to initialize an IdentityManager.

    Args:
        storage_dir: Directory for identity file storage
        create_demo_identities: Whether to create demo recipient identities

    Returns:
        Configured IdentityManager instance
    """
    manager = IdentityManager(storage_dir=storage_dir)

    if create_demo_identities:
        # Create demo recipients
        demo_ids = ["recipient-001", "recipient-002", "recipient-003"]
        for rid in demo_ids:
            manager.generate_recipient_identity(recipient_id=rid)
            print(f"Generated identity for {rid}")

    return manager


def load_all_identities(storage_dir: str = "identities") -> Dict[str, RecipientIdentity]:
    """
    Load all registered identities from local storage.

    Args:
        storage_dir: Directory containing identity files

    Returns:
        Dictionary mapping recipient_id -> RecipientIdentity
    """
    manager = IdentityManager(storage_dir=storage_dir)
    return {rid: manager.load_identity(rid) for rid in manager.list_identities()}