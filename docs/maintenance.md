# Maintainer notes

## Source and design

Use main for reviewed changes and short-lived branches for experiments. Tag previews with SemVer, for example v0.1.0-rc.1. The first package revision here is +transfergraph3 because revisions 1 and 2 were private prototypes. The base version follows Mint. Never pin APT to block security updates.

The original history lives in [linuxmint/nemo](https://github.com/linuxmint/nemo/commits/1f0689771f6836bd774f0120a602a06e52c718eb). The patch modifies 15 files including tests and packaging. The patched tree hash in scripts/source.sh covers unchanged files too. The separate complete source archive contains the patched tree, including upstream copyright files and Debian rules. The build uses the existing Debian package names and exact dependencies for the runtime library, data and optional debug symbols. No extra repository or daemon is installed.

The copy worker observes cumulative GIO bytes before text throttling. NemoProgressInfo publishes snapshots under its mutex. A monotonic active timer and up to 32 observations give an approximately four-second rate. GTK refreshes twice per second. Polling faster than callbacks used to cause zeros and spikes. Missing reports now leave a gap. An unchanged counter reported by the worker can still produce zero. These rates describe application progress, not physical disk flushes. Average includes preparation. Pausing resets the sampling baseline on resume.

Each widget retains at most 120 rates with timestamps. The two rate/history structures occupy 2,496 bytes per operation on the tested amd64 build, excluding GTK and labels. The progress handler manages the scroller and saves geometry after resizing. The native manager releases its reference on completion.

## Evidence

* The six telemetry cases cover counters, concurrency, sparse reports, history, an actual GIO copy and finished object lifetime. The private GTK test covers two widgets, rendering, controls and teardown.
* Two local 16 GiB copies in full development Nemo passed content checks in Mint-Y and Mint-Y-Dark. Native Ctrl+C/V and Replace were observed on an earlier iteration. The final ownership cleanup was tested separately. A fresh checkout rebuilt all six Debian packages and ran the telemetry suite.
* Whole-process sampled peak RSS was about 77 MiB. Dark used 10.73 CPU seconds over 38.45 seconds and light used 7.30 over 18.71 seconds. Cache state and overlapping work were uncontrolled. The stock run was paused. No isolated graph overhead or speed comparison can be inferred.
* The four published packages were installed on Mint 22.3. A disposable dpkg root exercised stock → enhanced → stock, including the GLib schema trigger. The APT simulation requested no removals. All restored /usr files and symlinks matched. The public wrapper is adapted from the local installer. Live rollback on a production machine was deliberately avoided.
* Before stable release, check normal post-login clipboard and drag/drop paths, many small files, actual parallel jobs, cancellation, pause/resume, conflicts, HiDPI, USB, network and GVfs. Compare matched stock and enhanced runs with identical cache conditions. Omit screenshots containing private paths.

## Validation and updates

Run the README source steps through the build and tests. Run scripts/bundle.sh to package a development artifact in dist/. The CI job uses an Ubuntu 24.04 runner with Mint Zena dependencies. CI artifacts are temporary and may differ from the preview. Only publish packages tested on Mint. To verify the exact original four packages place them in build/ and run scripts/bundle.sh build --tested. The test compares their SHA-256 values with packaging/tested.sha256. Source and dependency revisions can change build outputs. Bit-for-bit reproducibility is not claimed.

On a disposable Mint 22.3 amd64 machine with matching debug symbols, run python3 scripts/restore-nemo.py --prepare and python3 tests/rollback.py after placing the packages in build/. This uses user namespaces, a temporary copy of dpkg metadata, GLib and local backups. Other system triggers and the desktop session are outside the fixture. Never run the fixture as root.

For a new upstream release, review upstream progress APIs and object ownership, regenerate packaging/nemo.patch from the staged diff against the new commit, review the full tree and update both hashes. Update the stock version and archive identities in the helper scripts from signed Mint metadata. Repeat all tests, review installed files and check the downgrade plan. Submit focused C and test changes separately from downstream packaging.
