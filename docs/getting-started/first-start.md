# First start

## 1. The window opens and signs you in

When you open Deciplain, it does three things:

1. starts its local server, which listens on this computer only (`127.0.0.1`);
2. checks that the server is really its own;
3. opens the app window in your browser, signed in through this computer's *trusted device*.

You do not create an account: Deciplain has no account and no sign-up. The trusted device key lives in your system
keyring.

If the window ever asks for an unlock code, the session has ended: sessions end after one hour without activity, and
after eight hours at most. Open Deciplain again from the Start menu, Applications or the applications menu to sign in
again. Nothing is lost.

## 2. The first-run guide

The guide takes about two minutes. **Nothing is sent to any service until you choose one.** For the
[Guide and the Architect](../guide/roles.md) you choose one of these:

| Choice | For |
|---|---|
| **Popular online provider** | OpenRouter, OpenAI or Anthropic: paste an API key from your account. Free and paid models. |
| **Custom API provider** | Any other online service with an OpenAI- or Anthropic-compatible API, including third-party gateways and free providers. |
| **Local models** | Ollama, LM Studio, llama.cpp or vLLM running on this computer. Free, private, no key. |
| **Previously connected provider** | Reuse a provider you already set up. |

The Guide and the Architect can use different providers and models. Each role's model is chosen from the provider's
own list, or you can type its ID. Prices and "free" labels are shown only as the provider lists them, never invented.
Details: [AI providers and custom APIs](../guide/providers.md).

You don't have to connect anything yet. The welcome screen offers **See a demonstration**, and **Skip for now**
offers three choices:

- **See a demonstration** plays a recorded, simulated run of a small project in seven steps: your problem, the
  Guide, the Architect's plan, your approval, work within the permitted files, verification and the result, each with
  its recorded evidence. It is clearly labelled, needs no key or account, and sends nothing.
- **Look around the app** closes the guide so you can open a folder or start a project.
- **Connect a model later** opens **Settings → AI providers**. You can also use **Set up models** in the chat at any
  time. The guide is also in **Help**.

## 3. Your first project

Choose **Open Folder** to work on an existing folder, or **New Project** to start an empty one. On Windows and macOS,
the system's own folder dialog opens. Deciplain never scans your disk by itself.

Every project starts **read-only**. The Guide and the Architect can read the project, talk with you about it and
plan. They change nothing until you grant more in **Project Controls → Permissions & Approvals**. A walk-through:
[Your first project](../tutorials/first-project.md).

## 4. If something is missing

Run the diagnostics: **Deciplain diagnostics** in the Windows Start menu, `Deciplain doctor` on macOS (see
[Install on macOS](../install/macos.md#diagnostics)), or `deciplain doctor` on Linux. They explain what is missing
and how to fix it. Also see [Troubleshooting](../troubleshooting.md).
