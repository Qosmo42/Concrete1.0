"""
Main entry point for the Cryptographic Attribution System.

This module orchestrates the complete end-to-end workflow:
1. Document encryption and distribution to recipients
2. Recipient decryption with forensic watermarking
3. Digital signature of decryption records
4. Immutable ledger commitment (offline DLT)
5. Forensic verification after document leaks

All operations run fully offline with no cloud or public blockchain dependencies.
"""

from crypto.pq_crypto import PostQuantumCrypto, WatermarkEngine, DecryptionAttributionSystem
from ledger.offline_dlt import OfflineDLTLedger, initialize_offline_ledger
from identity.manager import IdentityManager, initialize_identity_manager

__all__ = [
    'PostQuantumCrypto',
    'WatermarkEngine',
    'DecryptionAttributionSystem',
    'OfflineDLTLedger',
    'initialize_offline_ledger',
    'IdentityManager',
    'initialize_identity_manager'
]