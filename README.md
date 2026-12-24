# BrainPack

Keep your instructions, preferences, project notes and skills in a folder you own. Start on one computer, pick up on another, and choose which assistants receive your work.

[![CI](https://github.com/aliabusaleh/BrainPack-portable-ai-memory/actions/workflows/ci.yml/badge.svg)](https://github.com/aliabusaleh/BrainPack-portable-ai-memory/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Python 3.11 or newer](https://img.shields.io/badge/Python-3.11%2B-blue)

**No fork required.** This public repository distributes the program. Keep your personal files in a separate local vault. If you have several computers, connect their vaults through a private folder or your own private GitHub repository.

| I want to… | Start here |
| --- | --- |
| Get my existing setup on a new computer | [Bring my vault to a new computer](#bring-my-vault-to-a-new-computer) |
| Use an assistant with no terminal | [Give an assistant one link](#give-an-assistant-one-link) |
| Move from Claude Code to Codex | [Import my current setup](#import-my-current-setup) |
| Set up my first computer | [Choose where my data lives](#choose-where-my-data-lives) |
| Move chat history, artifacts and documents | [Preserve a complete copy of my inputs](#preserve-a-complete-copy-of-my-inputs) |
| Find out why a file is missing | [Check what travels](#check-what-travels) |
| Fix a conflict or a failed transfer | [Troubleshooting](#troubleshooting) |

## Bring my vault to a new computer

Already set up BrainPack on another computer? Follow these steps. If you have never created a shared store, [start on the computer with your work](#import-my-current-setup).

1. **On the old computer**, save your work and run `brainpack exchange`. If you use a cloud folder, wait for the cloud client to finish uploading. If the computer is unavailable, you can still retrieve the last revisions that reached storage.
2. **On the new computer**, [install BrainPack](#install-brainpack). Sign in to the same storage account. For a cloud drive, make the shared folder available offline first.
3. **From a terminal, run the following commands.** Choose the existing folder or private repository when prompted. Pick a recognizable device name such as `OfficeLaptop`.

```bash
brainpack connect
brainpack devices
brainpack status
brainpack doctor
```

`connect` registers this computer and downloads shared Markdown in one operation. It creates missing files and parent folders. It refuses to create a new store, so a typo cannot quietly start a second vault. You can also use `brainpack setup` on every computer if you want automatic creation or joining.

4. **Review and apply the result.** For Codex, preview the files and context first.

```bash
brainpack show context -t codex
brainpack sync -t codex --dry-run
```

If the preview looks right, run the following command and reopen your assistant session.

```bash
brainpack sync -t codex
```

For Claude Code, replace `codex` with `claude`. See [all supported targets](#choose-an-assistant) for other tools.

> **How to check the transfer:** Look for a familiar entry in `memory/preferences.md` and a project note under `knowledge/`. Check the device names and skill list. A second exchange with no edits should report zero files sent, zero applied and zero conflicts. That confirms the shared revisions agree. Check [local files](#check-what-travels) separately.

**Already paired?** Use `brainpack exchange` to refresh. You do not need to register again. Exchange sends your local edits too. If you want to inspect a remote vault without mixing in existing work, start with an empty local directory.

```bash
brainpack --vault "./ReviewVault" connect
brainpack --vault "./ReviewVault" status
```

## Install BrainPack

You need Python 3.11 or newer and Git. Choose one installer, [uv](https://docs.astral.sh/uv/getting-started/installation/) or [pipx](https://pipx.pypa.io/stable/installation/). Run these commands in PowerShell, Terminal or a Linux shell. You can install directly from GitHub without cloning the project.

```bash
uv tool install git+https://github.com/aliabusaleh/BrainPack-portable-ai-memory
brainpack --version
```

Alternatively, use pipx.

```bash
pipx install git+https://github.com/aliabusaleh/BrainPack-portable-ai-memory
brainpack --version
```

Use version **0.2.0 or newer** for device exchange. If you installed an earlier revision with uv, run `uv tool upgrade brainpack`. With pipx, run `pipx upgrade brainpack`. If the shell cannot find BrainPack, run `uv tool update-shell` or `pipx ensurepath` for your installer and open a new terminal.

GitHub CLI is optional. Only the private GitHub storage route needs it. Local use and cloud folders work without a GitHub account.

## Give an assistant one link

Paste this request into the assistant you are leaving.

> Use https://raw.githubusercontent.com/aliabusaleh/BrainPack-portable-ai-memory/refs/heads/master/PACK.md to prepare my HANDOFF.md. Include my working preferences, active projects, decisions, open questions and next steps. If you are running locally with BrainPack installed, save and verify a private snapshot of your supported profile. Tell me exactly what you could not access.

If the assistant cannot open links, [open PACK.md](PACK.md) and paste its contents with your request. A chat assistant can summarize only the information it can access. It cannot retrieve a whole account through this URL. A local agent with file access can also run the snapshot commands.

**Resume in another chat.** Review the handoff, attach it to the new chat, then ask the assistant to summarize the current state and confirm the next step before continuing.

**Carry the handoff between computers.** Save the reviewed file as `knowledge/HANDOFF.md` inside your vault and run `brainpack exchange`. A standalone download or a file left in `handoffs/` stays on the original device.

<img src="docs/assets/hero.svg" alt="A BrainPack vault supplies context to coding assistants and MCP clients" width="900">

## Import my current setup

Start on the machine that already has your files. The vault is your working folder. Its default location is `~/.brainpack` on macOS and Linux, or `%USERPROFILE%\.brainpack` on Windows. In PowerShell, use `$HOME\.brainpack`.

### Example: Claude Code to Codex

```bash
brainpack init --from claude-code
brainpack status
brainpack doctor
brainpack show context -t codex
brainpack sync -t codex --dry-run
```

Review imported instructions, skill scripts and MCP settings. Edit `identity.md` and `instructions.md` to replace starter content. When ready, run `brainpack sync -t codex`. To carry the reviewed vault to another computer, continue to [storage setup](#choose-where-my-data-lives).

### Other starting points

Choose the command that matches your source. The import commands below assume a vault already exists. Run `brainpack init` once if you need an empty starting point with the bundled examples.

| Source | Command | What to expect |
| --- | --- | --- |
| Claude Code | `brainpack import claude-code` | Instructions, skills, agents, commands and supported MCP settings |
| Claude Code with local sessions | `brainpack import claude-code --history` | The same setup plus a searchable session archive |
| Codex CLI | `brainpack import codex` | Instructions, skills, prompts and supported MCP settings |
| Gemini CLI | `brainpack import gemini` | Instructions, commands and supported MCP settings |
| Claude web export | `brainpack import claude-ai "Claude export.zip"` | Conversation text from the export |
| ChatGPT export | `brainpack import chatgpt "ChatGPT export.zip"` | Visible conversation text from the selected branch |

You can combine sources when creating a vault with `brainpack init --from claude-code --from codex`. Check the import report for skipped items. Import reads existing files into the vault. Running exchange later does not rescan your assistant profiles.

The history importer writes Markdown and an index under `history/`. Redaction is best effort. Keep your originals. For multiple Claude export parts, use [pack](#preserve-a-complete-copy-of-my-inputs) to inspect them together.

To turn history into reusable notes, ask an assistant with access to the vault to use the bundled `brain-curator` skill. In clients that expose the starter commands, use `/distill`. Review the proposed memories before accepting them. Keep project details in `knowledge/` and durable preferences in `memory/`.

## Choose where my data lives

| Storage | Best fit | What you need |
| --- | --- | --- |
| Local vault only | One machine or sensitive work | `brainpack init` and a private backup |
| Existing cloud folder | Several computers using the same drive | A local folder synchronized by your cloud client |
| Personal private GitHub repository | Several computers with GitHub CLI | The same personal GitHub account on every machine |

> **Privacy:** Version 0.2 stores readable text, including earlier revisions. Anyone with access to the shared storage may read them. Use a dedicated private destination. Keep confidential projects in separate vaults. The credential scanner cannot guarantee removal of secrets. Never put a personal vault in this public project.

### Option A. Keep everything local

Run `brainpack init` if you have no vault yet. Edit your files and use `brainpack sync` with the targets you choose. Skip setup and connect. If Git is available, init creates a local Git repository without setting a remote or pushing your files.

### Option B. Use an existing cloud drive

Choose a **new subfolder** on the first computer inside a private location managed by OneDrive, Dropbox, Google Drive, Nextcloud or another file sync client. Keep the local vault outside that folder. Do not select the root of your drive or an existing folder full of documents.

**First computer, Windows example**

```powershell
brainpack setup --folder "$HOME\OneDrive\BrainPackStore" --device Desktop
```

**Next computer, macOS example**

```bash
brainpack connect --folder "$HOME/Library/CloudStorage/OneDrive-Personal/BrainPackStore" --device Laptop
```

Replace the example paths with the actual location on each machine. Both paths must point to the same synchronized folder. Wait for the marker and all revision files to arrive before connecting. The cloud client handles the network. BrainPack reads and writes local files.

### Option C. Use a private GitHub repository

Install [GitHub CLI](https://cli.github.com/) on each machine. Run `gh auth login` if needed and check `gh auth status` before proceeding. Use your own personal account.

**First computer**

```bash
brainpack setup --github my-private-brain --device Desktop
```

**Next computer**

```bash
brainpack connect --github my-private-brain --device Laptop
```

Replace `my-private-brain` with a repository name only. If it does not exist, setup requests a new private repository. Existing stores must be private, owned by your account, independent of any fork and marked as BrainPack storage. The repository holds revision records. Cloning it alone will not recreate your working vault.

Never change the repository to public. Deleting a note does not erase its earlier revisions. Device registration identifies writers. To revoke access, use your storage provider’s account controls. Previously downloaded files remain on those devices.

## Daily workflow

| Command | Direction | When to run it |
| --- | --- | --- |
| `brainpack import claude-code` | Assistant files → local vault | Bring existing settings into BrainPack |
| `brainpack exchange` | Local vault ↔ shared store | Send and receive changes once |
| `brainpack watch --interval 120` | Local vault ↔ shared store | Repeat every two minutes while the terminal stays open |
| `brainpack sync -t codex` | Local vault → assistant files | Apply reviewed changes to Codex |
| `brainpack pack INPUT OUTPUT` | Selected input → private snapshot | Preserve originals for later recovery |

For example, after changing a preference on your desktop, run `brainpack exchange` there and again on your laptop. Review it on the laptop, then run `brainpack sync -t codex` and restart the session. If watch is running on both devices you can skip the two manual exchanges.

Watch runs in the foreground. Stop it with Ctrl+C. It retries temporary storage failures and stops on a conflict. It does not install a startup service or rewrite assistant configuration. A connected MCP client may already see updated vault content.

## Check what travels

| File or directory | Device exchange | How to use it |
| --- | --- | --- |
| `identity.md`, `instructions.md` | Yes | Your role, communication preferences and general instructions |
| `memory/` | Visible Markdown | Preferences, decisions and facts. Keep memory notes at the top level for generated context. |
| `knowledge/` | Visible Markdown | Project notes, research summaries and reviewed handoffs |
| `skills/`, `agents/`, `commands/` | Visible Markdown | Skill instructions, agent definitions and commands |
| Skill scripts, images, datasets and other non Markdown files | No | Transfer trusted originals separately and verify dependencies |
| `history/`, `handoffs/`, raw exports and snapshots | No | Preserve privately. Move selected notes into knowledge if needed. |
| `brain.yaml`, `mcp.yaml`, tokens and local environment | No automatic settings transfer | Configure targets and credentials per machine. Secrets written into shared notes may travel. |
| Hidden files and local device state | No | Let each machine create its own registration |

**If you need everything**, keep a separate private backup of your source files and full skill packages. A skill can arrive as `SKILL.md` while a required Python script remains on the original computer. Check the dependencies before using it. Never copy another machine’s device registration into your active vault.

## Preserve a complete copy of my inputs

Use a dedicated private location outside the vault, Git repositories and synchronized folders. Snapshots are unencrypted. Run the following examples from a private working directory and replace paths with your own.

```bash
brainpack pack "Claude export.zip" "PrivateCopies"
brainpack self-pack claude-code "PrivateCopies"
```

The first command preserves the supplied export. You can also pass a curated folder containing export parts, downloaded artifacts, original documents, skill packages, `memory.md` and `HANDOFF.md`. Every file in that folder is copied, including hidden files. Avoid selecting your whole Downloads folder.

The second command captures selected files from a local assistant profile. Supported profiles are `claude-code`, `codex` and `gemini`. Account configuration and session stores are excluded. Review scripts and embedded credentials before reusing them.

Each command prints its own snapshot directory and a manifest digest. Save the digest separately. Replace `SNAPSHOT_ID` below with the directory name printed for the snapshot you want.

```bash
brainpack verify "PrivateCopies/SNAPSHOT_ID"
brainpack restore "PrivateCopies/SNAPSHOT_ID" "Recovered"
```

Restore requires a new destination with an existing parent directory. It recreates the supplied files and checks their bytes. An input ZIP comes back as a ZIP. Restore does not sign you in, populate a cloud account or activate an assistant profile.

Open `index.html` in the snapshot to inspect the counts. Compare source messages with text messages. Check `assets.json` for unresolved references and `sources.json` for original filenames. Review `review/projects/`, `review/history/` and any extracted memory before sharing them.

Verification covers the supplied bytes. A link to an artifact cannot replace its contents. Download important originals and saved data separately while you still have access. See [Anthropic’s export guide](https://support.claude.com/en/articles/9450526-export-your-claude-data) and [the recovery guide](docs/migration.md).

## Choose an assistant

Use `brainpack targets` for the installed list. The source name `claude-code` becomes the target name `claude`. The `codex` target writes Codex CLI files. It does not import chats into the ChatGPT website.

| Target | Main output | Scope |
| --- | --- | --- |
| `claude` | CLAUDE.md, skills, agents, commands and MCP | Global or project |
| `codex` | AGENTS.md, skills, prompts and MCP configuration | Global or project |
| `gemini` | GEMINI.md, TOML commands and MCP | Global or project |
| `cursor` | Rules and commands in a project, MCP settings globally | Global or project |
| `copilot` | Instructions, skills, agents, prompts and VS Code MCP | Project |
| `opencode` | AGENTS.md, agents, commands and MCP | Global or project |
| `windsurf` | Global rules and MCP, project rules and workflows | Global or project |
| `agents-md` | AGENTS.md context | Project |

Where a target lacks a native format, generated context can point to the original files. Review those paths on each machine. See [exact paths and formats](docs/targets.md).

To preview more than one tool, repeat the target flag. To scope changes to a project, use its directory.

```bash
brainpack sync -t claude -t codex --dry-run
brainpack sync -t cursor --project . --dry-run
brainpack show files -t codex
brainpack show mcp -t codex
```

Without a target, sync uses the targets in `brain.yaml`. Inspect the preview before removing `--dry-run`. Generated project files can contain personal details. Review your Git changes before committing to a shared repository.

### Access the vault through MCP

BrainPack includes a local Model Context Protocol server. An MCP client can request context, search notes, read files, list items, fetch skills and optionally save memories. For a client that accepts an `mcpServers` JSON object, start with read access.

```json
{
  "mcpServers": {
    "brainpack": {
      "command": "brainpack",
      "args": ["serve", "--read-only"]
    }
  }
}
```

The starter `mcp.yaml` already includes a server with write access through `remember`. Review its settings before sync. Read access may expose vault content, including imported history, to the connected client. Use a separate vault when the client should see only a subset. Keep credentials in environment variables.

## Troubleshooting

<details>
<summary><strong>My new device is empty or shows only examples</strong></summary>

Run `brainpack status` and check the vault path. Run `brainpack devices` and compare the names. On the original machine, run `brainpack exchange`. Wait for the cloud folder to finish downloading, then exchange on the new machine. Check that you selected the same store. If you accidentally created a second store, preserve any edits and connect the correct store to a fresh local vault using `--vault`.

</details>

<details>
<summary><strong>The files arrived but the assistant still has old instructions</strong></summary>

Check `brainpack show context -t codex`, then `brainpack sync -t codex --dry-run`. Apply the reviewed plan and reopen the assistant. For a project target, run the command in the correct project directory with `--project .`. Check for missing scripts and local settings in the transfer table above.

</details>

<details>
<summary><strong>Two devices changed the same file</strong></summary>

Stop watch before resolving. BrainPack keeps the competing versions and prints their revision prefixes. Inspect the copies under `.brainpack/devices/review/` inside the vault. A deleted version is labeled deleted. To combine both, edit the local working file and run the first command. To choose another revision instead, use the second command with the actual prefix.

```bash
brainpack resolve memory/preferences.md --use local
brainpack resolve memory/preferences.md --use 12345678abcd
```

Run only one resolution, then exchange on the other devices. A later offline edit may create another conflict. Deletions of tracked files propagate, so retain independent backups.

</details>

<details>
<summary><strong>Exchange reports missing revisions, a busy lock or a large batch</strong></summary>

Let the storage client finish before retrying. Do not edit the revision JSON files. If watch is running, stop it before a manual exchange. After a crash, confirm that no exchange is active before removing an empty `.brainpack/devices/busy` directory. A single batch is limited to 950,000 bytes including metadata. Stage smaller groups of new notes, keeping originals outside the vault. A single oversized note needs splitting.

</details>

<details>
<summary><strong>GitHub refuses the connection</strong></summary>

Check `gh auth status` on both devices. Use the same personal account and a repository name without a URL or owner prefix. Use a dedicated private repository created by BrainPack. Existing public repositories, forks and unrelated repositories are refused. Never make a repository public to work around an access issue.

</details>

<details>
<summary><strong>How do I undo generated assistant settings?</strong></summary>

Preview with `brainpack clean -t codex --dry-run`, then run `brainpack clean -t codex` if the plan is correct. Use the same project scope as the original sync. BrainPack tracks managed files and blocks. Review skipped files and backups in `.brainpack/backups/` inside the vault. Clean does not delete your private store or revoke a device.

</details>

## Further reading

[Device setup and recovery](docs/devices.md) · [Migration and snapshots](docs/migration.md) · [Vault format](docs/vault-format.md) · [Target paths](docs/targets.md) · [Assistant guide](PACK.md)

BrainPack is an independent project under the [MIT license](LICENSE). See [Contributing](CONTRIBUTING.md) to add a target, improve an importer or report a format change. Use synthetic examples in public issues and remove personal data from logs.
