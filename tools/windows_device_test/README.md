# Testing Deciplain on your Windows desktop (Step X2)

This package tests Deciplain's Windows foundations on a real Windows 10 or 11 computer. It is a test, not an
installation: Deciplain is not supported on Windows yet, and this run is what decides which parts can be called
verified.

What it will never do:

- touch your accounts, API keys, browser profiles or files
- make a paid request or call any AI service
- run AI-written code or coding agents (it checks that Deciplain refuses them on Windows)
- need administrator rights or change system settings

It works only in its own temporary folders. The only things it writes outside them are test entries in Windows
Credential Manager whose names start with `luna-sol-orchestrator/`. Each one holds a made-up value, and all of them
are deleted at the end. A final check confirms that none is left.

## Before you start (about 10 minutes, once)

1. **Install Python 3.11 or newer** from python.org (free). Keep the installer's default options; they include the
   `py` launcher and Tcl/Tk.
2. **Copy two files** to the Windows computer:
   - `deciplain-x2-windows-device-test.zip`
   - `deciplain-x2-windows-device-test.zip.sha256`
3. **Check the zip is intact.** Open a Command Prompt in the folder holding the zip and run:
   `certutil -hashfile deciplain-x2-windows-device-test.zip SHA256`
   The long code it prints must match the code in the `.sha256` file (certutil prints it in lower case without
   spaces, the same as the file). If it differs, stop and tell me.
4. **Unblock and unpack.** Right-click the zip → Properties → tick **Unblock** (if shown) → OK. Then extract it to a
   short path, for example `C:\deciplain-test`.

Use your normal account and a normal Command Prompt. Do **not** use "Run as administrator", because administrator
rights change what the security checks see.

## Stage 1: offline security checks (about 1 minute, no internet needed)

1. Open the folder `C:\deciplain-test\deciplain-x2-windows-device-test\tools\windows_device_test`.
2. Double-click **`run_device_test.cmd`**.
3. Wait for the window to show `Finished`. Then read the line that starts with **`Security gates:`**.

- **`Security gates: PASSED`**: continue with Stage 2.
- **`Security gates: NOT PASSED`**: stop here and send the report (see "What to send back"). One of these
  protections did not hold on your computer, so the later tests must not run:
  - folders closed to other accounts, including files created inside them later
  - refusal of links
  - file locks
  - recognising other users' processes
  - Credential Manager storage
  - the owner-only local connection, including that no other program can take its name first

  The tool also refuses to run the later stages in that case.

## Stage 2: desktop and application checks (5–10 minutes, needs internet)

Only after Stage 1 shows `Security gates: PASSED`:

1. Open a Command Prompt in the same `tools\windows_device_test` folder. You can type `cmd` in the folder's address
   bar and press Enter.
2. Run: `run_device_test.cmd --interactive --full`
3. The test runs Stage 1 again, then:
   - **Desktop:** it shows a folder dialog (pick any folder or cancel; nothing is read from it), a notification, a
     small test browser window and a message box. After each one, answer the question in the Command Prompt with
     `y` or `n`.
   - **Application:** it downloads Deciplain's Python packages from PyPI into a private folder (`_venv` next to the
     test), then checks the following, using a throwaway state folder and made-up test credentials:
     - the credential store
     - Deciplain's own health check
     - starting the app's server, pairing with it over the owner-only connection, and stopping it
4. If Windows asks whether to allow Python through the firewall, choose **Cancel**. Everything stays on this
   computer.

## Stage 3 (optional, 15–40 minutes)

`run_device_test.cmd --interactive --full --suite` also runs Deciplain's unit tests and records which ones fail on
Windows. Failures there are expected; they show what the next steps must fix.

## What to send back

From the `tools\windows_device_test` folder, send:

- every `device_test_report_<date>-<time>.json` (one per stage you ran)
- `device_test_suite_<date>-<time>.txt`, if you ran Stage 3

The reports are plain text: open them in Notepad if you want to check them first. They contain no user name,
computer name, account ID, keys or file contents.

## Afterwards

Delete the `C:\deciplain-test` folder (it includes the `_venv` folder). Nothing else is left on the computer. You can
keep Python or uninstall it.

## How the results will be used

Each check that passes here counts as verified on a real Windows device, with your Windows version named. A check
that fails stays unverified and is fixed before anything is claimed. Two checks could not be shown under emulation
and are treated as open gates until this run: the protection of private folders against inherited access, and the
first-instance protection of the local connection's name. Step X3 (packaging) starts only after this report has
been reviewed.
