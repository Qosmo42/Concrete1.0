[← Back to the README](../../README.md)

# langas: the connecting animation

While an iPhone connects to CarPlay, wirelessly or over the cable, the host program shows a page of text. `langas` ("window") shows
a short animation there instead, one for each stage: looking for the phone, connecting over Wi-Fi or by cable, "tap Trust", almost
ready. When CarPlay's first picture comes, it replaces the animation directly.

It is installed together with nbt-wireless (`install.py install`), into its own folder `langas/` beside ours in the host program's
folder, and removed with it (`install.py uninstall`). `install.py status` shows whether it runs.

## Language and screen

- The texts are drawn into the pictures, so there is one file per language: `langas-lt.bin` (Lithuanian) and `langas-en.bin` (English).
  When **Settings > Language** of our [changed plugin](../plugin/README.md) is Lithuanian, the animation is Lithuanian; with any other
  setting ("Automatic" too) and without our plugin it is English. It reads the setting when it starts, so a change counts after the next
  restart of the NBT, like the plugin's menu.
- The pictures are 1280x480: the animation is shown **only on a 1280x480 screen** (the 8.8" and 10.25" ones). When it starts it reads the
  `MODE` of the first `DISPLAY` in `/etc/system/config/nvkddisplay.conf`; anything else, or no such file, and it ends at once
  ("small screen: no animation" in its log) and the text page stays. Only tried with the 1280x480 screen: whether the smaller NBT
  screens have another `MODE` there is not known.

## Switch it off

```sh
touch /var/opt/hmi/data/rw/NbtAndroidAutoRT/langas/isjungta      # in the NBT, over SSH; "isjungta" means "switched off"
```

From the next restart of the NBT on it is not started; delete the file to have it back. An update keeps it switched off. To stop it at
once as well: `install.py disable` and `enable` again, or restart the NBT.

## Safeguards

- Nothing is shown in reverse gear, with the parking display on, or when the CarPlay page is not in front.
- After 90 s without CarPlay, the text page comes back.
- If the NBT restarts twice while the animation is shown, it stops showing it until it is installed again (its counter `langas/startai`, "starts").
- Not for Android Auto: its picture has another size (1280x720), and going from ours to it was not tried.
- "Waiting for a phone" and the error pages stay the host program's: at that time its decoder shows no picture.

## How it works

The host program's picture decoder (`nbt_decoder`) already waits for H.264 on a FIFO while a session is set up. `langas` writes
ready-made pictures into it, at 24 pictures/s, and changes the stage only at a key picture. It follows the session in the files the host
program writes for its own page (`/fs/ram3/nbt-aa-state`, `nbt-aa-step`). At "waiting for the picture" it writes no more, but keeps
the FIFO open until CarPlay's first picture is in (at most 4 s), so that the decoder keeps its window and no text page shows in between.
No program of the host program is changed. While the animation is shown, a file `/fs/ram3/nbt-aa-langas` asks our changed plugin to
leave the texts of the page out, so that they do not flash before and after; without our plugin they may.

## Files

| | |
|---|---|
| `langas.c` | the program, built by `../build.sh` into `build/langas` (QNX 6.5 x86) |
| `langas-lt.bin`, `langas-en.bin` | the pictures: 10 pieces (5 stages and 5 changes between them) of 112 pictures, 1280x480, ~7 MB each |
| `pack.py` | packs the pieces into such a file, and `--list` shows and checks one |

The background of the pictures was cut from a video generated with Google Gemini (an AI model), which is not in this repository; the
texts were drawn over it:

| Stage | English | Lithuanian |
|---|---|---|
| looking for the phone | Connecting – Looking for the phone | Jungiamasi – Ieškoma telefono |
| Wi-Fi | Connecting – Connecting over Wi-Fi | Jungiamasi – Jungiamasi per Wi-Fi |
| cable | Connecting – Connecting by cable | Jungiamasi – Jungiamasi laidu |
| trust | Confirm on the phone – On the iPhone, tap "Trust" | Patvirtinkite telefone – iPhone paspauskite „Pasitikėti“ |
| almost ready | Almost ready – Starting CarPlay | Beveik paruošta – Paleidžiamas CarPlay |

## Tests and what was tried

- `python3 tests/langas.py` (about 1.5 min, needs a C compiler and ffmpeg): the program against a make-believe decoder, with the stages and
  times of a session in a car: order of the stages, speed, holding until CarPlay's picture, reverse gear, parking display, the guard,
  the language and the screen.
- In a car (2026-12-14 and 15, Lithuanian pictures only, started by hand): the decoder shows the pictures, and CarPlay's picture follows them.
- In a car with the programs of nbt-wireless v2026.12.20.3, installed there on 2026-12-20 under the earlier version number v2026.12.20.2
  (byte for byte the same programs, only the version file differs), used since: the English pictures, then CarPlay's picture.
- In that car, with every iDrive language it offers: the English pictures.
