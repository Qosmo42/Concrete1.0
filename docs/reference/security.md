# Privacy and security

Deciplain runs on your computer and works for you alone. This page summarises what it protects and how. The details
are in [Architecture](architecture.md). To report a vulnerability, see the [Security policy](../project/security-policy.md).

## What leaves your computer

Only what you set up:

| Destination | When | What |
|---|---|---|
| The AI provider you chose for a role | When it lists its models, and when you send a message or authorized work runs | The message, and the project context needed to answer it |
| A coding agent's own service | When an authorized task runs (Linux) | What the agent sends from its private copy of the project, under your account |
| Notion | Only if you connect it | Reads from the pages you shared, and status written back to them |

Deciplain has no telemetry, no analytics, no update check, no account and no server of its own. This website is
static and serves no downloads: every file comes from GitHub Releases.

## Your data on disk

- One state folder per installation, readable only by you. See [Update and uninstall](../install/update-uninstall.md#removing-your-data-too)
  for where it is on each system.
- Keys and the device secret live in the system keyring, not in files.
- Deciplain writes to a project folder only through a verified, permitted change.

## Local access

- The server listens on loopback only (`127.0.0.1`) and refuses any other address.
- The window holds a session cookie and a CSRF token. Protected actions also need a step-up confirmation signed by
  the trusted device.
- The trusted device key lives in the keyring. The window's key is a non-extractable browser key, and only public keys
  are stored on disk.
- On Windows, Deciplain's own window loads only that loopback address. Links you click open in your usual browser;
  pages cannot open windows, use developer tools, send messages to the program around them, or get permissions such as
  camera or location. The window's process has no access to your keys.
- Sessions end after one hour without interactive use, and after eight hours at most. Locking the app or revoking the
  device ends them at once.
- The launcher pairs with the server over an owner-only local channel. It checks the peer, so another user on the same
  computer cannot take over a session.

## Permissions

- A project runs only under a permission you signed for its actions, folders, model routes and plan.
- Changing a role's provider or model never widens an existing permission.
- Models cannot approve their own work. Sensitive steps wait for your explicit approval, bound to that exact task.

## Keys

- Each key is bound to the address it was saved for. It is never sent elsewhere, and never followed through a
  redirect.
- Keys are never logged, never shown again, never exported and never given to a sandbox.

## Sandboxes

Coding agents and any code a model produces run only in a sandbox that Deciplain has just checked. On Linux this is
bubblewrap, where a sandboxed run:

- gets a private copy of the project;
- gets its own isolated sign-in profile;
- gets no access to your keyring, desktop session or other files;
- runs with capabilities dropped and resource limits.

The project's tests run in a second sandbox with no network. A change is applied only after those tests pass.

**Where no sandbox passes its check, these features do not run.** Deciplain refuses rather than running them with
weaker isolation.

On Windows and macOS, the sandboxes are experimental. Model-written code runs in a new AppContainer inside a Job Object
for every run on Windows, and under a deny-by-default Seatbelt profile on macOS. Each verification is preceded by a
probe in that exact sandbox; if the probe can reach anything, nothing runs. This has passed on GitHub's hosted machines
only, not on a real desktop.

On macOS, coding agents run as an experiment, in a Seatbelt profile with internet access only. Your computer's own
services, your files, your keychain and your environment stay out of reach; other devices on your local network do not.
A probe through the same launcher must pass before the first agent runs. Deciplain never runs an agent without a
sandbox. No signed-in agent run has been tested on a real Mac yet.

On Windows, coding agents are refused. Deciplain's AppContainer isolates them, but they cannot work inside one:
Windows does not let programs there open `NUL`, create the named pipes Node.js uses, or read the root of the system
drive, so Codex stops at start-up and Claude Code cannot run Git or Git Bash. Deciplain does not loosen those
system-wide protections to make room for them. See [Sandboxes](sandboxes.md#why-windows-refuses-coding-agents) and
[Platform support](platform-support.md).

On macOS, Claude Code's own sign-in runs inside the agent sandbox, so it is meant to be kept in the account's private
profile folder rather than your Keychain (not yet tested with a real account), and the sandbox still gets no access to the Keychain. See
[Sandboxes](sandboxes.md#signing-in-to-claude-code-on-macos).

## Unsigned installers

The Windows installer and the macOS app are not code-signed yet. No paid certificate or Apple Developer ID is used.
Download them only from the official GitHub Releases page, and compare their SHA-256 checksums with `SHA256SUMS.txt`,
as shown on [Download](../download.md#check-the-download).
