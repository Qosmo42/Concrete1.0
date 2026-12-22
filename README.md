# DIY Ceiling Presence Sensor (KiCad 10 + Rust `no_std`)

50 mm circular 4-layer ceiling sensor (**v2.4**, 100% turnkey JLCPCB PCBA with 69 SMD + 3 THT parts) combining **PIR** (`EKMC1601111`), **24 GHz mmWave radar** (`HLK-LD2410C`), **VEML6030** top-view lux sensor, and optional **SCD40/SCD41 (CO₂)** + **SGP41 (VOC/NOx)** air quality sensors. Powered from a **24 V DC bus** via a removable 4-pin vertical **`Phoenix Contact MCV 1,5/ 4-G-3,5`** header (`C480549`, mating with twin push-in pass-through plug `TFMC 1,5/ 4-ST-3,5`) **or directly from 5 V USB-C (`J3` + `USBLC6-2SC6` ESD)** with automatic Schottky diode OR-ing (`D4`/`D5`) and native **ESP32-C6 USB-Serial/JTAG** flashing & debugging. All components (including `ESP32-C6-MINI-1` at `Rmax = 24.88 mm < 25.00 mm`) fit strictly inside the `Ø 50.0 mm` circular PCB with `0.000000 mm³` 3D enclosure interference.

## Quick Links (1-Click Review)

