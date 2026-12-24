# One vault on several computers

Each computer has its own local BrainPack vault. A separate private folder or personal GitHub repository carries revisions between them. The public BrainPack project only distributes software. No fork is needed.

## Run setup on every computer

Choose the same storage and give each device a name. On the first device, setup creates the store. On later devices, setup recognizes its marker, registers a new device and creates the shared files and folders locally. Run setup again on a paired machine to refresh without registering a duplicate. Existing local changes participate in conflict detection.

For a new device, wait for the storage folder to arrive first. To prevent a typo creating a second store, use connect instead of setup. Connect can only join an existing store. An unrelated folder, a public repository or a repository without a valid marker cannot be joined.

Run watch on each device where you want continuous updates. It creates new Markdown files and their parent directories as revisions arrive. It does not install a background service or change local assistant settings.

## Decide what to share

Version 0.2 exchanges identity.md, instructions.md and visible Markdown files under memory, knowledge, skills, commands and agents. Every connected device can read all these files and earlier versions. A basic credential check catches some common patterns. Review your files first. The transport does not provide end to end encryption.

Keep confidential work in a separate vault. History, snapshots outside the vault, hidden files, skill scripts, binary assets, machine settings, credentials in account configuration and MCP settings are outside this selection. A Markdown file can still contain secrets or unsafe instructions. Use only a storage account and devices you trust. Do not copy your whole local vault into the shared folder.

## Option 1. A folder your cloud client already syncs

Mark the folder available offline on each computer. Use a new directory inside a private OneDrive, Dropbox, Google Drive, Nextcloud or other synchronized location. Each device can use a different local path to the same folder. BrainPack works on ordinary local files. Your existing cloud client handles the network.

Run on the first computer, substituting your actual path.

```text
brainpack setup --folder "C:\Users\Me\OneDrive\MyBrainStore" --device Desktop
```

Wait until the cloud client finishes syncing. On the second computer use the local path on that machine.

```text
brainpack setup --folder "/Users/me/Cloud/MyBrainStore" --device Laptop
brainpack devices
```

## Option 2. A new private GitHub repository

Sign in with GitHub CLI on each device using the same personal account. Check the active account with `gh auth status`. Use a new repository name, without an owner prefix. Setup creates a private repository via GitHub if it does not exist. Connect requires the BrainPack marker and refuses public repositories and forks. Keep the repository private. Changing visibility later can expose all past content.

```text
brainpack setup --github my-private-brain --device Desktop
brainpack setup --github my-private-brain --device Laptop
```

Run only the first line on the first device and only the second on the next. GitHub stores ordinary JSON records and their history. BrainPack uses the existing gh login and never needs a token pasted into chat. Allow for GitHub API limits when choosing a polling interval.

## Daily use

Run `brainpack setup` or `brainpack connect` without options for prompts. Both default to ~/.brainpack. For a separate local vault, use `brainpack --vault PATH setup` and supply the same global option on later commands, or set BRAINPACK_HOME. Use a fresh vault when joining unless you intend to exchange the contents of an existing vault. Setup and connect ask for confirmation before sharing. Only use --yes in trusted automation.

```text
brainpack exchange
brainpack devices
brainpack watch --interval 120
```

Watch runs in the foreground. Stop with Ctrl+C. It retries temporary storage failures and stops on a conflict. After an offline edit, run exchange when connected. Changes to different files travel independently. Every exchange checks the record listing and uses a local cache for known revisions. Each changed batch must fit in 950000 UTF8 bytes including metadata. Split large additions across runs. Keep copied profiles and raw exports outside the vault.

Review new Markdown before running `brainpack sync --dry-run` and then `brainpack sync` to update assistant configurations. Exchange itself does not run sync. A live MCP client reading your vault can already see updated files.

## When two devices edit one file

Both revisions are retained. The working file stays local until the conflict is resolved. Review copies are under .brainpack/devices/review inside the local vault. The printed revision prefixes identify alternatives. A deleted version is labeled deleted. To combine both, edit the local Markdown and run the first command. To select a particular version instead, use the second with the actual prefix.

```text
brainpack resolve memory/preferences.md --use local
brainpack resolve memory/preferences.md --use 12345678abcd
```

Run exchange again on other devices. Resolution records all competing versions as parents. A previously unseen offline edit may cause another conflict. Deleting a tracked file propagates a deletion, so keep independent backups. Device names identify writers and do not enforce permissions. To stop sharing, stop watch and revoke storage access through the provider. Existing copies remain.

## Troubleshooting

If records are missing, wait for the cloud client to finish. Never edit the JSON store or copy .brainpack/devices between computers. After a crash, check that no exchange process is running before removing an empty .brainpack/devices/busy lock directory. A GitHub outage leaves local edits on disk for the next run. Changes to a file between polling cycles are represented by its most recent saved state.
