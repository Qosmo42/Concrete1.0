# Architecture

Deciplain is a single-user desktop application. Everything runs on your computer: a local server, an app window
that talks only to that server, optional background workers for projects you have authorized, and sandboxes for any
code that a model or a coding agent produces. The diagram shows Linux; the same parts run on Windows and macOS, with
the differences listed under [Platform layer](#platform-layer). The only outside connections are the ones you configure: your AI
provider, the coding-agent tools you sign in to, and, if you choose, Notion.

```
                        your computer                                           outside
 ┌──────────────────────────────────────────────────────────────────────┐
 │  menu / `deciplain` ─▶ Launcher ─ starts, verifies ─▶ Local server   │
 │                          │ device sign-in             127.0.0.1:8000 │
 │                          ▼                            API + interface│
 │  App window ◀─ session + CSRF, loopback HTTP ────────────┘    │      │
 │                                                               ▼      │
 │  System keyring ◀─ keys ─ Provider transport ◀─ Workflow engine ─────┼─▶ your AI provider
 │                          (key bound to its address)  Guide, Architect│
 │                                                          │ signed    │
 │                                                          ▼ permission│
 │  Background worker (one per running project, detached)               │
 │      ├─▶ coding agent in bubblewrap, private copy of the project ────┼─▶ the agent's own service
 │      └─▶ verifier: project tests in bubblewrap, no network ─▶ apply  │
 │                                                                      │
 │  State folder ~/.local/state/deciplain (0700)                        │
 └──────────────────────────────────────────────────────────────────────┘
```

## Components

| Part | Where | What it does |
|---|---|---|
| Launcher | `backend/orchestrator_launcher.py` | Starts the local server if it is not running, verifies its identity, hands the window a one-time sign-in through the trusted device, opens the app window: Deciplain's own window on Windows, else a Chromium-family app window, else Firefox with its own profile. Also installs the menu entry. |
| Own window (Windows) | `backend/desktop_window.py`, `backend/platform_support/window_windows.py` | Shows the interface in Microsoft Edge WebView2. A separate process with no access to keys and no bridge between the page and Python; it loads only the local server's address. |
| Local server | `backend/orchestrator_server.py`, `backend/product_app.py`, `backend/orchestrator_api.py` | FastAPI on 127.0.0.1 only. Serves the interface (`frontend/dist`) and the API, including server-sent events for live progress. |
| Security layer | `backend/orchestrator_security.py`, `backend/trusted_device_store.py`, `backend/kde_keyring.py` | Trusted devices, sessions, step-up confirmation for protected actions, project allowlist, redaction. |
| Interface | `frontend/` (React, TypeScript, Vite) | Conversation, projects, decisions, controls, AI providers, connected accounts, help and the first-run guide. |
| Role configuration | `integration/runtime_config.py` | Which provider and model fill each role. Signed with the installation's operator key; no secrets inside. |
| Provider engine | `integration/provider_adapters.py`, `integration/provider_transport.py` | OpenAI-compatible Chat Completions and Anthropic Messages: discovery, streaming, cancellation, usage as reported. A FloodGate-compatible client (`client/floodgate.py`) is kept for existing installations. |
| Workflow engine | `integration/workflow_engine.py`, `integration/conversation_context.py` | The Guide (internal id `luna`) talks with you and coordinates; the Architect (`sol`) plans, delegates, reviews and verifies. Plans are validated deterministically before anything runs. |
| Project state | `integration/project_store.py` | SQLite (WAL) per state folder: projects, tasks, checkpoints, events, decisions, conversations. |
| Authorization | `integration/live_project_auth.py`, `integration/project_approval.py` | Execution permissions bound to the project, its folder, the approved actions, the approved model routes and the plan. Signed with the host-local operator key. |
| Background workers | `backend/worker_supervisor.py`, `integration/local_execution_service.py` | One detached worker per running project. Single-instance lock, restart recovery, idle whenever no valid permission exists. |
| Coding agents | `integration/external_agent_controller.py` and the `*_adapter.py` files | Run Codex, Claude Code or Antigravity on a private staging copy of the project, inside bubblewrap, with your own signed-in accounts (`backend/account_service.py`, `integration/executor_accounts.py`). |
| Verification | `integration/project_verifier.py`, `integration/candidate_sandbox.py`, `integration/candidate_isolation.py`, `integration/sandbox_guard.py` | Runs the project's own tests on a temporary copy inside bubblewrap: no network, no credentials, no host files except read-only system folders, capabilities dropped, resource limits. Changes are applied only after they pass. |
| Notion (optional) | `integration/notion_integration.py`, `integration/notion_sources.py` | Reads approved work from pages you share with your own integration; writes progress back. |
| Platform layer | `backend/platform_support/` | Everything that differs between Linux, Windows and macOS: data folders, owner-only files, file locks, the keyring, background processes, the launcher's local pairing channel, the app window, folder dialogs, notifications and the sandbox. |
| Doctor | `backend/doctor.py` | Checks the computer and explains how to fix what is missing. Never reads a key, never calls a model. |
| Operator command line | `integration/operator_cli.py` | Terminal operations: register a project folder, issue a manual sign-in, manage Notion, inspect state. |

## Trust boundaries and guarantees

- **Loopback only.** The server refuses non-loopback bind addresses. The window holds a session cookie and a CSRF
  token; protected actions also need a step-up confirmation signed by the trusted device.
- **Trusted device.** The device key lives in the system keyring; the window's browser key is a non-extractable
  WebCrypto key. Only public keys are stored on disk. Launching from the menu signs the window in through the device
  ("handoff"); a terminal fallback (`deciplain cli session issue-unlock`) issues a single-use token.
- **Sessions.** One hour of inactivity ends a session; only interactive requests count as activity (background polling
  and live updates do not). A session never lasts longer than eight hours. Locking, revoking the device or device
  expiry (90 days) ends it at once.
- **Permissions are not budgets.** A project runs only under a permission you signed for its actions, folders and
  model routes. Changing a role's provider or model never widens an existing permission. Deciplain adds no usage
  limits, budgets or spending caps of its own; usage and billing stay with your provider account.
- **Keys.** Stored in the system keyring (Secret Service on Linux, Windows Credential Manager, the macOS login
  Keychain) or read from an environment variable you name. Each key is bound to the address it was saved for and is never sent elsewhere, never followed
  through a redirect, never logged and never exported.
- **Sandboxes.** On Linux, coding agents and generated code run in bubblewrap. On Windows and macOS, generated code runs in
  a native sandbox (experimental); coding agents run on macOS as an experiment and are refused on Windows. Where a
  sandbox does not pass its check, they do not run at all: see [Sandboxes](sandboxes.md). Agents see a private copy of the project and
  their own isolated sign-in profile; not your keyring or session bus. Verification runs without network.
- **Honest reporting.** Listing models is not reported as a working model; a check is not reported as proof of a run;
  costs are shown as reported, as estimated from listed prices, or as unknown.

## Platform layer

| Part | Linux | Windows | macOS |
|---|---|---|---|
| Owner-only data | POSIX permissions | Protected access lists | POSIX permissions |
| Keyring | Secret Service | Windows Credential Manager | login Keychain |
| Launcher pairing | Unix socket, peer credentials | Owner-only named pipe, peer SID check | Unix socket, peer credentials |
| Background workers | New session | Detached process, own process group | New session |
| Sandbox for agents and generated code | bubblewrap | Not yet: refused | Not yet: refused |

Packaged builds for Windows and macOS include a private Python runtime, so ordinary users install nothing else. See
[Platform support](platform-support.md) for what has been verified where.

## Data

| What | Where |
|---|---|
| Projects, history, decisions, signed configuration, trusted devices, browser profile, logs | Linux: `$XDG_STATE_HOME/deciplain` (normally `~/.local/state/deciplain`), mode 0700; installations made before the rename keep `~/.local/state/system_orchestrator`. Windows: `%LOCALAPPDATA%\Deciplain\state`, owner-only access list. macOS: `~/Library/Application Support/Deciplain/state`, mode 0700. |
| Provider keys, device secret, optional Notion token | System keyring. Entries are labelled with the project's original internal name (`Luna/Sol …`), which is kept so existing installations keep working. |
| The application | Linux: `~/.local/share/deciplain/versions/<version>` (installed with `install.sh`). Windows: `%LOCALAPPDATA%\Programs\Deciplain`. macOS: `/Applications/Deciplain.app`. Or your source checkout. |
| Your projects | Wherever they are. Deciplain writes to a project folder only through a verified, permitted change. |

## Origins

Deciplain grew out of a private model-evaluation harness. A few modules still carry that history in their names and
documentation (`config.py`, `models.py`, `registry.py`, `storage/db.py`, `runner/`, the R3 retry policy and the frozen
selection checks). They are used by the FloodGate-compatible client and the dispatch guard. The evaluation archive itself is not
part of this repository and is never needed: the application serves `backend/product_app.py` without it.
