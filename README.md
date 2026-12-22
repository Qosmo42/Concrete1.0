![Logo](admin/eta.png)
# ioBroker.eta

Reads every datapoint of an ETA heating system through the ETAtouch REST API and writes values the boiler marks as writable.

The adapter expects LAN access to be enabled on the ETAtouch display. The default address is `10.10.1.80`, port `8080`.

## Installation

Install the adapter in ioBroker from this repository URL:

```text
https://github.com/jakob-huber/ioBroker.eta
```

Then create an instance and set the boiler address, port, and poll interval.

## Datapoints

Each unique menu variable becomes one state under `eta.0`. The tree follows the ETA menu, sorted into areas first:

| Area | ETA function blocks |
| --- | --- |
| `Kessel` | Kessel, Part.-Absch. (as `Partikelabscheider`) |
| `Pelletslager` | Lager, LagerUm. (as `Lagerumschaltung`) |
| `Puffer` | PufferFlex |
| `Heizkreise` | HK … |
| `Warmwasser` | FWM …, US FWM |
| `System` | Sys (as `System`), Diagnose |

Below the function block come the ETA menu groups and then the values, for example `eta.0.System.System.Aussentemperatur.Aussentemperaturfuehler.Wert` for the outdoor sensor. Umlauts are spelled out, and siblings with the same name get `_2`, `_3` in menu order. A menu group that carries its own value, such as the particle separator state, stores it in `Wert`. Each state keeps its German menu name as the name, the full menu path in the description and the ETA address in `native.uri`.

Values follow the ETA data type:

| ETA variable | ioBroker state |
| --- | --- |
| Option list Aus/Ein, Nein/Ja, Nicht invertiert/Invertiert | `boolean` (`true` = Ein, Ja, Invertiert) |
| Other option lists | `string` with the boiler label |
| Numbers and floats | `number`, scaled, with the boiler unit; durations in seconds |
| Time slots (`Zeitfenster`) | `string` as shown on the boiler, e.g. `06:00 - 22:00 50` |
| Dates | `string` as shown on the boiler, e.g. `12.08.2026 12:31:11` |

`xxx`, `---` and empty text are stored as empty values. Time slots and dates are read-only in ioBroker.

Current faults are stored in `eta.0.errors.count` and `eta.0.errors.text`.

Writes are accepted only after the adapter has read the variable info and the boiler reports the variable as writable. The adapter converts the written value back to the raw boiler unit.

## Changelog

### 0.2.0

- Aus/Ein, Nein/Ja and Nicht invertiert/Invertiert are booleans. Writes accept `true`/`false`.
- Time slots and dates are text instead of `0` and rounded numbers.
- Scaled numbers keep their full precision.
- Variable info is kept on each object, so types are right from the first poll after a restart.

### 0.1.1

- Readings outside the boiler input range no longer log min/max warnings. The input range is still checked on writes. Units come from the reading when the variable info has none.

### 0.1.0

- Readable state tree grouped by area, ETA function block and menu group. States with the old address ids are removed on start.

### 0.0.1

- Initial release
