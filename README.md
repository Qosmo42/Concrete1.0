# tuya-trv

A new temperature regulator for Tuya Zigbee radiator heads (TRVs) with an HC32 thermostat MCU. It is installed as a
patch to the head's own firmware, and the head keeps working with Tuya gateways and with Zigbee2MQTT.

[Polska wersja](README.pl.md)

> **Vibe-coded with Claude.** The analysis of the stock firmware, the patch code, the flashing tool, the tests and this
> documentation were written by Claude (Anthropic). The author tested the result on his
> own heads.

> **Warning.** Flashing means opening the head and rewriting the MCU flash over SWD. It voids the warranty and can
> leave the head unusable. The tool makes a full backup first and can restore it, but you do it at your own risk.

## Goals

- **Room sensor:** the head can regulate by a temperature sent from another sensor (e.g. from Home Assistant) instead
  of its own sensor next to the radiator.
- **PID regulator** instead of the stock threshold control, which typically missed the setpoint by about 1 °C.
- **Battery voltage** reported.
- **Valve opening in %** reported.
- **Works with Tuya gateways:** stock datapoints are unchanged, so the head still works with a Tuya gateway and the Tuya
  app. The new functions are added on top for Zigbee2MQTT.

## What's new on the head

- PID regulator: PI on the measured temperature, plus (with a room sensor) a D term on the room temperature, so the
  valve closes early while the radiator is still hot. It runs once a minute and moves the motor in small steps. If the valve has not closed fully for a day, it drives
  to the end stop once to recalibrate the position.
- Room-sensor input (DP 136) and external window input (DP 145).
- Flat battery: the valve goes to a position you choose (default 10 %) and frost protection keeps working. The stock
  firmware opened the valve fully, switched off, or did nothing, depending on the head.
- Battery cut-off voltage and cell type (alkaline / NiMH) can be set. Battery % is counted from the cut-off.
- Temperature in 0.1 °C steps on every head.
- Every setting can be changed from Zigbee2MQTT and is stored in the head. On a Tuya gateway you choose the settings
  when flashing.
- `stock_thermostat` switches back to the original regulator of the head without reflashing.

The display, menu, schedule, pairing, frost protection and valve adaptation stay as they were.

## Supported heads

| Head | Zigbee ID | Maker | Tuya MCU | Thermostat MCU | Photos | Hardware | Stock regulator | Notes |
|---|---|---|---|---|---|---|---|---|
| SEA802-Z01 | `_TZE200_c88teujp` | Saswell | TYZS3 (Silicon Labs EFR32MG13) | HDSC HC32L130F8UA | <img src="docs/img/SEA802-Z01_1.png" width="100" alt="SEA802-Z01"><br><img src="docs/img/SEA802-Z01_2.jpg" width="100" alt="SEA802-Z01 PCB"> | 2×AA, display, ring and button | Opening thresholds and fixed steps, no integral; steady error up to 2 °C | Stock opens the valve 100 % when the battery is flat. Tested on a real head. |
| N-TRV16 | `_TZE204_vjpaih9f`<br>`_TZE284_vjpaih9f` | AVATTO | ZT3L (Telink TLSR8258) | HDSC HC32L136 | <img src="docs/img/AVATTO-N-TRV16_1.png" width="100" alt="N-TRV16"><br><img src="docs/img/AVATTO-N-TRV16_2.jpg" width="100" alt="N-TRV16 PCB"> | 3×AA, display, buttons | Practically on/off (0 / 60 / 65 / 100 %), temperature in 0.5 °C steps | Stock switches off with the valve closed when the battery is flat, without frost protection. Tested on a real head. |
| TRV06 | `_TZE200_hvaxb2tc` | AVATTO | ZT5 (Tuya Z2) | HDSC HC32L130F8UA | <img src="docs/img/AVATTO-TRV06_1.png" width="100" alt="TRV06"><br><img src="docs/img/AVATTO-TRV06_2.jpg" width="100" alt="TRV06 PCB"> | 2×AA, LCD, knob | 25 % steps every 5 min from the error in whole degrees | **No working battery cut-off** in stock (the reading is always full). Stock loses its settings on a battery change; the patch keeps them. The flash image is bound to the chip: never copy one between heads. Tested on a real head. |

The patch fits only the exact stock firmware it was made for; the tool checks this before writing. Details of each
stock firmware and patch (Polish): [docs/pl](docs/pl).

## Settings (Zigbee2MQTT)

