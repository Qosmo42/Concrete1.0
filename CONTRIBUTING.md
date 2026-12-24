# Contributing

Reports from other cars and phones help most, also when everything works. Please read [Troubleshooting](docs/TROUBLESHOOTING.md) first: **no logs with
Bluetooth addresses, names, telephone numbers, VINs or passwords**, in issues as in commits.

## Building and testing

No car is needed. macOS or Linux, with `bash`, `dash`, `ksh` (ksh93), a C compiler, `ffmpeg` (for `tests/langas.py`) and Python 3.12 or newer.

```sh
python3 tools/get_deps.py       # --tests: without the compiler for the car
./build.sh                      # about 5 s

tests/programs.sh               # Bluetooth and Wi-Fi programs, with sanitizers                   seconds
tests/usb_list.sh               # does the host program see the right phone in the right USB list   seconds
python3 tests/commands.py       # do the scripts use only commands the NBT has                      seconds
tests/run.sh                    # the controller: 69 situations in dash and in ksh (138 runs)       about 10 min
python3 tests/touchpad.py       # the touch pad program against a make-believe DSI library          15 s
python3 tests/langas.py         # the connecting animation against a make-believe decoder (ffmpeg)  about 1.5 min
tests/selftest.sh               # do those tests notice damage done on purpose                      minutes
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt   # for the next two; a new terminal: . .venv/bin/activate
python3 tests/install_test.py dash     # the installer; the connection breaks at every step        minutes
python3 tests/install_test.py ksh
python3 tools/check_private.py         # no addresses, VINs, home folders, telephone numbers, e-mails  seconds
python3 tests/private_check.py         # does that checker find them                               seconds
```

`tools/check_private.py` checks general patterns only, and that is what the public CI runs. Words of your own that must never be
published can be added with a private word list outside the repository: the file named by `CHECK_PRIVATE_WORDS`, or `.private-words`
in the repository's folder (git ignores it). Its format is described at the top of the script.

One situation only: `tests/controller.sh dash cable`. Their names are at the top of that file (`ALL`). On a slow computer use fewer at a time and less
hurry: `JOBS=4 SPEED=3 tests/run.sh`.

## Rules

- The NBT's `sh` is an old Korn shell with few commands (`tests/nbt-commands.txt`): no `head`, `sort`, `wc`, `printf`, `sync`. Bash features do not work.
- Whatever happens, the NBT's iPod program must come back and no file of the NBT or the host program may stay changed. If you touch the controller, add a situation to
  `tests/controller.sh`.
- Say in the pull request what you tried in a car and what only at home.
- No files of the NBT's software (by the car's maker, Harman or QNX) or of Apple, nor code taken from them.

## Releases

- A version is the date of its release: `v2026.12.21`. A release candidate, tried in a car before it becomes the release, gets `-rc` and a number after the date.
  A second release on the same day: `v2026.12.21.2`.
- Changes go first under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md). For a release that heading becomes the version, and
  `src/controller/VERSION` says the same: `tools/make_release.py` stops when the two differ.
- Then a commit and an annotated tag of the same name: `git tag -a v2026.12.21 -m "nbt-wireless v2026.12.21"`, `git push origin v2026.12.21`.
  The tag makes a **draft** release with the zip (`.github/workflows/release.yml`); it is published by hand after a look at it.
- In the NBT the version is in `NbtAndroidAutoRT/nbt-wireless/version`: `install.py status` shows it ("Installed: …"), and so does the first
  line of the controller's log ("controller started (v…)").

## Licence of contributions

By contributing you agree that your work is published under the licence of the part it changes ([NOTICE.md](NOTICE.md)):
the PolyForm Noncommercial License 1.0.0 for most of the project, the GNU GPL version 3 for the GPLv3 parts (the Wi-Fi programs and
`src/usb-shim/usbshim.c`), and the PolyForm Noncommercial License 1.0.0 also for `src/plugin/`, a changed part of the host program (its licensors: [NOTICE.md](NOTICE.md)).

Security problems: please do not open a public issue, see [SECURITY.md](SECURITY.md).
