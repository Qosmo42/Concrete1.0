# Claude Chat Sync

[বাংলা](README.bn.md)

Continue your Claude Code chats on another Windows PC. Claude Code keeps chat history only on the PC where you chatted. This small tray app syncs it between your PCs through a private git repo that you own.

Unofficial: this project is not made or endorsed by Anthropic.

- Syncs every 2 minutes, or when you click **Sync now**
- If you continued the same chat on two PCs, every message from both is kept
- The project can be at a different path on each PC
- Encrypts everything on your PC before it is sent (AES-256-GCM)
- Sends nothing to a repo that is public or that holds other files
- No server and no account of its own. Python standard library only
- English and Bengali

## Setup

You need 64-bit Windows 10 or 11.

1. Create a **new, empty, private** repo on GitHub (no README). Your chats will be stored there.
2. [Download the ZIP](https://github.com/mahbubrn/claude-chat-sync/archive/refs/heads/main.zip), extract the whole folder, and double-click `install.cmd`. If Git or Python is missing, it downloads the official installer, checks its checksum and runs it.
3. In the window, enter the repo URL, your project folders and an encryption password that you choose, then click **Save settings**. GitHub may ask you to sign in.
4. Repeat steps 2 and 3 on each PC with the same repo and the same password.

The last folder name of a project must be the same on every PC, for example `C:\work\shop` and `D:\code\shop`.

The scripts are not code-signed, so Windows may warn about or block files downloaded with a browser. Read the code first; it is short. If you trust it, open the ZIP's Properties and choose **Unblock** before extracting, or get the project with `git clone`.

To set up several PCs, copy `settings.example.txt` to `settings.txt` and fill it in. The installer uses it on a PC that has no settings yet. Do not write the password there; the app asks for it.

## Daily use

- Before you leave a PC, click **Sync now** and wait for green.
- On the other PC, wait for green, then open the chat from Claude Code's session history. If that chat was already open, close it and open it again.
- Closing the window leaves the app running next to the clock. Right-click the icon to sync or quit.

| Icon | Meaning |
|---|---|
| Green | Everything is synced |
| Yellow | Syncing, or something is still waiting |
| Red | There was a problem; open the window to see the log |

## Privacy

Chats can contain passwords, keys and private code. Each PC encrypts them with your password before sending them, so someone who gets into your GitHub account sees only unreadable data, without chat, file or project names.

- **Choose a long password** that you use nowhere else. Anyone who gets a copy of the repo can try to guess it.
- **It cannot be recovered.** If you forget it, create a new repo with a new password. The chats on your PCs stay readable.
- The password itself is not saved. The key made from it is saved on each PC, protected by your Windows account.
- Still visible to someone with access to the repo: how many files there are, their approximate sizes, and when you sync.
- On your PCs, Claude Code keeps chats unencrypted, as before.

Keep the repo private anyway. The app checks this before each push. Commits use a neutral name and email, not yours. The encryption uses the crypto library built into Windows, but nobody independent has audited this app.

## Good to know

- Only chats and Claude's memory for the listed projects are synced. Your code is not.
- Deleting a chat on one PC does not delete it from the repo or from other PCs.
- Files over 95 MB are skipped.
- Before a chat file is replaced, its last version is copied to `%LOCALAPPDATA%\ClaudeChatSync\backup`.
- It relies on where Claude Code stores chats today (`%USERPROFILE%\.claude\projects`). A future version of Claude Code could change that.
- To remove the app, run `uninstall.cmd`. Your chats stay.

## Tests

In Git Bash, with fake data only:

```
mkdir /tmp/ccs-test
bash tests/run.sh "$(cygpath -m "$PWD")/files/claude_chat_sync.pyw" /tmp/ccs-test
```

## License

[MIT](LICENSE)
