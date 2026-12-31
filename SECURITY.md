# Security and recovery boundaries

## Report a problem privately

Use [GitHub private vulnerability reporting](https://github.com/nxtArnav-sharma/Snapthyr-/security/advisories/new) for sensitive findings. If unavailable, contact the [maintainer](https://github.com/nxtArnav-sharma) privately. Include the version, operating system, storage mode, expected behavior and a minimal reproduction using invented data. Never attach a real workspace, credentials, recovery keys, MFA screenshots or unredacted logs.

## Trust model

Snapthyr targets one trusted operator on a private computer. The console listens on loopback. Keep it off public networks and shared hosts. Complete administrator enrollment before leaving the app running. A local user with filesystem access can bypass browser controls. The local key service, storage policies and region boundaries run under the same account. Local retention controls cannot stop an attacker with access to that account.

Backup objects are encrypted. Metadata, paths, local keys, account information, restored files, uploads and downloaded copies may exist on disk outside encrypted backup objects. Use account isolation, full-disk encryption and an encrypted independent backup of the stopped workspace. Keep a protected copy of the original key material and authenticator enrollment outside the machine. Never publish the workspace.

Protect kit identities separately. Anyone with the matching key and kit can recover its contents. Losing the only key can make a kit irrecoverable. Check the recovered ZIP in an isolated location before opening files from a compromised machine.

## Limits of verification

A valid digest can confirm that saved bytes match. It cannot establish that the source was malware-free or transactionally consistent. Pause writers for multi-file workloads or take an application-consistent snapshot first. Use separate credentials, independent retention controls and a tested offline recovery path for valuable data. Test restores after upgrades and before relying on a new deployment.

The initial preview has no code-signing certificate, third-party penetration test or live AWS disaster-recovery certification. A release checksum can detect changes against a trusted digest. It does not authenticate the publisher.
