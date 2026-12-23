# Getting Started with Cinnabar Studio

Welcome! This guide gets you writing inside Cinnabar Studio in under 5 minutes.

## 1. First Launch
On first launch, the **Welcome Wizard** offers two paths:
- **I'm New — Show Me Around:** Choose one of 8 themes, select your genre (16 presets or custom **Other**), and explore the interconnected **Sunken Ink** sample vault with an 8-step interactive spotlight tour.
- **Veteran — Skip Tour:** Jump directly to the **Home Dashboard**.

On subsequent launches, Cinnabar Studio opens cleanly to the **Home Dashboard** by default (you can switch to auto-reopening your last project under **Themes & Settings → Startup & General**).

## 2. Create or Open a Vault
Every novel is simply a plain folder on your hard drive:
- Click **New Project** to create a vault with your title, author, genre, and format (`Chapter-Based Release`, `Manuscript`, or `Both`).
- Click **Open Folder** to open any existing Cinnabar vault folder (such as the bundled `sunken-ink-starter/` inside the portable download).

## 3. Core Writing Syntax
Inside the CodeMirror 6 editor:
- **`[[Character Name]]`** — WikiLink to any World Bible card (type `[[` for fuzzy autocomplete).
- **`[[Wei Lin|Junior Brother]]`** — WikiLink with custom display alias.
- **`{@bible/characters/wei-lin.md}`** — Explicit path-based mention (type `@` for autocomplete).
- **`:::secret ... :::`** — Author-only secret blocks (automatically stripped from Reader Mode and exports).
- **`%% note %%`** — Inline non-printing marginalia notes listed in the Right Drawer and stripped from all exports.

## 4. Essential Keyboard Shortcuts
| Shortcut | Action |
|---|---|
| `Ctrl+P` / `Ctrl+K` | Command Palette (jump anywhere, switch themes, run actions) |
| `Ctrl+O` | Quick File Switcher |
| `Ctrl+Shift+F` | Vault-Wide Find & Replace (with Regex) |
| `Ctrl+Shift+L` | Create Lore Card from selected text and link it |
| `Alt+N` | Toggle floating Scratchpad (`notes/scratchpad.md`) |
| `Ctrl+J` | Toggle Bottom Diagnostics & Outline Dock |
| `F11` | Toggle Focus Mode |
| `Ctrl+S` | Force immediate atomic save |

## 5. Snapshots, Undo & Safety
- Edits autosave atomically every **650ms** (`.tmp` write → flush → rename).
- Open the **History** tab in the Right Drawer to save named scene snapshots, preview them, and restore in one click.
- Press `?` in the sidebar footer anytime to replay the tour or open the shortcuts cheat sheet.
