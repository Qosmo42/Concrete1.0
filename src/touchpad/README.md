[← Back to the README](../../README.md)

# touchpad

The pad on top of the iDrive Touch controller drives CarPlay and Android Auto while their picture is on screen: swipe up or
down = turning the knob, double tap = pushing it. The NBT's own software ignores the pad there.

`touchpad.c` is one small program for the NBT (QNX 6.5 x86, built by `./build.sh` into `build/touchpad`). `install.py` puts it
into `nbt-wireless/touchpad/`; when it is switched on (below), `cluster-trace.sh` starts it once at boot and it stays. It writes the same lines into the host
program's input FIFO that the host program's own knob reader (`nbt_knob`) writes, so CarPlay and Android Auto cannot tell the
two apart. No program of the host program is changed.

Tried in one car (F31): swipes, double tap, "hold" and "off" in CarPlay and Android Auto (Android Auto since 2026-12-20), and the
sensitivity menu works.

## Settings

With the changed plugin (`src/plugin/`), iDrive has **CarPlay / Android Auto > Settings > Touchpad**. Without it the defaults hold.
The menu writes files into the host program's folder, `/var/opt/hmi/data/rw/NbtAndroidAutoRT/`; the program reads them each time
the picture is shown, no restart is needed.

| File | Meaning | Default (no file) |
|---|---|---|
| `touchpad-off` | the pad does nothing | on |
| `touchpad-speed` | `lowest`, `verylow`, `low`, `medium`, `high`: pad units per knob step 1600, 1100, 700, 450, 300 (of 0…4095) | `medium` |
| `touchpad-press` | `double` (two taps 0.1…0.45 s apart), `hold` (a still finger for 0.6 s), `off` (only the knob pushes) | `double` |
| `touchpad-sides` | swiping left or right tilts the knob (moves the pointer) | nothing |

A single tap does nothing on purpose: in the car a resting finger gave many of them. Pushing the knob always works. In reverse
gear and while the picture is hidden, the pad is left to iDrive.

**It runs only when asked for:** `python3 install.py install --touchpad` (it writes `nbt-wireless/touchpad/on`; `--no-touchpad` removes it, an
update without either keeps it). Only for a controller with the touch pad: on others it was never tried. Its log is
`/fs/ram3/nbt-touchpad.log`. If the NBT restarts twice right after the program starts, it stays off and says so in the log;
remove `nbt-wireless/touchpad/starts` to let it start again.

## Protocol

Found in the car with a read-only trace of the MOST bus and the NBT's `HmiMain3D`, 2026-12-11. All of it is FBlock **E5**, instance 01,
between the controller (address `3002`) and the head unit (`2021`).

**C44, AbsoluteCoordinates** (Status, from the controller, every ~80 ms while a finger is on the pad), 13 bytes:

```
[0]      counter 0..14
[1..2]   X of the first finger, big-endian, 0..~4000, grows to the right
[3..4]   Y, grows towards the dashboard: on screen y = 4096 - Y
[5]      1 = no finger (the point is empty)
[6]      1 = the first point of a new touch
[7..12]  a second point, the same layout
```

The controller sends C44 **only after TouchControl "on"**. iDrive sends that only for its own screens that use the pad (the map,
handwriting); in the menus and on the CarPlay screen nothing comes.

**C41, TouchControl** (a command, Set, to `3002`; no answer is expected), 8 bytes:

```
[0]      counter 1..14 (0 is skipped)
[1]      characters: bit0 digits, bit1 specials, bit2 upper case, bit3 lower case
[2]      language, 0xFF = none
[3..6]   gesture mode, u32 big-endian
[7]      1 = on, 0 = off
```

`touchpad` sends `<n> 0F FF 00000000 01` 0.2 s after the picture is shown, again 1.5 s after it, then every 20 s while the pad is not
used (iDrive may have switched it off for a screen of its own), and never "off": iDrive configures the pad itself for its next screen that uses it. Tried in the
car: with "on", C44 came within the same second, in the menu and on the CarPlay screen; with "off", it stopped.

The program has a MOST client of its own (the car's `libsys_dsi_colibry.so.3`, opened with `dlopen`), registered once, at the
first phone session after boot, the way the host program's `src/android_auto/knob/ref` reaches the MOST server.

## Lines into the FIFO

`/fs/ram3/nbt-aa-native/input.fifo`, the same as `nbt_knob`'s: `R 65536 1` / `R 65536 -1` a knob step down / up, `K 23 1` and
`K 23 0` push, `K 21|22 1|0` tilt sideways. Opened without blocking for every line: nothing is lost or stuck when the host
program restarts and makes the FIFO anew.

## Tests

`python3 tests/touchpad.py` (macOS or Linux): the whole program against a make-believe DSI library, ~15 s.
