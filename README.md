<img src="docs/snapthyr.png" width="88" alt="Snapthyr logo">

# Snapthyr

Personal backup and disaster recovery for files and databases. Compare saved versions, verify both copies of a backup and rehearse a recovery before you need it.

[Download for Windows x64](https://github.com/nxtArnav-sharma/Snapthyr-/releases/tag/v0.1.1) · [Recovery guide](docs/RUNBOOKS.md) · [Reliability and test results](docs/RELIABILITY.md) · [AWS lab](docs/AWS.md)

> **Preview** · The default stores share one computer. Keep an independent off-device backup. The AWS integration needs a separate deployment and live recovery testing.

## Try a recovery on Windows

1. Extract the release ZIP. Run **Snapthyr.exe** and keep its window open. The console opens in your browser at a loopback address. The binary is unsigned. Check the downloaded file using `Get-FileHash .\Snapthyr-0.1.1-windows-x64.zip` in PowerShell against the release SHA-256 file.
2. Choose **Create administrator** and pair your authenticator. Secure a separate copy of your enrollment information. Existing installations open the sign-in page and keep their workspace.
3. Under **Sources**, register a small folder outside the workspace. Run a backup, edit a file and back up again.
4. Open **Restore** and choose **Compare versions**. Recover the earlier version using **Replica only**. Open the result and check its contents.
5. In **Recovery checks**, verify each store. Run a drill in **Disaster recovery** to compare the measured recovery time and age of the data with your targets.

Stop Snapthyr with Ctrl+C after jobs finish. **Schedules run only while the agent is running.**

## What happens to your data

- **Backups** use content-defined chunks, deduplication, compression and authenticated encryption. Choose full, incremental or differential backups. Use the SQLite snapshot integration for active SQLite databases. MySQL requires a separately installed dump client.
- **Recovery checks** record which copy and version passed a full read. A newer point needs its own check. Archived data requires retrieval before full verification. Schedule replica drills every 1, 7 or 30 days per tier.
- **Restores** write to separate folders. Snapthyr checks recovered bytes against saved digests. For a database, test the recovered copy against your application before switching traffic.
- **Offline kits** preserve selected files independently of the catalogue. After a verified restore, choose **Make kit** in Restore history. Move the encrypted `.zip.age` off-device and secure the identity file separately. Each kit supports up to 10,000 files and 128 MiB including ZIP overhead. A kit contains the selected data only.

To open a kit on another Windows PC, put the extracted executable, kit and key in reach of a terminal. Use a new output path.

```powershell
.\Snapthyr.exe --unlock kit.zip.age --key identity.key --output recovered.zip
```

The result is a plaintext ZIP. You can also use [age](https://github.com/FiloSottile/age) with `age -d -i identity.key -o recovered.zip kit.zip.age`. Check and secure the output, Downloads and the restore folder. See the [security model](SECURITY.md) for key custody and limitations.

## Run from source

Use Python 3.14 and a new virtual environment. From the repository root on Windows, run

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
.\.venv\Scripts\python.exe run.py
```

The Windows launcher and `run.py` use `%LOCALAPPDATA%\Snapthyr\Windows`. The agent CLI defaults to `~/.snapthyr` or `SNAPTHYR_HOME`. Use `--home` to select an explicit workspace. Only one writer can open a workspace at a time.

### Script a restore test

In an activated environment, replace `./my-files` with an existing nonempty folder. Use a new destination. The local example does not require cloud credentials.

```sh
python -m snapthyr --home .local init
python -m snapthyr --home .local add Documents ./my-files --tier 2
python -m snapthyr --home .local backup Documents --kind full
python -m snapthyr --home .local verify --latest
python -m snapthyr --home .local verify --latest --replica
python -m snapthyr --home .local health
python -m snapthyr --home .local restore Documents ./recovered --replica
```

`health` prints JSON and exits nonzero for missing evidence or detected problems. A scheduled `tick` runs a single maintenance pass. Use `serve --open` for a continuous console. See [operator runbooks](docs/RUNBOOKS.md) for catalogue loss, archive retrieval and failback.

## Development and license

[Contribute](CONTRIBUTING.md) · [Contributors](CONTRIBUTORS.md) · [Security reports](SECURITY.md) · [Notices](NOTICE)

Snapthyr is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). It permits noncommercial use, modification and sharing subject to the license and notice requirements. Commercial resale and other commercial exploitation require separate permission. Third-party components retain their own terms.
