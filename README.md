# ZBook Fan

[日本語の使い方と実測結果](README.ja.md) · [MIT license](LICENSE)

A Linux desktop fan controller for the **HP ZBook Studio G8**. The Japanese GTK interface plots CPU temperature, displays both fan speeds and lets you set a three-stage curve. Each fan can follow the curve or use a fixed firmware mode. The controller cannot set an arbitrary RPM.

> [!WARNING]
> Experimental. EC access is restricted to board **8873** with BIOS **T92 Ver. 01.25.00**. Direct embedded controller writes can leave a fan mode active after a crash. Read the recovery steps below, stop before suspend and avoid running another fan controller at the same time. Keep the machine under observation.

![ZBook Fan in monitor mode with a live temperature trace and adjustable curve](docs/monitor.png)

## Try it without writing to the EC

Use Linux with Python 3.10+, the hp-wmi and coretemp drivers, GTK 3, PyGObject, Pycairo and the GTK introspection bindings. Commands assume a system Python at /usr/bin/python. Hardware control also requires a graphical polkit agent, pkexec, debugfs and the ec_sys kernel module. GPU readings use nvidia-smi.

```sh
git clone https://github.com/kurosiko/zbook-fan.git
cd zbook-fan
/usr/bin/python -I fan.py status
/usr/bin/python -B -E -s app.py
```

Run the UI as your normal user. It starts in monitor mode. To read both tachometers without enabling EC writes, run the following separately while control is stopped. It loads ec_sys with writes disabled if needed and unloads it afterwards.

```sh
sudo /usr/bin/python -I fan.py rpm --count 5
```

## Use the curve

1. Select **3段階カーブ** on each fan. The green slider sets the medium threshold and orange sets maximum. Defaults are 75°C and 85°C. On cooling, each transition occurs 3°C below its rising threshold. The app saves the thresholds locally.
2. Review the code before approving **制御を開始** (start). Polkit launches the Python helper as root. It enables EC writes for the session and reads both tachometers every two seconds.
3. **制御を停止** (stop) or closing the window requests a return to firmware control. If communication stops, the helper attempts to release control after eight seconds.

In the GUI, CPU readings of at least 90°C or GPU readings of at least 80°C override both selections to maximum. Without GPU telemetry, requests for medium fall back to firmware auto. These are application settings, not hardware safety guarantees. The separate CLI ec-watch command uses only the CPU and two modes.

## Recovery

Stop the app first. If a forced exit left this tool's ec_sys module loaded, check that nobody else is using it before running `sudo modprobe -r ec_sys`. Then request firmware auto and check that AFAN reads 0x00.

```sh
sudo /usr/bin/python -I fan.py ec-auto
sudo /usr/bin/python -I fan.py rpm --count 1
```

The hp-wmi status value can differ from the live EC mode. If recovery fails, power off the machine. The optional CLI ac command changes a persistent BIOS setting and is unnecessary for the curve.

## Hardware observations

Short trials on one laptop running Arch Linux 7.3.8. Both fans returned to firmware control after each fixed-mode trial. Actual speeds vary.

| Mode | Fan 1 RPM | Fan 2 RPM | Observation |
| --- | ---: | ---: | --- |
| Auto | 4,029–4,096 | 3,724–3,781 | Five samples |
| Medium | 4,274 | 3,980 | Mean of final four samples |
| Maximum | 5,229 | 4,726 | About 14 seconds into a 15-second test |

Mixed modes and extended GUI operation have not been validated on hardware. Run `python -B -m unittest -v` for simulated controller tests. The GTK test needs a graphical session. Tests do not write to the EC.

## Prior work

Hasan-Hüseyin Kayisci's [Linux hp-wmi patch series](https://lore-kernel.gnuweeb.org/platform-driver-x86/20261122154225.61211-1-kayiscihasan%40gmail.com/T/) documented tachometer readings and fan modes on this board, including a lower fixed level. We checked the local ACPI definitions against that report. This project implements a userspace interface using ec_sys, with curve editing, per-fan controls and measurements from our test machine. It does not require the proposed kernel patches.

Developed and tested with assistance from OpenAI Codex. Independent project, unaffiliated with HP.
