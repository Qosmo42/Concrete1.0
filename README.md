# Blockchain Technologies 1, Assignment 1 (reference solution)

WARNING: learning project only. Simplified, not audited. Never use for real data or real money.

Files with machine-generated lines: some of them

Run: `python3 client.py Miner1 chain.json` (start again in another window with `Miner2 chain.json`).
Tests: `python3 -m unittest -v`

Hash algorithm: SHA-256, written by hand (no hashlib), only ints, lists, strings, bit operators.

Structure
- sha256.py: Task 1, hash + avalanche demo 
- merkle.py: Task 2, Merkle root and proof 
- chain.py: Task 3, blocks and shared JSON file 
- mining.py: Task 4, Proof of Work, prefix `00` 
- verify.py: Task 5, verification 
- client.py: Task 6, console menu 
- test.py: tests 

Block header = number|time|prev_hash|merkle_root|miner|nonce, block hash = SHA-256 of header text.
Merkle leaves = hashes of the records of the block; odd level repeats the last hash.
Known limits: no signatures, no balances, no network, two clients mining at the same moment is not handled.
Local variables inside functions have no `_artifact` suffix; function names and top-level names do.
