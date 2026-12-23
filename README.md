# Vento v1 (EcoVent v1) for Home Assistant

Local UDP integration for older Blauberg / Vents Vento Expert units that speak
the EcoVent **v1** protocol (`mobile` … `master` packets on UDP 4000, no device
ID or password). Units on the newer BGCP/v2 protocol belong in
[ecovent_v2](https://github.com/gody01/ecovent_v2).

Based on [ha-flexit-roomie](https://github.com/Banzhee/ha-flexit-roomie) by
Kristoffer Halvarp (MIT, see `LICENSE.flexit-roomie`) and the v1 parameter table
from [pyEcovent](https://github.com/aglehmann/pyEcovent).

## Entities per unit

| Entity | Notes |
|---|---|
| `fan` | on/off, speed 1–3, preset = airflow: `ventilation` (extract), `heat_recovery`, `air_supply` |
| `sensor` humidity | built-in sensor, % RH |
| `sensor` operation mode | normal / night / party |
| `binary_sensor` alarm, filter | `problem` class, on when the unit reports non-zero |
| `switch` boost | write encoding inferred, state read back |
| diagnostics (disabled) | raw timer countdown, humidity / relay / 0–10 V trigger states |

Setting speed and preset in one `fan.turn_on` sends airflow first, then speed.

## Behaviour

- Polls every 30 s; 5 s timeout, 2 retries per poll.
- Up to 2 failed polls in a row keep the last state; the 3rd marks entities unavailable.
- Add **master** units only. A paired slave follows its master, and its direction
  in each mode is set when the pair is configured in the app.

## Not verified yet

- What a non-zero `alarm` / `filter` value looks like (all units reported 0).
- Boost write command and the 3-byte countdown format.

## Install

HACS → custom repository → this repo (Integration), or copy
`custom_components/vento_v1` to `config/custom_components/`. Restart, then
Settings → Devices & services → Add integration → *Vento v1*.

Do not run this and the old YAML `ecovent:` integration against the same unit:
both poll, and the unit only answers one request at a time.

`examples/matlaging.yaml` is a package for a cooking mode (bedrooms supply,
living room extract, restore afterwards).

## Tests

```
pip install pytest-homeassistant-custom-component
pytest tests
```
