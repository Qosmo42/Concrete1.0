# Rattle Ledger v0.1.0 test results

The build and both test suites passed on one Linux x86-64 machine. The coordinator and three bookies ran as separate processes with their own data directories and loopback TCP ports.

| Check | Observed result |
| --- | --- |
| Rattle build | Bazel ran 59 actions in 310.205 seconds with proof checking enabled. |
| Quorum loss | Two bookies acknowledged a write. With only one online, the next write returned `ERR NO_QUORUM` and the confirmed count stayed at two. |
| Retry and repair | After a coordinator restart, a retry at the same index committed a new value. A read copied it to the returning bookie. The unconfirmed value stayed hidden. |
| Recovery | A sealed ledger retained all three confirmed entries across a full restart. Recovery was idempotent and the coordinator rejected later appends. |
| Contention | Exactly one of two concurrent appends at the same index succeeded. Each active data directory rejected a second server. |
| Input and storage limits | A truncated request left the ledger empty. A 4,096-byte UTF-8 value round-tripped. The server rejected an extra byte, an exhausted ticket counter and an out-of-order ticket list. |
| Rotating outages | Four batches of 25 CLI appends succeeded with one bookie offline per batch. After restart and read repair, all 100 reads and 300 direct replica checks matched. |

The [build and test log](https://github.com/aahmed-se/rattle-ledger/releases/download/v0.1.0/ledger-build-and-test.log) includes the expected connection error from the truncated request test. The policy contracts cover local decisions in [policy.rt](src/policy.rt). The tests exercise process failure on a single host. They do not cover host loss, power failure or network partitions between machines.

## Reproduce the checks

From the extracted [Linux archive](https://github.com/aahmed-se/rattle-ledger/releases/download/v0.1.0/rattle-ledger-v0.1.0-linux-x86_64.tar.gz), run the following commands.

```sh
sha256sum -c SHA256SUMS
python3 tests/cluster.py test --binary ./ledger
python3 tests/cluster.py stress --binary ./ledger
```

The build used [Rattle revision 3237c14](https://github.com/anthropics/rattle/commit/3237c1496bb7566637d2bacf51c67d8c984d4e56) and Bazel 9.3.1. See the [source build instructions](README.md#build-from-source) to repeat the proof checks.

The Linux executable has SHA-256 digest `1df4e89411ce9aeca076c1b9f55c2648b82491577f4b7aa9d18ec697522ac95b`.
