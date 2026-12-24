# nbt-wireless

[![Downloads](https://img.shields.io/github/downloads/aurimelisprojects/nbt-wireless/total?label=downloads)](https://github.com/aurimelisprojects/nbt-wireless/releases/latest)
[![It works in my car](https://img.shields.io/badge/It_works_in_my_car-tell_us-2ea44f)](https://github.com/aurimelisprojects/nbt-wireless/discussions/new?category=car-reports)
[![It does not work](https://img.shields.io/badge/It_does_not_work-get_help-d73a49)](docs/TROUBLESHOOTING.md)

**Wireless CarPlay and Android Auto on the original NBT (iDrive 4), running on the head unit itself.** It uses the car's
own Bluetooth and a small 5 GHz USB Wi-Fi adapter. No bridge board, no dongle with its own system.

<img width="420" alt="CarPlay on the car's screen" src="docs/carplay.jpg" />

It is an add-on for **[valinet/nbt-aacp ↗](https://github.com/valinet/nbt-aacp)**, which brings CarPlay and Android Auto over the cable to the NBT.
That project does the picture, the sound and the controls; this one only replaces the cable. All credit for the host program goes
to its authors.

**It works, and not only in our car.** 750+ downloads in the first three days, and we have seen 50+ people write on social networks
and other platforms that it works in theirs.

> [!WARNING]
> It runs as root on your car's head unit: a fault may restart the head unit, also while you drive, and could in the worst case leave it unusable. You install it at your own risk, without any warranty: read the [disclaimer](#disclaimer).
> Install, set up and test it only while parked.

Unofficial. Not affiliated with the car's maker, Apple, Google or any other company named here.

**[The four steps](#the-four-steps) · [What you need](#what-you-need) · [Install](#install) · [Check the result](#check-the-result-in-idrive) · [Something does not work](#something-does-not-work) · [Switch off, uninstall](#switch-off-uninstall) · [Details](docs/DETAILS.md)**

Links with ↗ lead to other projects' pages. To keep this page open, open a link in a new tab: Ctrl or Cmd + click.

## Features

- **Wireless CarPlay and Android Auto.** The phone connects by itself. Any phone paired with the car may connect; iPhone and Android take turns without a restart of the head unit.
- **The cable keeps working:** in our car, plugged in in place of the Wi-Fi adapter.
- **Nothing of the NBT is changed:** everything is inside nbt-aacp's folder, and `uninstall` removes it.
- **Extras:** a [connecting animation](docs/DETAILS.md#the-connecting-animation) on 1280x480 screens, the [iDrive Touch pad](docs/DETAILS.md#the-idrive-touch-pad) as a knob (optional).

How far each of these is proven, and in what: [What is proven](docs/DETAILS.md#what-is-proven).

## The four steps

Two programs from two projects, in this order. nbt-wireless goes on top of nbt-aacp like a patch; alone it does nothing.

| Step | What to do |
|---|---|
| **1. The main program** | Install **nbt-aacp** by valinet, [version 2026.12.14.48 ↗](https://github.com/valinet/nbt-aacp/releases/tag/v2026.12.14.48-be19f03d), as [its README ↗](https://github.com/valinet/nbt-aacp#install) says, then come back here for step 2. Windows: the `….exe`; macOS, Linux: the `…-python.zip` |
| **2. Check it** | CarPlay or Android Auto works **over the cable**, and iDrive shows the right version: hold <kbd>BACK</kbd>, <kbd>OPTION</kbd> → **Settings** → **About**, the slot "(in use)" begins with **`2026.12.14.48`**. Another version may work, but we have not tried it |
| **3. The wireless patch** | Install **nbt-wireless**, this project, from [our latest release](https://github.com/aurimelisprojects/nbt-wireless/releases/latest). Windows: the `…-windows.zip`; macOS, Linux: the other `.zip`. See [Install](#install) |
| **4. Check it** | CarPlay or Android Auto comes **without the cable**, and "About" shows [our mark](#check-the-result-in-idrive) |

## What you need

- The **original NBT** (iDrive 4). Not CIC, not NBT Evo, not EntryNav. **How to check:** <kbd>MENU</kbd> → Navigation → <kbd>OPTION</kbd> → at the bottom **Navigation system version**:
  the map's name must contain **NEXT**, for example `Road Map EUROPE EAST NEXT 2025`. In coding tools the unit is called `HU_NBT`.
- **SSH root access** to the NBT and an **ENET cable**, both explained in nbt-aacp's README.
- The USB Wi-Fi adapter **TP-Link Archer T2U Nano (AC600)**, USB ID `2357:011e`. It goes into the USB port where the phone's cable was.
- A computer: **Windows** 10 or 11, 64-bit, with nothing else to install; or **macOS or Linux** with [Python ↗](https://www.python.org/downloads/) 3.9 or newer (`python3 --version` shows it).
- Your **phone paired** with the car over Bluetooth, and **"Maintain Bluetooth" off** in nbt-aacp's settings in iDrive (then restart the NBT and wait a minute).
- Perhaps the coding **`BTAS_IAP` = `aktiv`** in `HU_NBT`, with BimmerCode (expert mode) or E-Sys. Signs that it is off: the phone is on Bluetooth but wireless never starts, and iDrive shows no cover art
  when music plays from an iPhone over Bluetooth ([more about it](docs/DETAILS.md#the-coding-btas_iap)).

## Install

**First, on every computer:** park. Connect the ENET cable, switch the ignition on (the battery well charged), unplug the phone's cable, plug in the adapter.

### Windows

1. Download **`nbt-wireless-v…-windows.zip`** (not the one with "experimental") from [our latest release](https://github.com/aurimelisprojects/nbt-wireless/releases/latest) (not "Source code").
2. Right-click it, **"Extract All…"**, and open the new folder. It does not work inside the zip.
3. Double-click **`nbt-wireless.bat`** (Windows may show only `nbt-wireless`). Windows asks because it is not signed ("The publisher could not be verified"): press **Run**. A menu opens. Type a number and press Enter, in this order:

   | | |
   |---|---|
   | **1 Check** | only reads: can it be installed? It asks for the NBT's root password once |
   | **2 Install** | makes a backup on your computer, then copies the files. Asks first: type `yes` |
   | **3 Start** | starts it now, until the next restart |
   | **4 Enable** | when CarPlay or Android Auto has worked for a while: from now on it starts by itself. **Without this, nothing comes after a restart of the car** |

This way is new, and has not been tried with a real NBT yet; what it puts into the car is what the other way puts there. [Tell us](https://github.com/aurimelisprojects/nbt-wireless/discussions/new?category=car-reports) how it went.

Nothing is installed on your computer: Python is in the folder. Keep the folder, your backup is in it. Where this page or another one says `python3 install.py status`, choose **Status** in the menu; the same for every other command.

**Experimental: a window with buttons.** The `…-windows-experimental.zip` of the same release checks the connection first and can install nbt-aacp too: [how to use it](docs/WINDOW.md).

### macOS, Linux

1. Unpack the `nbt-wireless-v….zip` **without** "windows" in its name from [our latest release](https://github.com/aurimelisprojects/nbt-wireless/releases/latest) and open a terminal in the folder where `install.py` is. Once:

   ```sh
   python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
   ```

   A new terminal needs `. .venv/bin/activate` again.

2. Then:

   ```sh
   python3 install.py check       # only reads: can it be installed?
   python3 install.py install     # makes a backup on your computer, then copies the files. Asks first
   python3 install.py start       # starts it now, until the next restart
   ```

   Nothing shows while you type the NBT's password.

3. When CarPlay or Android Auto has worked for a while, let it start by itself. **Without this, nothing comes after a restart of the car:**

   ```sh
   python3 install.py enable
   ```

An error already on the computer? See [The computer part](docs/TROUBLESHOOTING.md#the-computer-part).

**Updating:** `stop` (while CarPlay runs or no phone is connected, not during Android Auto), `install`, `start`, `enable`. Pairing and Wi-Fi name are kept. After updating nbt-aacp, run `install` again too.
All options, also for Windows: [Details](docs/DETAILS.md#options-of-install).

### Check the result in iDrive

Hold <kbd>BACK</kbd>, then <kbd>OPTION</kbd> → **Settings** → **About**. The line of the slot "(in use)" must show our mark, here for v2026.12.23:

| Your nbt-aacp | Look for | The whole line |
|---|---|---|
| The original one (most people) | **`W1223`** | `2026.12.14.48-W1223-be19f03d (in use)` |
| With our [changed iDrive plugin](src/plugin/README.md) | **`nbt-w`** | `2026.12.14.48-be19f03d+nbt-w.12.23 (in use)` |

It looks like this, or similar (our car, with the changed plugin and an earlier version, so **your numbers will be different**):

<img width="700" alt="Example of the About page in iDrive: +nbtw, marked in red, in the line of the slot in use" src="docs/about.jpg" />

Do not press "Reboot and use slot …": it restarts the NBT with the other version. No mark? Look again after the next restart of the NBT; if it is still missing, run `install` again.
The mark says that nbt-wireless is **installed**; whether it runs is what `status` tells.

## Something does not work

`python3 install.py status` (Windows: **5 Status** in the menu) says what it is waiting for. The most frequent ones:

- **It worked, and after a restart of the car nothing comes:** run `enable` (the last step of [Install](#install)).
- **"no Wi-Fi adapter":** pull it out and plug it in again. Only the T2U Nano, `2357:011e`, is supported.
- **The phone is on Bluetooth, but nothing starts:** check the coding [`BTAS_IAP`](docs/DETAILS.md#the-coding-btas_iap).
- **Android Auto does not come back after `stop` or `install`:** restart the NBT.

**[All cases and what to do: Troubleshooting](docs/TROUBLESHOOTING.md)**. Not solved? Write it under [Problems](https://github.com/aurimelisprojects/nbt-wireless/discussions/new?category=problems). Problems that also happen over the cable belong to [nbt-aacp ↗](https://github.com/valinet/nbt-aacp).

**It works in your car, or only partly?** A [car report](https://github.com/aurimelisprojects/nbt-wireless/discussions/new?category=car-reports) helps others with the same car and NBT.

## Switch off, uninstall

Windows: **7 Stop**, **8 Disable** or **9 Uninstall** in the menu. macOS, Linux:

```sh
python3 install.py stop        # now
python3 install.py disable     # now, and no automatic start any more
python3 install.py uninstall   # removes everything of ours and compares the rest with the backup
```

After that, unplug the Wi-Fi adapter.

> [!IMPORTANT]
> Run our `uninstall` **before** you uninstall nbt-aacp. Its uninstaller deletes its whole folder, and ours is inside it.

If the NBT restarts twice within 3 minutes of a start, the program does not start a third time; `enable` switches it on again.
[What is written to the NBT](docs/DETAILS.md#what-is-written-to-the-nbt).

## More

[Details](docs/DETAILS.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [How it works](docs/HOW-IT-WORKS.md) · [Build it yourself](docs/DETAILS.md#build-it-yourself) · [Contributing](CONTRIBUTING.md).
Security problems: please report them privately, see [SECURITY.md](SECURITY.md).

## Credits

- [valinet/nbt-aacp](https://github.com/valinet/nbt-aacp) and [JayJay3071/nbt-android-auto](https://github.com/JayJay3071/nbt-android-auto), which it is based on: CarPlay
  and Android Auto on the NBT. Without them there would be nothing to make wireless.
- [Sq00ky/Supra-iDrive6-Android-Auto](https://github.com/Sq00ky/Supra-iDrive6-Android-Auto) (NBT-AAD): showed how wireless Android Auto starts on newer head units.
- The Linux kernel's rtw88 driver (Realtek and contributors) and [lwIP](https://savannah.nongnu.org/projects/lwip), which are part of the Wi-Fi program.
- valinet/nbt-aacp's wireless bridge, `radxa/nbt-bridge.py` and `docs/WIRELESS-BRIDGE.md`: our Wi-Fi program does inside the head unit
  what that bridge board does.
- [xcertplay](https://github.com/shilapi/xcertplay): the host program's CarPlay protocol knowledge, and so the CarPlay over Wi-Fi done here,
  follows it.
- [DAviS0d/BMW-NBT-Emulator](https://github.com/DAviS0d/BMW-NBT-Emulator), used for trials at home. Nothing of it is included.

Being named here does not mean that these projects support or endorse this one.

## Licence

[PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other noncommercial use, **no commercial use**, also not selling it
preinstalled or together with hardware. The Wi-Fi programs (`nbtwifi`, `nbtwifi-aa`) and the USB stand-in for CarPlay (`usbshim`) are under the
[GNU GPL version 3](licenses/GPL-3.0.txt). The rtw88 driver, lwIP and the Realtek firmware keep their own licences.
[src/plugin/](src/plugin/) is a changed part of the host program: its parts are by the host program's authors, our changes and added files by the
nbt-wireless contributors, all under the PolyForm Noncommercial License 1.0.0. Which file is under which licence: [NOTICE.md](NOTICE.md).
The host program itself is for noncommercial use only, so the two together are too.

## Interoperability

This project contains no code and no files of the car's maker, Harman, QNX or Apple, and changes none of theirs. What it needs to know about the NBT's Bluetooth and
USB interfaces was worked out on a car of our own, by watching the running system and by examining those interfaces, only so that the phone, the
adapter and the head unit can work together. Please do not post the NBT's files here, nor code taken from them.

## Disclaimer

**Unofficial hobby project, not a product.** It is not sold, and no authority has certified, approved or tested it, also not for use while
driving. It is not made, approved, certified or supported by BMW AG, Harman, Apple Inc., Google LLC, the makers of the phone and the
adapter named here, or the authors of the host program. All names and trademarks belong to their owners and are used only to say
what it works with. "The software" below means everything in this repository and what is built from it.

**No warranty.** As far as the law allows, the software is provided "as is", without any warranty, express or implied, also not that it is free of faults,
suits your car or keeps working after an update. See also "No Liability" in the [licence](LICENSE) (and sections 15 and 16 of the
[GPL](licenses/GPL-3.0.txt) for its GPLv3 parts).

**Your own risk.** The software runs as root on the head unit and changes how it works. It may cause restarts, loss of functions or data, security problems or permanent
damage, up to a head unit that no longer starts. Repair, programming or replacement can be expensive, and the manufacturer's warranty or service may be affected.
You decide whether to install it, and you need a backup and a way back before you do.

**Safety.**

- Install, update, set up and test only while the car is parked safely. Do not operate the phone or a computer while driving.
- The head unit also shows the reversing camera and the parking distance display, and plays their warnings. With this software they may come late, be covered, be
  wrong or be missing, for example while the head unit restarts. Never rely on them alone: look around you.
- If anything that matters for driving behaves differently than before, switch the software off (`disable`), unplug the adapter, and have the fault
  repaired before you drive on.

**Liability.** As far as the law allows, the authors and contributors are not liable for any damage or cost that arises from the software, from installing, using or removing it, or
from relying on its documentation: damage to the car, the head unit, the phone or other things, towing, diagnosis, repair, loss of use or of data. This does not limit
liability that the law does not allow to be limited, such as for intent or gross negligence or for injury to people, nor your rights as a consumer.

**Installing it for others.** If you install it in a car that is not yours, or for somebody else, you answer for that to them. As far as the law allows, you
keep the authors and contributors free of any claim that arises from it.

**No support.** Nobody has to help, to fix a fault, or to keep this working with later versions of the host program, the phones or the car. Questions are answered
when there is time.

**The law where you are.** You are responsible for following it: traffic and vehicle approval rules, the rules for 5 GHz Wi-Fi in vehicles, and the terms of the software and services
you use. This repository gives you no rights to software, services or trademarks of others.