| What | Direct Link |
| :--- | :--- |
| **Schematic (Zoomed Blocks)** | [1. Power & DC-DC](#1-power--dc-dc-24v--5v--33v) · [2. MCU & Debug](#2-mcu-esp32-c6--debug) · [3. Sensors & Air Quality](#3-sensors-pir--radar--lux--co2--voc) |
| **Schematic PDF (Vector)** | [loxone-presence-sensor-schematic.pdf](hardware/loxone-presence-sensor-schematic.pdf) |
| **Interactive Browser Viewer** | [Open in KiCanvas](https://kicanvas.org/?github=https://github.com/vyzirac-cz/ceiling-presence-sensor) *(works on Public repos)* |
| **PCB 3D Renders** | [Top (Room-Facing)](#pcb-top--bottom-ø-500-mm-4-layer) · [Bottom (Ceiling-Facing)](#pcb-top--bottom-ø-500-mm-4-layer) |
| **JLCPCB Order Pack** | [Gerbers + Drill ZIP](hardware/jlcpcb/loxone-presence-sensor-gerbers.zip) · [BOM CSV](hardware/jlcpcb/bom_jlcpcb.csv) · [CPL CSV](hardware/jlcpcb/cpl_jlcpcb.csv) |
| **3D CAD (FreeCAD Enclosure)** | [loxone-presence-sensor.step](hardware/step/loxone-presence-sensor.step) |
| **EMC & PI Audit** | [EMC & Power-Integrity Audit Summary](#emc--power-integrity-audit-summary) (`0` `In1.Cu` cuts, `0` electrical DRC errors, `0` back-feed paths) |
| **ERC / DRC Reports** | [ERC Report (0 errors)](hardware/erc_report.rpt) · [DRC Report (0 electrical errors)](hardware/drc_report.rpt) |
| **Rust `no_std` Firmware** | [main.rs](firmware/src/main.rs) · [fusion.rs](firmware/src/fusion.rs) · [ld2410.rs](firmware/src/ld2410.rs) · [veml7700.rs](firmware/src/veml7700.rs) · [air_quality.rs](firmware/src/air_quality.rs) · [ota.rs](firmware/src/ota.rs) · [loxone_udp.rs](firmware/src/loxone_udp.rs) |

---

## PCB Top & Bottom (`Ø 50.0 mm`, 4-Layer)

| Top — Room-Facing (`U4` PIR + Thermal Slot, `U5` 24GHz Radar, `U6` Lux, `U7` CO₂, `U8` VOC) | Bottom — Ceiling-Facing (`U3` ESP32-C6 + RF Keepout, `J3` USB-C, `U1` EMC Buck, `U2` LDO, `J1` 24V Header) |
| :---: | :---: |
| ![PCB Top](hardware/renders/pcb_top.png) | ![PCB Bottom](hardware/renders/pcb_bottom.png) |

---

## Schematic Review (Zoomed Per Block)

### 1. Power & DC-DC (`24V → 5V → +3V3 / +3V3_SENS / +5V_RADAR`)
- `J1`: 4-pin vertical **`Phoenix Contact MCV 1,5/ 4-G-3,5`** (`1843622`, `3.5 mm` pitch, `8 A`) mating with twin push-in pass-through plug **`TFMC 1,5/ 4-ST-3,5`** (`1772634`, 8 push-in slots for incoming/outgoing `+24V`, `GND`, `TREE+`, `TREE-`; unplugging sensor keeps bus intact).
- Protection: `F1` (`300 mA / 60 V` 1812 PTC `mSMD030-60V`) → `D1` (`SS310` 100 V / 3 A) → `D2` (`SMBJ28A` TVS, `45.4 V` clamp) → `FB1` (`600 Ω @ 100 MHz`) + `2× 4.7 µF / 100 nF` 50 V X7R.
- Main rails & **Dual-Power Schottky OR-ing (`24 V Bus` OR `5 V USB-C`)**:
  - Buck `U1` (`LMR36510ADDA`, `400 kHz`, `22 µH`, `R2 = 100 kΩ / R3 = 23.2 kΩ` → `5.31 V` before `D5`) → **`D5` (`SS34`)** → `+5V` (`~4.9–5.0 V`) with **`C25` (`22 µF` 0805)** post-OR-ing bulk reservoir (eliminates `+5V` droop when switching on `+5V_RADAR`).
  - USB-C `J3` (`TYPE-C-31-M-12`, `R14`/`R15` `5.1 kΩ` `CC1`/`CC2`, **`U11` `USBLC6-2SC6`** ESD array, `C24` `100 nF`) → **`D4` (`SS34`)** → `+5V`. Both sources can be connected simultaneously with zero back-feed.
  - MCU LDO `U2` (`TLV75533PDBV`, `+3V3` always-on for `ESP32-C6`).
- **Hard-resettable sensor rails (anti-back-powering):**
  - `+3V3_SENS` via dedicated LDO `U9` (`TLV75533PDBV`, built-in active output discharge, enabled by `GPIO20` `SENS_3V3_EN` with `R8` `100 kΩ` pull-down) powering `U4` (PIR), `U6` (Lux), `U7` (CO₂), `U8` (VOC). I2C pull-ups `R5`/`R6` (`4.7 kΩ`) are tied to `+3V3_SENS` (not `+3V3`) so I2C cannot parasitically back-power unpowered sensors.
  - `+5V_RADAR` via high-side P-MOSFET `Q1` (`AO3401A` with `C29` `100 nF` Gate–Source soft-start) + N-MOSFET driver `Q2` (`2N7002`, enabled by `GPIO21` `RADAR_5V_EN` with `R9`/`R10` `100 kΩ`), `R11` (`10 kΩ`) fast bleed resistor, and `R12` (`1 kΩ`) series current-limiting resistor on `UART1_TX` to prevent UART back-powering into `U5`.
- EMC loops locked on `B.Cu` (`0` vias): `SW` = `5.37 mm` (`1.0 mm` wide), `BOOT` = `1.72 mm`, `FB` = `10.84 mm` over an uncut `In1.Cu` GND plane (`0` signal traces).

![Power and DC-DC Schematic](hardware/renders/review_01_power_dcdc.png)

### 2. MCU (`ESP32-C6-MINI-1-N4`, `4 MB` Flash / `512 KB` HP SRAM) & USB-C Debug
- **USB-C 2.0 16-pin (`J3` `TYPE-C-31-M-12`, LCSC `C165948`):** single cable provides **5 V bench power** (runs the whole board + radar + sensors immediately on a desk) AND **native ESP32-C6 USB-Serial/JTAG** flashing & RTT/JTAG debugging on `GPIO12` (`USB_D-`) / `GPIO13` (`USB_D+`), plus `R14`/`R15` (`5.1 kΩ`) `CC1`/`CC2` pull-downs (works with both USB-A→C and USB-C→C cables) and tactile `SW1` (`BOOT`).
- **External Silicon HW Watchdog & `2.93 V` Brown-Out Supervisor `U10` (`TPS3823-33DBVR`, `1.6 s` timeout):** driven by `GPIO19` (`WDT_WDI`), connected via `R13` (`1 kΩ`) and physical jumper **`J2` (`WDT_EN`)** to `EN`. Remove `J2` shunt to physically isolate `/RESET` during JTAG debugging; during ROM boot/flashing `GPIO19` stays Hi-Z so `TPS3823` auto-pauses.
- Strapping pins: **`R16` (`10 kΩ`) pull-up on `GPIO8`** (guarantees deterministic `SW1` `GPIO9=LOW` Download Boot per Espressif guidelines); `R4/C13` (`10 kΩ / 1 µF`) RC reset on `EN`; `R5/R6` (`4.7 kΩ`) I2C pull-ups on `+3V3_SENS`; `D3` diagnostic LED on `GPIO18`.

![MCU and Debug Schematic](hardware/renders/review_02_mcu_debug.png)

### 3. Sensors (PIR + 24GHz Radar + Lux + Optional CO₂ / VOC)
- Shared I2C bus (`GPIO0` SDA / `GPIO1` SCL): **top-view `VEML6030`** (`0x10`, `ADDR=GND`, `2×2×0.87 mm`, register-compatible with `VEML7700`) + optional **`SCD41`** CO₂ (`0x62`, local `C26` `10 µF` + `C18` `100 nF` for `205 mA` IR pulse) + optional **`SGP41`** VOC/NOx (`0x59`, `R17` `10 Ω` + `C19` `100 nF` VDD RC filter, `C27` `1 µF` VDDH, pin `4` tied to `GND`).
- `U4` (`EKMC1601111` PIR, standard `Ø 9.5 mm` white lens / `Ø 11 mm` base) on `GPIO2` (sole `0→1` trigger, thermally isolated by milled PCB slot and filtered by dedicated `R18 = 100 Ω` + `C28 = 22 µF` + `C14 = 100 nF` RC filter against `205 mA` `SCD41` pulses).
- `U5` (`HLK-LD2410C` 24GHz mmWave) on `UART1` (`GPIO6/7`, `256000` baud) + backup `GPIO3`.

![Sensors and Air Quality Schematic](hardware/renders/review_03_sensors_aq.png)

<details>
<summary>Full A3 Schematic Overview (click to expand)</summary>

![Full Schematic](hardware/renders/schematic_preview.png)

</details>

---

## Pinout & I2C Map

| Signal / Bus | ESP32-C6 Pin | Destination | Notes |
| :--- | :--- | :--- | :--- |
| `I2C_SDA` / `I2C_SCL` | `GPIO0` / `GPIO1` | `U6` (`0x10`), `U7` (`0x62`), `U8` (`0x59`) | `4.7 kΩ` pull-ups to `+3V3_SENS` (zero back-powering) |
| `PIR_OUT` | `GPIO2` | `U4` (`EKMC1601111` pin 2) | Rising-edge wake / `0→1` trigger (on `+3V3_SENS`) |
| `RADAR_OUT` | `GPIO3` | `U5` (`HLK-LD2410C` pin 3) | Binary presence backup (on `+5V_RADAR`) |
| `UART1_TX` / `UART1_RX` | `GPIO6` / `GPIO7` | `U5` (`HLK-LD2410C` RXD via `R12` `1 kΩ` / TXD) | `256000` baud binary telemetry |
| `USB_D-` / `USB_D+` | `GPIO12` / `GPIO13` | `J3` USB-C (`A7/B7`, `A6/B6`) | Native USB-Serial/JTAG flashing & debugging (`ΔL = 9.15 mm`) |
| `BOOT` / `RESET` | `GPIO9` / `EN` | `SW1` (`BOOT`), `R4/C13` (`EN`) | `10 kΩ` + `1 µF` RC reset (USB-JTAG auto-reset supported) |
| `STATUS_LED` | `GPIO18` | `R7` (`1 kΩ`) → `D3` | Off during normal run |
| `WDT_WDI` | `GPIO19` | `U10` (`TPS3823-33DBVR` WDI) → `R13` (`1 kΩ`) → `J2` → `EN` | Toggle every `400 ms`; remove `J2` shunt to isolate for debug |
| `SENS_3V3_EN` | `GPIO20` | `U9` (`EN`) + `R8` (`100 kΩ` PD) | Switches `+3V3_SENS` (`U4/U6/U7/U8` + I2C pull-ups) |
| `RADAR_5V_EN` | `GPIO21` | `Q2` (`G`) → `Q1` (`AO3401A`) | Switches `+5V_RADAR` (`U5`, `R11` `10 kΩ` bleed) |
| `J1` (24V Bus Header) | Pin 1–4 | `1: +24V (OR)`, `2: GND (OR-BI)`, `3: Data+ (ZE, NC)`, `4: Data- (ZE-BI, NC)` | Mates with 2×4 pass-through clamp |

### Debug Test Points (`TP1–TP10`, `B.Cu` `1.0 mm` SMD Probe Pads, DNP)

| Pad | Net | Purpose |
| :-: | :--- | :--- |
| `TP1` | `GND` | Reference ground clip / probe point |
| `TP2` | `+5V` | Post-OR-ing main 5 V rail (`D4`/`D5` output: Buck `~5.0 V` or USB-C `~4.7 V`) |
| `TP3` | `+3V3` | Always-on MCU rail (`U2` output, `3.30 V`) |
| `TP4` | `+3V3_SENS` | Switched sensor rail (`U9` output — verifies `GPIO20` enable & active discharge) |
| `TP5` | `+5V_RADAR` | Switched 24 GHz radar rail (`Q1` drain — verifies `GPIO21` & `R11` bleed) |
| `TP6` / `TP7` | `I2C_SDA` / `I2C_SCL` | I²C bus (`VEML6030` `0x10`, `SCD41` `0x62`, `SGP41` `0x59`) for logic analyzer |
| `TP8` | `PIR_OUT` | `EKMC1601111` PIR trigger pulse (`GPIO2`) |
| `TP9` / `TP10` | `UART1_TX` / `UART1_RX` | `HLK-LD2410C` `256000` baud radar UART telemetry |

---

## EMC & Power-Integrity Audit Summary

Verified via independent 2nd-agent PCB copper geometry audit + `kicad-mcp-pro` PDN/IR-drop analysis (`check_power_integrity`) and KiCad 10 ERC/DRC:

| Check | Result | Measured Value |
| :--- | :---: | :--- |
| **In1.Cu GND Reference Plane** | PASS | `0` signal traces cutting `In1.Cu` (`In1.Cu` locked as power-only in Specctra DSN) |
| **GND Stitching & Faraday Perimeter** | PASS | Continuous `In1.Cu` GND plane + 11 perimeter stitching vias (`r = 23.2 mm`) + 4 grounded USB-C shield legs |
| **Buck Hot Loops (`LMR36510ADDA`)** | PASS | `SW` = `7.98 mm` (`1.0 mm` wide, `0` vias), `BOOT` = `1.72 mm` (`0` vias), `FB` = `12.05 mm` (`0` vias), high-di/dt `VIN` loop 100% `B.Cu` |
| **ESP32-C6 4-Layer RF Keepout** | PASS | `100%` clean (`0.000000 mm²` copper intrusion across all 4 layers) |
| **M2.5 Screw Head & THT/SMD Clearances** | PASS | `B.Cu` min `2.67 mm` (`R11` `4.18 mm`, `SW1` `6.61 mm`, `D2` `4.45 mm`); `U5.1 ↔ L1` `0.85 mm`; `J3.SH ↔ U6` `2.26 mm`; `J3` max corner `R = 24.47 mm` |
| **USB-C Power OR-ing & ESD** | PASS | `U11` (`USBLC6-2SC6`) inline ESD; `D4`/`D5` (`SS34`) zero back-feed; `C25` `22 µF` post-OR-ing bulk; `R14`/`R15` `5.1 kΩ` CC |
| **PIR Thermal Slot Edge Clearance** | PASS | `0` `copper_edge_clearance` & `0` `items_not_allowed` violations (4-layer `0.40 mm` keepout around milled slot) |
| **Parasitic Back-Powering Audit** | PASS | `0` paths: I2C pull-ups (`R5`/`R6`) on `+3V3_SENS`, `U9` active discharge, `R11` `10 kΩ` bleed + `R12` `1 kΩ` on `UART1_TX` |
| **ERC / DRC / Routing** | PASS | `0` ERC errors/warnings; `0` electrical DRC errors (`0` unconnected, `0` shorts, `0` clearances, `0` `via_dangling`, `0` `pth_inside_courtyard`); Freerouting score `1000.00` |

> **Scope note:** This audit covers deterministic 4-layer copper geometry, return-path integrity, RF keepout verification, parasitic back-powering analysis, and DC PDN IR drop. Full-wave 3D radiated EM chamber simulation (e.g., CISPR 32 / EN 55032) and transient SPICE ripple simulation require external solvers (`ngspice` / 3D EM) not installed on this host.

---

## Complete Bill of Materials (BOM — 69 SMD JLCPCB Standard PCBA Both Sides, No-Clean + 3 Manual THT)

| Designator | Value / Part | Package | MPN | LCSC | Qty | Assembly |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- |
| `U3` | `ESP32-C6-MINI-1` | Module (PCB Ant.) | `ESP32-C6-MINI-1-N4` | `C5736265` | 1 | JLCPCB PCBA |
| `U1` | `LMR36510ADDA` | HTSOP-8-EP | `LMR36510ADDAR` | `C1858393` | 1 | JLCPCB PCBA |
| `U2,U9` | `TLV75533PDBV` | SOT-23-5 | `TLV75533PDBVR` | `C404027` | 2 | JLCPCB PCBA |
| `U10` | `TPS3823-33DBVR` (HW WDT) | SOT-23-5 | `TPS3823-33DBVR` | `C7719` | 1 | JLCPCB PCBA |
| `Q1` | `AO3401A` (P-MOSFET) | SOT-23 | `AO3401A` | `C15127` | 1 | JLCPCB PCBA |
| `Q2` | `2N7002` (N-MOSFET) | SOT-23 | `2N7002` | `C8545` | 1 | JLCPCB PCBA |
| `U11` | `USBLC6-2SC6` (USB ESD) | SOT-23-6 | `USBLC6-2SC6` | `C7519` | 1 | JLCPCB PCBA |
| `U6` | `VEML6030` (Top-View Lux) | OPLGA-6 2×2 | `VEML6030` | `C132182` | 1 | JLCPCB PCBA |
| `U7` | `SCD40-D-R2` *(opt., 400–2000 ppm)* | LGA-20 10.1×10.1 | `SCD40-D-R2` | `C3659421` | 1 | Optional PCBA / DNP |
| `U8` | `SGP41-D-R4` *(opt.)* | DFN-6 2.44×2.44 | `SGP41-D-R4` | `C3659325` | 1 | Optional PCBA / DNP |
| `F1` | `300 mA / 60 V` PTC | 1812 | `mSMD030-60V` | `C70109` | 1 | JLCPCB PCBA |
| `D1` | `SS310` (100V/3A Schottky) | SMA | `SS310` | `C85658` | 1 | JLCPCB PCBA |
| `D4,D5` | `SS34` (40V/3A Schottky) | SMA | `SS34` | `C8678` | 2 | JLCPCB PCBA |
| `D2` | `SMBJ28A` (28V TVS) | SMB | `SMBJ28A` | `C113997` | 1 | JLCPCB PCBA |
| `FB1` | `600 Ω @ 100 MHz` | 0805 | `PZ2012U601-2R0TF` | `C1017` | 1 | JLCPCB PCBA |
| `L1` | `22 µH` (2.3A) | 6.3×6.3 mm | `SWPA6045S220MT` | `C83454` | 1 | JLCPCB PCBA |
| `J3` | `USB-C 2.0 16-pin` | SMD+THT Shield | `TYPE-C-31-M-12` | `C165948` | 1 | JLCPCB PCBA |
| `J2` | `WDT_EN` 2-pin Jumper | 2.54 mm SMD | `HX PZ2.54-1x2P TP-YQ` | `C41417359` | 1 | JLCPCB PCBA |
| `SW1` | `BOOT_BTN` | SMD Tactile | `TS-1187A-B-A-B` | `C318884` | 1 | JLCPCB PCBA |
| `D3` | Green LED | 0603 | `KT-0603G` | `C12624` | 1 | JLCPCB PCBA |
| `C1,C2` | `4.7 µF / 50 V` X7R | 1206 | `CL31B475KBHNNNE` | `C29823` | 2 | JLCPCB PCBA |
| `C6,C7,C25,C28` | `22 µF / 16 V` X5R | 0805 | `CL21A226MAQNNNE` | `C45783` | 4 | JLCPCB PCBA |
| `C9,C11,C15,C21,C26` | `10 µF / 16 V` | 0805 | `CL21A106KAYNNNE` | `C15850` | 5 | JLCPCB PCBA |
| `C4,C8,C13,C20,C27` | `1 µF / 16 V` | 0603 | `CL10A105KB8NNNC` | `C15849` | 5 | JLCPCB PCBA |
| `C3,C5,C10,C12,C14,C16–C19,C22–C24,C29` | `100 nF / 50 V` X7R | 0603 | `CL10B104KB8NNNC` | `C14663` | 13 | JLCPCB PCBA |
| `R1,R2,R8–R10` | `100 kΩ` 1% | 0603 | `0603WAF1003T5E` | `C25803` | 5 | JLCPCB PCBA |
| `R3` | `23.2 kΩ` 1% | 0603 | `0603WAF2322T5E` | `C23346` | 1 | JLCPCB PCBA |
| `R14,R15` | `5.1 kΩ` 1% (USB-C CC) | 0603 | `0603WAF5101T5E` | `C23186` | 2 | JLCPCB PCBA |
| `R4,R11,R16` | `10 kΩ` | 0603 | `0603WAF1002T5E` | `C25804` | 3 | JLCPCB PCBA |
| `R5,R6` | `4.7 kΩ` | 0603 | `0603WAF4701T5E` | `C23162` | 2 | JLCPCB PCBA |
| `R7,R12,R13` | `1 kΩ` | 0603 | `0603WAF1001T5E` | `C21190` | 3 | JLCPCB PCBA |
| `R17` | `10 Ω` (SGP41 RC) | 0603 | `0603WAF100JT5E` | `C22859` | 1 | JLCPCB PCBA |
| `R18` | `100 Ω` (PIR RC) | 0603 | `0603WAF1000T5E` | `C22775` | 1 | JLCPCB PCBA |
| **`J1`** | **4-pin 3.5mm Header (+ TFMC 1,5/4-ST-3,5 plug)** | **THT 3.5mm** | **`MCV 1,5/ 4-G-3,5`** | `Phoenix 1843622` | **1** | **Manual THT** |
| **`U4`** | **PIR Sensor (Std. Ø9.5mm Lens)** | **THT Ø11mm** | **`EKMC1601111`** | `C2684441` / `TME` | **1** | **Manual THT** |
| **`U5`** | **24GHz mmWave Radar** | **5-pin 2.54mm** | **`HLK-LD2410C`** | `C5377586` | **1** | **Manual THT** |

---

## Review Checklist

- [ ] Verify `J1` pin order (`+24V`, `GND`, `Data+`, `Data-`) matches your removable 2×4 push-in clamp
- [ ] Verify `24 V → 5 V → 3.3 V` power protection, `D4`/`D5` USB-C OR-ing, & feedback divider (`100 kΩ / 23.2 kΩ = 5.31 V` before `D5` → `~5.0 V`)
- [ ] Verify `ESP32-C6` antenna keepout and `J3` USB-C orientation (mouth flush at top edge)
- [ ] Decide which rooms populate optional `U7` (`SCD41` CO₂) and `U8` (`SGP41` VOC/NOx)
- [ ] Approve Gerbers + BOM + CPL for JLCPCB 4-layer order

---

## Firmware Architecture & Quick Start (Rust `no_std` + Embassy)

Runs 7 cooperative async Embassy tasks on the single RISC-V core with **All-Task ALIVE Supervision** driving an **External Silicon HW Watchdog (`U10` `TPS3823-33DBVR`)**:
1. **External Silicon HW Watchdog + All-Task ALIVE Supervision:** all 5 application tasks (`wifi`, `pir`, `radar`, `i2c`, `fusion`) set their bit in `ALIVE_BITS` (`0x1F`) every `≤ 3 s`. `watchdog_task` toggles `GPIO19` (`WDT_WDI`) every `400 ms` only while all 5 tasks pass each `4.8 s` window — if any task stalls, toggling stops and `TPS3823` asserts a `200 ms` hard reset on `EN` within `1.6 s` (plus `2.93 V` brown-out protection).
2. **Physical Debug Jumper (`J2` `WDT_EN`):** remove the 2.54 mm shunt to physically disconnect `TPS3823 /RESET` from `EN` for JTAG debugging; during USB-JTAG flashing `GPIO19` stays Hi-Z so `TPS3823` auto-pauses.
3. **Sensor-Rail Power-Cycle Watchdog (`watchdog_task`):**
   - Pulls `GPIO20` (`SENS_3V3_EN`) `Low` for `250 ms` (`U9` active discharge) after `3` consecutive I2C errors, then re-initializes `VEML7700` + optional `SCD41`/`SGP41`.
   - Pulls `GPIO21` (`RADAR_5V_EN`) `Low` for `300 ms` (`R11` `10 kΩ` bleed) if `HLK-LD2410C` UART1 goes silent for `> 10 s`.
4. **Secure Boot V2 + Authenticated PC-Push Wi-Fi OTA (`ota.rs`, TCP `:8080`):**
   - Challenge-response authentication using a fresh **32-byte hardware TRNG nonce** + constant-time **HMAC-SHA256** (`OTA_PSK`) verified *before* any flash erase (plus `5 s` rate-limit backoff on failed auth), full-stream **SHA-256** integrity check, and **ECDSA-P256 Secure Boot V2** verification by the bootloader on reboot.
   - Automatic **anti-brick rollback**: `watchdog_task` confirms `otadata` as `Valid` only after `~30 s` (`6` healthy ALIVE windows); any crash triggers `U10` (`TPS3823`) reset → automatic rollback to the previous slot.
   - Push from your PC: `OTA_PSK="YourSecret" ./scripts/sign_and_flash.sh ota <sensor_ip>` (see [partitions.csv](firmware/partitions.csv) and [sign_and_flash.sh](firmware/scripts/sign_and_flash.sh)).

```bash
cd firmware
WIFI_SSID="YourSSID" WIFI_PASSWORD="YourPassword" OTA_PSK="YourOtaSecret" ROOM_ID="obyvak" cargo run --release
```
- Target: `riscv32imac-unknown-none-elf` (`esp-hal` + `embassy`, `PowerSaveMode::None`)
- UDP telemetry on port `7000`: `<room_id>_p=<0|1>;<room_id>_l=<lux>` (+ optional `;<room_id>_co2=<ppm>;<room_id>_voc=<raw>`, `40 ms` edge duplicate + `20 s` heartbeat)
