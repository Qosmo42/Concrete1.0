# gh-workspace

Minimal, zero-dependency terminal CLI for managing a folder of independent GitHub repositories.

## Features

- **`<cmd> gh:pull [all]`** — fetches remotes in parallel, lists repos behind remote in an interactive TUI (`↑`/`↓`, `Space`, `a`, `Enter`), and pulls the selected repos. Pass `all` to preselect every affected repo.
- **`<cmd> gh:clone [owner]`** — lists your GitHub repositories not yet in the workspace and lets you interactively select and clone them.
- **`<cmd> gh:push [all]`** — lists repos with unpushed commits in an interactive TUI and pushes the selected repos (including setting upstream for new local branches), while also reporting repos with uncommitted changes. Pass `all` to preselect every affected repo.
- **`<cmd> gh:status`** — fetches remotes in parallel and lists repositories that are ahead, behind, or diverged from their upstream or remote default branch.

## Requirements

- Python 3.9+ (standard library only)
- `git`
- [GitHub CLI (`gh`)](https://cli.github.com/) authenticated via `gh auth login` (for `gh:clone`)

## Install

Clone this repo (for example, inside your projects folder) and run `./install.sh`:

```bash
git clone <repo-url>
cd gh-workspace
./install.sh
```

The installer prompts for:
1. **Trigger command name** — pick any personal command name you like (e.g. `my`, `ws`, `dev`). Reserved shell keywords like `do` are automatically rejected.
2. **Projects directory** — defaults to the parent folder of this repo.

This creates a small launcher in `~/.local/bin/<cmd>` (override with `INSTALL_DIR=/path ./install.sh`). Pulling updates to this repo updates the CLI automatically.

## Usage

Assuming you chose `my` as your trigger command:

```bash
my gh:pull        # select repos behind remote to pull
my gh:pull all    # same, with all affected repos preselected
my gh:clone       # select missing GitHub repos to clone
my gh:clone org   # select missing repos from a specific org/user
my gh:push        # select repos with unpushed commits to push
my gh:push all    # same, with all affected repos preselected
my gh:status      # list repos ahead, behind, or diverged from remote
```

You can also run `gh_workspace.py` directly without installing (it operates on the current directory unless `GH_WORKSPACE_DIR` is set):

```bash
GH_WORKSPACE_DIR=/path/to/projects ./gh_workspace.py gh:status
```

## Uninstall

Remove the installed wrapper:

```bash
rm ~/.local/bin/<cmd>
```

## License

MIT
