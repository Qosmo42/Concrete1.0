# Portable USB license and application integrity

## Runtime modes

- `dev_local`: development and test only. Existing local data paths remain in use.
- `usb_license`: API and Worker independently validate the licensed USB. Production
  rejects any other mode during settings validation.

Staging and production both reject `dev_local`. There is no production bypass setting.
In USB mode, the process entry point must
physically reside below `KnowledgeVault/app/` on the licensed removable device.

## Fixed directory layout

All application paths are relative to the selected mount root; no drive letter is
stored in a license or manifest.

```text
KnowledgeVault/
  app/client/
  app/server/
  app/worker/
  app/scripts/
  license/device.json
  license/device.sig
  license/app-manifest.json
  license/app-manifest.sig
  vault/data/audio/
  vault/state/
  vault/backups/
  vault/temp/
  runtime/logs/
  runtime/pids/
  runtime/diagnostics/
```

Path resolution rejects absolute paths, drive-qualified paths, backslashes, `.` and
`..`. Mutable user data and runtime output never enter the signed application
manifest. Private keys, `.env`, databases, audio, logs and cloud credentials are
forbidden from the fixed manifest.

## Keys and signed files

`device.json` and `app-manifest.json` use UTF-8 JSON with sorted keys, no insignificant
whitespace, and no NaN values. Signatures are base64 Ed25519 signatures over the exact
canonical bytes.

Use two independent offline keys:

- device license key signs `device.json`;
- release key signs `app-manifest.json`.

Runtime configuration contains public keys only. The commands reject a private key
located on the target USB. Hardware serial, VID, PID and stable instance material are
normalized and SHA-256 hashed together with the random `device_id`; raw hardware
identifiers are not written to the license or diagnostic report.

## Provisioning

First enumerate removable devices. No device is selected automatically:

```powershell
provision-usb-license --list
```

Then provide the exact enumerated mount twice:

```powershell
provision-usb-license `
  --mount-root E:\ `
  --confirm-mount-root E:\ `
  --private-key C:\secure-offline\device-ed25519.pem `
  --vault-id 00000000-0000-0000-0000-000000000000 `
  --minimum-app-version 0.1.0 `
  --feature meeting=true
```

Existing licenses require the explicit `--replace-existing` flag. Both signed files
are staged, flushed, verified and atomically moved into place. On failure, staged
files are removed and prior files are restored.

After copying release files below `KnowledgeVault/app/`, generate the integrity
manifest with the separate release key. All application files are discovered; extra
critical files may be named with repeated `--file` arguments:

```powershell
generate-app-manifest `
  --mount-root E:\ `
  --release-private-key C:\secure-offline\release-ed25519.pem `
  --device-public-key C:\trusted\device-ed25519.pub `
  --app-version 0.1.0 `
  --build-number build-20260812
```

## Runtime behavior

API startup and Worker polling invoke the same verification service independently.
API liveness/version remain available for diagnosis, while readiness and business
routes fail with a documented USB or manifest code. Worker validates before each
claim and while a task is running. If the device disappears, the active coroutine is
cancelled and its database lease remains recoverable; no new task is claimed.

The guard pins the first successful `device_id`. Re-inserting that device requires a
complete fresh verification. A different USB cannot recover the process. Audio
storage switches to `vault/data/audio` only after validation and never falls back to
the system disk in USB mode.

## Boot sessions

The API keeps boot credentials and exchanged sessions in process memory as SHA-256
digests. `POST /api/v1/boot-sessions` issues separate Worker and client credentials
only after USB and integrity validation; `POST /api/v1/boot-sessions/exchange` is
loopback-only and consumes each credential once. Credentials expire within 60
seconds by default. An API restart drops every credential and session. Tokens are
never logged or written to the portable diagnostic report.

`/ready` requires an exchanged Worker session. Licensed business routes require an
exchanged session and derive their service identity from the signed license instead
of accepting the development identity headers.

## Portable storage and migration

The effective paths are published through `VAULT_STORAGE_MODE`,
`VAULT_STORAGE_ROOT`, and `VAULT_DEVICE_ID`. In licensed mode, the guard overwrites
the roots only with verified locations on the licensed USB. Audio staging uses
`vault/temp` on the same drive and the final database value remains a POSIX relative
path. Failed writes remove the temporary file.

The local migration command is limited to explicitly confirmed test data. It never
deletes the computer copy, refuses conflicting destination files, recalculates both
staged and installed SHA-256 hashes, writes a resumable state file, and is idempotent:

```powershell
migrate-local-data-to-usb `
  --source C:\temporary-test-data `
  --mount-root E:\ `
  --dry-run `
  --confirm-test-data-only
```

Remove `--dry-run` only after reviewing the source inventory. Do not use this
delivery to migrate production data.

## Portable scripts and diagnostics

Place `start-portable.ps1`, `ready-portable.ps1`, and `stop-portable.ps1` below
`KnowledgeVault/app/scripts/`. They derive the mount from their own location, reject
a non-removable drive, prevent duplicate product sessions, start hidden child
processes, and stop only PIDs whose executables still reside below the same product
root.

`portable-diagnostics` emits only check names, status, standard error codes, and a
timestamp. It never emits keys, signatures, raw hardware identifiers, absolute user
paths, transcript text, or audio content.

## Local development authentication and secrets

`create-dev-user` prompts for a password (or reads one line with
`--password-stdin`) and stores Argon2id only. The `/api/v1/dev-auth/*` routes are
registered solely in `dev_local` development/test processes and are loopback-only.
Use `DEV_AUTH_REQUIRE_SESSION=true` so application requests resolve a real user ID,
role, vault, project and classification context from a revocable database session.

Formal runtime requires `SECRET_PROVIDER=windows`. The Windows provider reads a
per-user DPAPI store on the host PC; the USB contains neither plaintext cloud keys
nor reusable ciphertext for another computer. Environment secrets are restricted
to development/test, and missing required secrets fail closed.

The Tauri Release build requires `KNOWLEDGE_USB_PUBLIC_KEY_B64` at compile time,
rejects the `dev-local` Cargo feature, compiles out the simulated probe and local
login commands, and independently validates the signed device license before the UI
starts.