| Entity | Default | What it does |
|---|---|---|
| `external_temperature_input` | 0 | Room temperature from another sensor, °C. Valid for 45 min; 0 = head sensor |
| `window_open_external` | OFF | Window open from another sensor: the valve closes |
| `regulator_kp` / `regulator_ti` / `regulator_kd` | 12 / 150 min / 10 | PID gains (Kd works only with the room sensor) |
| `battery_park_position` | 10 % | Valve opening when the battery is flat |
| `battery_type` | alkaline | `alkaline` or `nimh` |
| `battery_cutoff_voltage` | 2.15 V / 3.45 V / 2.00 V | Alkaline cut-off for SEA802-Z01 / N-TRV16 / TRV06 (NiMH has its own), steps of 0.05 V |
| `param_battery_calibration` | 100 % | Scale the voltage to match a multimeter |
| `local_temperature_calibration` | 0 | Head sensor offset (stock setting) |
| `stock_thermostat` | OFF | ON = original regulator of the head |
| `param_*` | | Advanced: valve limits, motor steps, integral band, re-zero interval and more. Each has a description in Zigbee2MQTT |

New read-only values: `position` (valve %), `voltage`, `battery`, `pi_heating_demand`, `control_temperature`,
`regulator_mode`, `motor_moves`, `patch_version`.

## Installation

You need:
- an SWD probe supported by [pyOCD](https://pyocd.io): SEGGER J-Link / Flasher, ST-Link V2 / V3,
  CMSIS-DAP probes (DAPLink, Raspberry Pi Debug Probe) or PEmicro. **Only J-Link (Flasher PRO) has been tested.**
  For J-Link, install the SEGGER J-Link software.
- Python 3 with `pip install pyocd`, and fresh batteries in the head.

1. Open the head and connect three wires from the probe to the test pads on the PCB: **GND**, **CLK** (SWCLK) and
   **DIO / DATA** (SWDIO). The head runs on its own batteries. On the SEA802-Z01 and TRV06 boards the pads are
   labelled CLK, DIO and GND (see the PCB photos).
2. Flash with the tool. The easiest way is the browser UI, which works well enough for everyday use:
   ```
   python tools/sea802_tool.py --web
   ```
   Open the address with the token that the console prints (it listens on 127.0.0.1 only). In the UI you:
   - pick the probe and read the head; the tool backs up the flash and recognises the head and its firmware;
   - set the battery options and the regulator, and see which sectors will be written;
   - flash, watch the live regulator state, download backups or restore one.

   The same from the console:
   ```
   python tools/sea802_tool.py --wait 60           read, check, ask and flash (wake the head with the knob while it connects)
   python tools/sea802_tool.py --restore-stock     remove the patch
   ```
   The tool handles all three heads; its messages are in Polish.
3. Zigbee2MQTT needs an **external converter**. Without it, z2m uses its built-in definition and the new entities
   (parameters, valve %, voltage, room sensor…) do not appear. Copy the converter for your head from `z2m/` to
   `<z2m data>/external_converters/` and restart z2m:
   - `sea802_patched.mjs` for SEA802-Z01,
   - `avatto_patched.mjs` for N-TRV16,
   - `trv06_patched.mjs` for TRV06.

   If `configuration.yaml` has `advanced: enable_external_js: false`, set it to `true`. The device description then
   ends with "patched HC32 firmware v12".
4. Tuya gateway: nothing to do.

Home Assistant examples for the room sensor and the window sensor are in `z2m/`.

## Other heads

There are many Tuya TRVs built the same way (a Tuya Zigbee module plus an HC32 thermostat MCU), sold under different
names. If you have one that is not in the table, send its dump so it can be added:
1. Read the thermostat MCU with `python tools/sea802_tool.py --read-only` (for an HC32L136 add `--target hc32l136`).
   The dump lands in `sea802_backups/`.
2. Open an issue with the head's name, Zigbee ID (e.g. `_TZE200_xxxxxxxx`) and photos of the PCB, and attach the
   dump: the `.bin` and `.json` files from `sea802_backups/` packed in a `.zip` (GitHub does not accept `.bin`
   attachments).

Send only the thermostat MCU (HC32) dump. Never send a dump of the Tuya Zigbee module: it holds your Zigbee network
key.

## Results and tests

On the same room model in an emulator running the real firmware, the RMS error at the head sensor dropped from
0.7–1.5 °C with the stock regulators to below 0.2 °C with the patch. With a room sensor and the D term, the room itself
averaged about 0.2 °C RMS. This is a model, not a measurement.

Building and tests need your own flash dump (`stock/`, `avatto/stock/`, `trv06/stock/`); no firmware images are kept in
this repository. Tests are in `sim/`, `avatto/sim/`, `trv06/sim/`, `common/` and `tools/`.

## License

[MIT](LICENSE)

The repository contains no vendor firmware:
the patch is applied to the firmware already in your head. Saswell, AVATTO, Tuya and HDSC are trademarks of their
owners, used only to name compatible hardware.
