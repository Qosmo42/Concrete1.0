# How to decide whether you can recover

Start with one file that you can recognize. Back it up, edit it and back it up again. Compare the versions. Restore the older one using only the replica and compare it with your original. Then try the same recovery with the original computer unavailable using an exported kit.

## Design decisions

These comparisons describe the evidence each operation gives an operator. They are based on the linked product documentation. They are not performance tests or findings of security defects in those products.

| Reference | What can go wrong | Snapthyr’s response |
| --- | --- | --- |
| [restic repository checks](https://restic.readthedocs.io/en/stable/045_working_with_repos.html) distinguish structural checks from reading stored data. | A consistent index can coexist with damaged content. | A full check authenticates the selected manifest, compares it with the catalogue and decrypts and hashes the referenced chunks from one specified store. |
| [Kopia snapshot verification](https://kopia.io/docs/reference/command-line/common/snapshot-verify/) offers a configurable percentage of files to download. | A sampled check may miss a particular damaged file. | The weekly sample of up to 25 chunks never grants a full verification receipt. Skipped archived data leaves verification incomplete until retrieval and rechecking. |
| [AWS Backup restore testing](https://docs.aws.amazon.com/aws-backup/latest/devguide/restore-testing.html) supports scheduled restores and optional validation. | A job may finish without proving that the restored bytes are useful. | Opt-in drills restore from the replica into an isolated folder, check the recovered files and report elapsed time and data age against policy. |
| [Veeam manual recovery verification](https://helpcenter.veeam.com/docs/vbr/userguide/surebackup_manual.html) tests application recovery in isolation. | A readable file alone cannot prove the application starts. | Local drills cover data recovery. A real failover needs the separate [AWS lab](AWS.md) and workload-specific validation. |
| [CISA ransomware guidance](https://www.cisa.gov/sites/default/files/2025-03/StopRansomware-Guide%20508.pdf#page=5) recommends offline encrypted backups and recovery testing. | Malware with access to this account could remove both local stores. | Save an encrypted recovery kit offline and secure its identity separately. For larger datasets arrange an independent backup system. |

## Read the evidence

- A recovery point objective (RPO) is the maximum acceptable data loss measured in time. A recovery time objective (RTO) is the time budget to restore service. Local estimates include pending replication lag. The AWS mode needs independent provider monitoring to establish actual replication lag.
- A receipt belongs to one job and one store. The latest successful point needs both receipts to pass the CLI health check. A failed check replaces an earlier success. A receipt is stale after seven days. Unexpected clock changes can also invalidate evidence.
- Use the two full verification commands in the [quick start](../README.md) before checking health. A zero exit code is a point-in-time assessment. It cannot detect a new failure that occurred after the last check. Review the same-device indicator even when health passes.
- A failed primary check may trigger repair from independently verified replica bytes. Recheck after repair. Keep an external copy even when both checks pass.
- An empty source blocks a backup. If at least half the paths disappear from a point with ten or more files, automatic backups stop for that source. Investigate the mount, exclusions and source. A manual full backup confirms an intentional large deletion.
- Re-reading unchanged files to catch timestamp-preserving edits costs disk I/O. Scans can detect many changes during a run, but a filesystem walk cannot guarantee an atomic view. Quiesce writers when consistency across files matters.

## What was exercised for the Windows preview

[Local benchmark data](local-benchmark.json) comes from a disposable workload with 40 files totaling 40 MiB, mixing repetitive and pseudo-random bytes. The first run uploaded 20,974,793 bytes. Two files changed before the next run, which uploaded 2,099,309 bytes. With the primary offline, the replica restored **40 of 40** files with matching SHA-256 digests. Run `python tests/benchmark.py --mib 40` to repeat the exercise. These timings describe one local run and exclude network latency.

The extracted Windows executable was exercised in a fresh workspace. Checks covered empty first-run setup, administrator enrollment, authenticator login, replica recovery, kit export and both browser and offline kit recovery. The offline test used an empty profile and compared the recovered bytes.

The [test suite](../tests) covers key loss, corruption, interrupted replication, partial verification, restore safety and replica drills. The release process draws on the [NIST Secure Software Development Framework](https://csrc.nist.gov/pubs/sp/800/218/final) through dependency review, automated regression tests, private reporting and documented release checks. This is not a compliance assessment.

## Before a live deployment

Use an isolated account. Rehearse loss of the workstation, catalogue and primary region. Prove that the recovery operator can access the keys and restore a known point without access to the source. Test DNS, database integrity, application queries and failback. Record the data age, wall-clock recovery time and costs. The preview has no measured live AWS or MySQL recovery results.
