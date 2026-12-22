# CVE-2026-155121 — MiCollab NuPoint DWR sleep PoC

Time-based check for a command substitution bug in Mitel MiCollab's NuPoint DWR endpoint.

- Advisory: MISA-2026-0015 (CVE-2026-155121); June 2026 advisory MISA-2026-0005 (MTLVULN-1631)
- Affected: MiCollab 10.3 (10.3.0.18) and earlier
- Fixed: 10.3 HF1 (10.3.0.105); 9.8 SP3 FP2 (9.8.3.203); 10.2 SP1 FP2 (10.2.1.205)
- Endpoint: `POST /npm-pwg/dwr/exec/RecordingUtils.installRecordingFile.dwr`

## Usage

    python3 poc.py https://<target-host>
    python3 poc.py https://<target-host> --sleep 5 --timeout 30

Flags: `--sleep` (default 2), `--timeout` (default sleep + 15), `--path`, `--dry-run`.

Result: 0 = delayed reply (vulnerable), 1 = no delay or HTTP refusal, 2 = inconclusive.

## Notes

- Certificate validation is off (appliances ship self-signed certs by default).
- The `$(sleep N)` substitution resolves to an empty path; nothing is written.
- Mitel's advisories do not publish a MTLVULN-to-CVE table; the CVE-2026-155121 link is inferred from the shared CVSS vector.

For authorised testing only.
