# Security

## Reporting a vulnerability

Please report security problems privately: use GitHub's private vulnerability reporting. On the repository's **Security** tab choose **Report a vulnerability**, or open https://github.com/Boussenme/deciplain/security/advisories/new.
Do not open a public issue for a vulnerability. We will acknowledge the report and agree a disclosure date with you.

Please include the version and your operating system, what an attacker needs (local access, a malicious project, a
malicious provider response...), and steps to reproduce. Never send real keys or tokens.

## Supported versions

| Version | Security fixes |
|---|---|
| 0.1.x (release candidates and releases), all platforms including experimental builds | Yes |
| Older development snapshots | No |

## Security model in brief

- **Local only.** The server listens on 127.0.0.1. The window pairs with it as a trusted device; requests carry a
  session and a CSRF token, and protected actions need a step-up confirmation signed by the device.
- **Sessions.** A session ends after one hour without interactive activity (background polling does not count) and
  after eight hours at most. Locking, revoking the device or its expiry (90 days) ends it at once. Launching from the
  menu signs in again through the trusted device.
- **Signed permissions.** Project execution, the actions allowed, the folders in scope and the approved model
  routes are signed with a key that never leaves the machine. A changed provider, model, endpoint or workspace
  invalidates the permission instead of widening it.
- **Sandbox.** On Linux, coding agents run inside bubblewrap with a private copy of the project as their only
  writable place and their own isolated sign-in profile, without access to the desktop keyring or the session bus.
  The project's tests run without network before any change is applied. On Windows and macOS, generated code
  runs in a native sandbox (AppContainer and Job Object, Seatbelt) that a probe checks first. Coding agents run on
  macOS as an experiment and are refused on Windows. These two sandboxes are experimental: checked on GitHub's hosted
  machines, not on real desktops. Nothing ever runs with weaker isolation instead.
- **Credentials.** Keys live in the system keyring (Secret Service, Windows Credential Manager or the macOS login
  Keychain) or in an environment variable you name. Each key is bound to the
  address it was saved for and is never sent to another address, followed through a redirect, logged, or included
  in exported settings. Signing in to a coding agent uses that agent's own official sign-in.
- **Configuration integrity.** The role configuration is signed; an edited or copied configuration is not trusted
  and the roles fall back to "not configured".
- **Honest reporting.** Deciplain records what a provider reports and labels what it cannot verify. It never
  reports a successful run, usage or cost that did not happen.

## Out of scope

- Someone who can already run programs as your user, or read your unlocked keyring, can act as you; Deciplain does
  not defend against that.
- What an AI provider or coding-agent service does with the content you send it is governed by its own terms.
- Multi-user or network-exposed deployments are not supported.
