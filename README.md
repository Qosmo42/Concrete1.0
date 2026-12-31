# Rattle Ledger

A client appends text to a numbered ledger through a single coordinator. Three separate storage processes, called bookies, hold the values. The coordinator keeps a list of confirmed entries on its own disk. All four servers listen on loopback.

This learning project explores the quorum and recovery ideas behind Apache BookKeeper. The build checks the append policy, and the integration tests exercise process failures and recovery on one Linux host.

## Try the release

The [v0.1.0 release](https://github.com/aahmed-se/rattle-ledger/releases/tag/v0.1.0) includes one executable for all three roles, the source, a Python test runner, [test results](RESULTS.md) and the build log. On Linux x86-64 with AVX2 and Python 3.7 or newer, run these commands in an empty directory.

```sh
set -e
base=https://github.com/aahmed-se/rattle-ledger/releases/download/v0.1.0
package=rattle-ledger-v0.1.0-linux-x86_64
for file in "$package.tar.gz" ledger-build-and-test.log SHA256SUMS; do
  curl -fLO "$base/$file"
done
sha256sum -c SHA256SUMS
tar -xzf "$package.tar.gz"
cd "$package"
python3 tests/cluster.py demo --binary ./ledger
```

Watch an append fail when two bookies go offline. After the coordinator restarts, the client retries the same index with a new value. A read repairs the missing copy. The demo stops all four processes and removes their temporary files when it finishes.

Use `./ledger` in place of `bazel-bin/ledger` in the examples below. The archive includes Rattle and third-party notices under `licenses/`.

## Follow one append

Send `CREATE 7 42` to create ledger 7 for writer 42. Then send `ADD 7 42 0 hello world`.

1. The coordinator checks that the ledger is open, the writer matches, and 0 is the next entry ID. The expected ID prevents a duplicate request from silently appending twice.
2. It reserves attempt number 1 on disk. Each bookie receives `PUT 7 0 1 hello world` and acknowledges after syncing its data file and directory. Repeating a PUT with a different value for the same key fails.
3. With at least two acknowledgments, the coordinator records attempt 1 at index 0 on disk and replies `OK 0`. A read of entry 0 now looks up the exact key `7-0-1`. One surviving copy suffices. A read attempts to repair any bookie that explicitly reported the key missing.

With just one acknowledgment, the coordinator returns `ERR NO_QUORUM` and leaves the entry list unchanged. The next attempt at index 0 uses number 2. Even if attempt 1 later turns up on three bookies, the reader only uses the committed number. If the client loses a reply, check `INFO` and `READ` before retrying. The commit may have reached disk.

## What to study

| Source | Question |
| --- | --- |
| [policy.rt](src/policy.rt) | What does a successful append promise? The `confirm` contract specifies both the return value and the new list, including the failed-quorum case. |
| [coordinator.rt](src/coordinator.rt) | Why reserve a ticket before sending a write? Which disk update makes it visible? |
| [bookie.rt](src/bookie.rt) and [disk.rt](src/disk.rt) | How does each replica handle duplicate writes and a crash during replacement? |
| [main.rt](src/main.rt) | How does the same executable act as client, coordinator or bookie? |
| [cluster.py](tests/cluster.py) | What happens after a partial write, retry, replica repair and full restart? |

The IO modules use [Rattle’s Rust dialect](https://github.com/anthropics/rattle/blob/main/rattle/tests/dialect/README.md). The policy module uses plain Rattle with AnTT contracts. In `confirm`, `entries.old` is the incoming list and `entries.new` is the list after the mutable borrow ends. [The proof file](proofs/Lib.antt) selects the standard tactic. The policy proofs cover quorum, append eligibility, entry visibility, ticket allocation and the confirmed prefix. Network and disk behavior are outside those contracts.

## Build from source

Use x86-64 Linux with AVX2, the [bootstrapped Rattle toolchain](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md#building-from-source) at commit `3237c1496bb7566637d2bacf51c67d8c984d4e56`, Bazel 9.3.1 and Python 3.7 or newer. The Bazel module expects the compiler at `../rattle/rattle/build/rattle` relative to this directory.

```sh
bazel build --jobs=4 //:ledger
python3 tests/cluster.py demo
python3 tests/cluster.py test
python3 tests/cluster.py stress
```

For another checkout, pass `--override_module=rattle=/absolute/path/to/rattle/rattle` to `bazel build`. The path should contain the compiler's `MODULE.bazel` and `build/rattle`. To inspect proof obligations, run `bazel run //:ledger.dev`.

All modes start real processes with temporary data directories. Use `--binary /path/to/ledger` to test an existing executable.

- `demo` shows quorum loss, a retry, read repair and a full restart.
- `test` includes the demo and checks competing appends, malformed or truncated requests, UTF-8 limits, ticket exhaustion, corrupt metadata, client exit codes and recovery.
- `stress` checks directory locks and appends 100 entries through the CLI with one bookie offline at a time. After restarting and reading the ledger, it checks all 300 replica values directly.

To run your own commands, start `python3 tests/cluster.py serve`. It prints the coordinator port. Use that port in the following commands in another terminal. Ctrl-C stops the temporary cluster and removes its data.

```sh
# Example if the chosen coordinator port is 7100
bazel-bin/ledger call 7100 'CREATE 7 42'
bazel-bin/ledger call 7100 'ADD 7 42 0 hello world'
bazel-bin/ledger call 7100 'READ 7 0'
bazel-bin/ledger call 7100 'INFO 7'
bazel-bin/ledger call 7100 'CLOSE 7 42'
```

For persistent data, start each role in its own terminal with a separate private directory that already exists. Use the same directories on restart.

```sh
mkdir -p data/meta data/b1 data/b2 data/b3
bazel-bin/ledger bookie 7101 data/b1
bazel-bin/ledger bookie 7102 data/b2
bazel-bin/ledger bookie 7103 data/b3
bazel-bin/ledger serve 7100 data/meta 7101 7102 7103
```

## Wire protocol

Each TCP connection carries one LF-terminated UTF-8 request and one response. Fields use single spaces. IDs are unsigned decimal integers. Text is the rest of the line, with spaces preserved, from 1 to 4096 bytes and no CR or LF. The frame limit is 8192 bytes including LF.

| Request | Example reply | Meaning |
| --- | --- | --- |
| `CREATE 7 42` | `OK 7` | Create ledger 7, owned by writer 42. |
| `ADD 7 42 0 hello world` | `OK 0` | Append at the expected next index. |
| `INFO 7` | `OPEN 1` | State and confirmed count. For an open ledger the count is the next index. |
| `READ 7 0` | `VALUE hello world` | Read one confirmed entry, even after close. |
| `CLOSE 7 42` | `CLOSED 1` | The writer seals the ledger. |
| `RECOVER 7` | `CLOSED 1` | Seal the confirmed prefix after losing the writer. No new writes can commit. |
| `PING` | `PONG` | Check that the process responds. |

`ERR NO_ENTRY` means the entry was never confirmed. `ERR UNAVAILABLE` means it was confirmed but no copy could be read. `ERR BAD_INDEX` means the caller supplied a stale or skipped index. `ERR CONFLICT` indicates inconsistent data. The CLI exits nonzero for errors.

## Where the example stops

[Apache BookKeeper’s protocol](https://bookkeeper.apache.org/docs/development/protocol/) describes write sets, acknowledgment quorums and fencing. This example fixes the ensemble and write set at three and the acknowledgment threshold at two. One serialized coordinator and a directory lock replace distributed metadata coordination. Recovery seals its durable prefix, without scanning bookie tails or fencing each bookie independently. Losing the metadata directory loses the mapping to values.

The processes share one machine. There is no host redundancy, authentication, checksum, automatic ensemble change, or garbage collection for orphaned attempts. Requests run sequentially and each metadata update rewrites a snapshot. Use only with trusted local clients and private data on a filesystem supporting locking, atomic rename and directory fsync. Writer IDs identify clients and provide no authentication.
