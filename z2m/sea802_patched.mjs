// Zigbee2MQTT external converter: Saswell SEA802-Z01 with the patched HC32 firmware (PI regulator).
//
// Copy to  <z2m data>/external_converters/sea802_patched.mjs  and restart Zigbee2MQTT.
// If configuration.yaml has  advanced: { enable_external_js: false }  (new installations write it), set it to true.
//
// Stock functions use the same converters as the built-in "SEA801-Zigbee/SEA802-Zigbee" definition.
// The patched firmware adds the DPs below. A head with stock firmware that matches the fingerprint keeps
// working; its extra entities just stay empty.
//
//   DP   3  heating / running_state   bool   (handled by the stock legacy converter)
//   DP 131  position                  %      valve opening commanded by the regulator
//   DP 132  voltage                   mV     battery voltage (measured with the motor at rest)
//   DP 133  pi_heating_demand         %      PI output before the valve-curve mapping
//   DP 134  regulator_mode            enum
//   DP 135  motor_moves                      valve moves since the last MCU reset
//   DP 136  external_temperature_input  0.1 C  writable; room-sensor temperature, 0 = do not use
//   DP 137  regulator_kp              writable, 1..50   (permille of valve per 0.1 C error)
//   DP 138  regulator_ti              writable, 10..600 min
//   DP 147  regulator_kd              writable, 0..50, derivative term with the room sensor (0 = off, default 10)
//   DP 139  battery_park_position     writable, 0..100 % in 10 % steps, valve position used at critical battery
//   DP 140  battery                   %      remaining capacity above the cut-off (0 % = valve parks; full: alkaline
//                                            3.00 V, NiMH 2.78 V; with default cut-offs the same scale as before)
//   DP 141  control_temperature       0.1 C  temperature the regulator is using right now
//   DP 142  battery_type              writable, alkaline | nimh (cell type: % curve and park thresholds)
//   DP 143  battery_cutoff_voltage    writable, 2.00..2.60 V in 0.05 V steps (sum of 2 cells at rest);
//                                     cut-off of the selected battery_type, each type keeps its own value
//   DP 102  local_temperature (stock)   with a room sensor in use (DP 136) the thermostat shows that value and the head's own
//                                     reading goes to head_temperature (device option thermostat_room_temperature, default true)
//   DP 145  window_open_external      writable ON/OFF, window open from another sensor -> valve closed (frost protection
//                                     still works); ON is sent as minutes (device option window_open_timeout, default 180),
//                                     after that the head heats again even without OFF
//   DP 148/149  param_*, parameters, patch_version   every other regulator parameter (see PARAMS below)
//               stock_thermostat (DP 148 index 25), ON = original regulator of the head
//
// Version 12. Patch and converter share one version number on every head (SEA802-Z01, AVATTO N-TRV16, AVATTO TRV06):
// same regulator core, parameter numbers and regulator modes. patch_version (DP 148 header) must read 12; an older
// patch used other parameter numbers, so update the head and this file together.

import * as fz from "zigbee-herdsman-converters/converters/fromZigbee";
import * as exposes from "zigbee-herdsman-converters/lib/exposes";
import * as legacy from "zigbee-herdsman-converters/lib/legacy";
import * as tuya from "zigbee-herdsman-converters/lib/tuya";

const PATCH_VERSION = 12;   // firmware patch this converter belongs to (DP 148 header)

// DP value decoded here: tuya.getDataValue is not exported by every zigbee-herdsman-converters version
// ("tuya.getDataValue is not a function" -> parameters and patch DPs stayed empty)
const dpValueOf = (dpValue) => {
    const d = dpValue.data;
    switch (dpValue.datatype) {
        case 1:                                                         // bool
            return d[0] === 1;
        case 2:                                                         // value, big-endian int32
        case 5: {                                                       // bitmap
            let v = 0;
            for (let i = 0; i < d.length; i++) v = (v << 8) | d[i];
            return v;
        }
        case 3:                                                         // string
            return String.fromCharCode(...d);
        case 4:                                                         // enum
            return d[0];
        default:                                                        // raw
            return d;
    }
};
const e = exposes.presets;
const ea = exposes.access;

// Manufacturer names of the patched heads (Z2M -> device -> About -> "Manufacturer name").
const PATCHED_MANUFACTURERS = ["_TZE200_c88teujp"];

// regulator_mode (DP 134): the same list on every patched head (shared core, common/trv_core.h)
const REGULATOR_MODES = ["pi", "off", "frost_protection", "window_open", "on_full", "special", "not_adapted", "battery_park",
    "pi_external", "window_external", "stock", "sensor_error", "anti_scaling"];

const DP = {position: 131, voltage: 132, demand: 133, mode: 134, moves: 135, ext: 136, kp: 137, ti: 138, park: 139, battery: 140, tctrl: 141, btype: 142, cut: 143,
    window: 145, kd: 147};
const WINDOW_TIMEOUT_DEFAULT = 180; // min
const BATTERY_TYPES = ["alkaline", "nimh"];
const DP_LOCAL_TEMP = 102; // stock: head sensor (calibrated), 0.1 C

// Every regulator parameter: DP 148 write = (index << 16) | value, answered with the value applied; DP 149 read =
// index (answer on DP 148), 255 = all (a few per report cycle, header first: version << 8 | count), 0x100 + index =
// back to the firmware default, 0x1FF = all of them. One index table for every patched head (shared core,
// patch v12 on SEA802-Z01, AVATTO N-TRV16 and AVATTO TRV06). Parameters with their own DP are not in this list.
// [key, index, scale (raw -> shown), unit, raw min, raw max, shown step, description]
const PARAMS = [
    ["param_open_offset", 2, 0.1, "%", 0, 500, 0.1, "Smallest opening the PI uses when it asks for any heat (default 3 %)"],
    ["param_max_position", 3, 0.1, "%", 100, 1000, 0.1, "Largest opening the PI uses (default 100 %)"],
    ["param_close_below", 4, 0.1, "%", 0, 200, 0.1, "PI output below this closes the valve, twice this opens it again (default 2 %)"],
    ["param_integral_deadband", 5, 0.1, "°C", 0, 10, 0.1, "Integrator frozen while the error is at most this (default 0.1 °C)"],
    ["param_min_step", 6, 0.1, "%", 10, 300, 0.1, "Smallest valve move (default 2 %)"],
    ["param_min_interval", 7, 1, "s", 60, 3600, 1, "Minimum time between small moves (default 300 s)"],
    ["param_big_step", 8, 0.1, "%", 50, 1000, 0.1, "An opening by at least this much moves at once (default 10 %)"],
    ["param_integral_start", 9, 0.1, "%", 0, 1000, 0.1, "Integrator value after an MCU reset (default 20 %)"],
    ["param_head_compensation", 10, 0.1, "°C", -50, 50, 0.1, "Head sensor correction at full opening, head sensor mode only (default 0)"],
    ["param_boost_error", 11, 0.1, "°C", 1, 20, 0.1, "Dead-zone search: error threshold (default 0.3 °C)"],
    ["param_boost_step", 12, 0.1, "%", 0, 200, 0.1, "Dead-zone search step, 0 = off (default 0)"],
    ["param_boost_period", 13, 1, "s", 60, 3600, 1, "Dead-zone search period (default 600 s)"],
    ["param_battery_exit_alkaline", 15, 0.001, "V", 2100, 3000, 0.01, "Alkaline: leave battery park from this voltage at rest, at least cut-off + 0.15 V (default 2.30 V)"],
    ["param_external_timeout", 16, 1 / 60, "min", 300, 14400, 1, "external_temperature_input is used this long after the last update (default 45 min)"],
    ["param_report_interval", 17, 1, "min", 30, 1440, 1, "All reports are sent again every (default 360 min)"],
    ["param_integral_band", 18, 0.1, "°C", 0, 50, 0.1, "Integrate only while the error is at most this, 0 = always (default 1.0 °C)"],
    ["param_battery_exit_nimh", 21, 0.001, "V", 2400, 2900, 0.01, "NiMH: leave battery park from this voltage at rest, at least cut-off + 0.15 V (default 2.60 V)"],
    ["param_derivative_sample", 24, 1, "s", 120, 1800, 1, "Sampling period of the derivative term (default 600 s)"],
    ["param_rezero_interval", 26, 1, "h", 0, 168, 1, "Close to the end stop at least this often, 0 = never (default 24 h)"],
    ["param_battery_calibration", 28, 0.1, "%", 800, 1300, 0.1, "Battery voltage scale: set to multimeter / reported x 100 % (default 100 %)"],
];
// stock_thermostat ON = the original Saswell regulator again (still in flash, only skipped); battery
// park (cut-off, park position), window_open_external and all reports stay those of the patch. Not in PARAMS: ON/OFF.
const STOCK_INDEX = 25;
const DP_PARAM = 148;
const DP_PARAM_READ = 149;
const PARAM_BY_KEY = Object.fromEntries(PARAMS.map((p) => [p[0], p]));
const PARAM_BY_INDEX = Object.fromEntries(PARAMS.map((p) => [p[1], p]));
const decimals = (scale) => (scale >= 1 ? 0 : scale >= 0.1 ? 1 : scale >= 0.01 ? 2 : 3);
const scaled = (p, raw) => Number.parseFloat((raw * p[2]).toFixed(decimals(p[2])));
const paramFromDp = (v) => {
    const i = (v >>> 16) & 0xff;
    let raw = v & 0xffff;
    if (i === 0xff) return {patch_version: raw >> 8};
    if (i === STOCK_INDEX) return {stock_thermostat: raw ? "ON" : "OFF"};
    const p = PARAM_BY_INDEX[i];
    if (!p) return {};
    if (p[4] < 0 && raw >= 0x8000) raw -= 0x10000;
    return {[p[0]]: scaled(p, raw)};
};
const paramExposes = () => [
    ...PARAMS.map((p) =>
        e
            .numeric(p[0], ea.ALL)
            .withUnit(p[3])
            .withValueMin(scaled(p, p[4]))
            .withValueMax(scaled(p, p[5]))
            .withValueStep(p[6])
            .withDescription(`${p[7]}. Send "default" to go back to the firmware default.`)
            .withCategory("config"),
    ),
    e
        .binary("stock_thermostat", ea.ALL, "ON", "OFF")
        .withDescription(
            "ON: the original regulator of the head (stock algorithm) instead of the PI. Battery cut-off, battery park position, " +
                "window_open_external and the reports (position, regulator_mode = stock) keep working. OFF: PI (default)",
        )
        .withCategory("config"),
    e
        .enum("parameters", ea.SET, ["read", "defaults"])
        .withDescription("read: read every parameter again (a few minutes); defaults: every param_* back to the firmware default")
        .withCategory("config"),
    e.numeric("patch_version", ea.STATE).withDescription("Version of the patched MCU firmware (sent with the parameters)").withCategory("diagnostic"),
];
const tzParams = {
    key: [...PARAMS.map((p) => p[0]), "parameters", "stock_thermostat"],
    convertSet: async (entity, key, value, meta) => {
        if (key === "stock_thermostat") {
            const v = typeof value === "boolean" ? value : String(value).toUpperCase() === "ON";
            if (!v && !["OFF", "FALSE", "0"].includes(String(value).toUpperCase())) throw new Error("stock_thermostat: ON or OFF");
            await tuya.sendDataPointValue(entity, DP_PARAM, (STOCK_INDEX << 16) | (v ? 1 : 0));
            return {state: {stock_thermostat: v ? "ON" : "OFF"}};
        }
        if (key === "parameters") {
            const v = String(value).toLowerCase();
            if (v !== "read" && v !== "defaults") throw new Error("parameters: read or defaults");
            await tuya.sendDataPointValue(entity, DP_PARAM_READ, v === "read" ? 255 : 0x1ff);
            return {};
        }
        const p = PARAM_BY_KEY[key];
        if (String(value).toLowerCase() === "default") {
            await tuya.sendDataPointValue(entity, DP_PARAM_READ, 0x100 + p[1]);   // the head answers with the default
            return {};
        }
        const n = Number(value);
        if (!Number.isFinite(n)) throw new Error(`${key}: not a number: ${value}`);
        const raw = Math.round(n / p[2]);
        if (raw < p[4] || raw > p[5]) throw new Error(`${key}: ${scaled(p, p[4])}..${scaled(p, p[5])} ${p[3]}`);
        await tuya.sendDataPointValue(entity, DP_PARAM, (p[1] << 16) | (raw & 0xffff));
        return {state: {[key]: scaled(p, raw)}};      // the head answers with the value it applied
    },
    convertGet: async (entity, key, meta) => {
        if (key === "stock_thermostat") return await tuya.sendDataPointValue(entity, DP_PARAM_READ, STOCK_INDEX);
        const p = PARAM_BY_KEY[key];
        if (p) await tuya.sendDataPointValue(entity, DP_PARAM_READ, p[1]);
    },
};

// Thermostat card: room sensor while the head regulates with it (DP 136 != 0), else the head's own sensor.
const showRoom = (options) => options?.thermostat_room_temperature !== false;
const localFor = (ext, head, options) => (showRoom(options) && ext > 0 ? ext : head);

const fzPatched = {
    cluster: "manuSpecificTuya",
    type: ["commandDataResponse", "commandDataReport"],
    convert: (model, msg, publish, options, meta) => {
        const result = {};
        for (const dpValue of msg.data.dpValues) {
            const v = dpValueOf(dpValue);
            switch (dpValue.dp) {
                case DP_LOCAL_TEMP: {
                    const head = Number.parseFloat((v / 10).toFixed(1));
                    result.head_temperature = head;
                    result.local_temperature = localFor(result.external_temperature_input ?? meta.state?.external_temperature_input, head, options);
                    break;
                }
                case DP.position:
                    result.position = v;
                    break;
                case DP.voltage:
                    result.voltage = v;
                    break;
                case DP.demand:
                    result.pi_heating_demand = v;
                    break;
                case DP.mode:
                    result.regulator_mode = REGULATOR_MODES[v] ?? `unknown_${v}`;
                    break;
                case DP.moves:
                    result.motor_moves = v;
                    break;
                case DP.ext: {
                    result.external_temperature_input = v / 10;
                    const head = result.head_temperature ?? meta.state?.head_temperature;
                    if (head !== undefined || (showRoom(options) && v > 0)) result.local_temperature = localFor(v / 10, head, options);
                    break;
                }
                case DP.kp:
                    result.regulator_kp = v;
                    break;
                case DP.ti:
                    result.regulator_ti = v;
                    break;
                case DP.kd:
                    result.regulator_kd = v;
                    break;
                case DP.park:
                    result.battery_park_position = v;
                    break;
                case DP.battery:
                    result.battery = v;
                    break;
                case DP.tctrl:
                    result.control_temperature = v / 10;
                    break;
                case DP.btype:
                    result.battery_type = BATTERY_TYPES[v] ?? `unknown_${v}`;
                    break;
                case DP.cut:
                    result.battery_cutoff_voltage = v / 1000;
                    break;
                case DP.window:
                    result.window_open_external = v > 0 ? "ON" : "OFF";
                    break;
                case DP_PARAM:
                    Object.assign(result, paramFromDp(v));
                    break;
            }
        }
        return result;
    },
};

const tzPatched = {
    key: ["external_temperature_input", "regulator_kp", "regulator_ti", "regulator_kd", "battery_park_position", "battery_type", "battery_cutoff_voltage",
        "window_open_external"],
    convertSet: async (entity, key, value, meta) => {
        if (key === "window_open_external") {
            const on = value === true || String(value).toUpperCase() === "ON";
            if (!on && value !== false && String(value).toUpperCase() !== "OFF") throw new Error(`${key}: ON or OFF`);
            const t = Number(meta.options?.window_open_timeout ?? WINDOW_TIMEOUT_DEFAULT);
            const minutes = Math.min(1440, Math.max(1, Math.round(Number.isFinite(t) ? t : WINDOW_TIMEOUT_DEFAULT)));
            await tuya.sendDataPointValue(entity, DP.window, on ? minutes : 0);
            return {state: {[key]: on ? "ON" : "OFF"}};
        }
        if (key === "battery_type") {
            const i = BATTERY_TYPES.indexOf(String(value).toLowerCase());
            if (i < 0) throw new Error(`battery_type: one of ${BATTERY_TYPES.join(", ")}`);
            await tuya.sendDataPointValue(entity, DP.btype, i);
            return {state: {battery_type: BATTERY_TYPES[i]}};
        }
        let v = Number(value);
        if (!Number.isFinite(v)) throw new Error(`${key}: not a number: ${value}`);
        switch (key) {
            case "external_temperature_input":
                // the MCU accepts -19.9..49.9 C; 0 (or anything outside) switches back to the head sensor
                await tuya.sendDataPointValue(entity, DP.ext, Math.round(v * 10));
                break;
            case "regulator_kp":
                await tuya.sendDataPointValue(entity, DP.kp, Math.round(v));
                break;
            case "regulator_ti":
                await tuya.sendDataPointValue(entity, DP.ti, Math.round(v));
                break;
            case "regulator_kd":
                v = Math.min(50, Math.max(0, Math.round(v)));
                await tuya.sendDataPointValue(entity, DP.kd, v);
                break;
            case "battery_park_position":
                v = Math.min(100, Math.max(0, Math.round(v / 10) * 10));
                await tuya.sendDataPointValue(entity, DP.park, v);
                break;
            case "battery_cutoff_voltage": {
                // accepts V (2.35) or mV (2350); the MCU takes mV, 2000..2600, and rounds to 50 mV itself
                const mv = Math.round((v < 10 ? v * 1000 : v) / 50) * 50;
                if (mv < 2000 || mv > 2600) throw new Error("battery_cutoff_voltage: 2.00..2.60 V");
                await tuya.sendDataPointValue(entity, DP.cut, mv);
                v = mv / 1000;
                break;
            }
        }
        // the MCU answers with the value it actually applied (cmd 0x05), fzPatched publishes that
        return {state: {[key]: v}};
    },
};

export default {
    fingerprint: tuya.fingerprint("TS0601", PATCHED_MANUFACTURERS),
    model: "SEA802-Zigbee-PI",
    vendor: "Saswell",
    description: `Thermostatic radiator valve (patched HC32 firmware v${PATCH_VERSION}, PI regulator)`,
    fromZigbee: [legacy.fz.saswell_thermostat, fz.ignore_tuya_set_time, legacy.fz.tuya_thermostat_weekly_schedule_2, fzPatched],
    toZigbee: [
        legacy.tz.saswell_thermostat_current_heating_setpoint,
        legacy.tz.saswell_thermostat_mode,
        legacy.tz.saswell_thermostat_away,
        legacy.tz.saswell_thermostat_child_lock,
        legacy.tz.saswell_thermostat_window_detection,
        legacy.tz.saswell_thermostat_frost_detection,
        legacy.tz.saswell_thermostat_calibration,
        legacy.tz.saswell_thermostat_anti_scaling,
        legacy.tz.tuya_thermostat_weekly_schedule,
        tzPatched,
        tzParams,
    ],
    extend: [tuya.modernExtend.tuyaBase({bindBasicOnConfigure: true, timeStart: "1970"})],
    meta: {
        thermostat: {
            weeklyScheduleMaxTransitions: 4,
            weeklyScheduleSupportedModes: [1],
            weeklyScheduleConversion: "saswell",
        },
    },
    options: [
        e
            .binary("thermostat_room_temperature", ea.SET, true, false)
            .withDescription(
                "Thermostat shows the room sensor: while the head regulates with external_temperature_input, local_temperature " +
                    "(the climate entity's current temperature) is that value and the head's own reading goes to head_temperature. " +
                    "Default true.",
            ),
        e
            .numeric("window_open_timeout", ea.SET)
            .withUnit("min")
            .withValueMin(1)
            .withValueMax(1440)
            .withDescription(
                "How long window_open_external = ON keeps the valve closed if OFF never arrives (lost message, VPN down). Default 180 min.",
            ),
    ],
    exposes: [
        e
            .numeric("head_temperature", ea.STATE)
            .withUnit("°C")
            .withDescription("The head's own sensor (next to the radiator). Same as local_temperature unless a room sensor is in use."),
        e.battery_low(),
        e.battery(),
        e.battery_voltage(),
        e.binary("anti_scaling", ea.STATE_SET, "ON", "OFF").withDescription("Enables/disables bi-weekly anti-scaling feature"),
        e.window_detection(),
        e.child_lock(),
        e.away_mode(),
        e.binary("heating", ea.STATE, "ON", "OFF").withDescription("Valve is open (heating) or closed"),
        e
            .climate()
            .withSetpoint("current_heating_setpoint", 5, 30, 0.5, ea.STATE_SET)
            .withLocalTemperature(ea.STATE)
            .withSystemMode(["off", "heat", "auto"], ea.STATE_SET)
            .withRunningState(["idle", "heat"], ea.STATE)
            .withPiHeatingDemand(ea.STATE)
            .withLocalTemperatureCalibration(-6, 6, 1, ea.STATE_SET),
        e.numeric("position", ea.STATE).withUnit("%").withValueMin(0).withValueMax(100).withDescription("Valve opening commanded by the regulator"),
        e.numeric("control_temperature", ea.STATE).withUnit("°C").withDescription("Temperature the regulator is using (head sensor or external)"),
        e.enum("regulator_mode", ea.STATE, REGULATOR_MODES).withDescription("Active regulator branch").withCategory("diagnostic"),
        e.numeric("motor_moves", ea.STATE).withDescription("Valve moves since the last MCU reset").withCategory("diagnostic"),
        e
            .numeric("external_temperature_input", ea.STATE_SET)
            .withUnit("°C")
            .withValueMin(-19.9)
            .withValueMax(49.9)
            .withValueStep(0.1)
            .withDescription(
                "Room temperature from an external sensor. Must be refreshed at least every 45 min, otherwise the head " +
                    "falls back to its own sensor. 0 = use the head sensor.",
            ),
        e
            .numeric("regulator_kp", ea.STATE_SET)
            .withValueMin(1)
            .withValueMax(50)
            .withValueStep(1)
            .withDescription("Proportional gain: permille of valve opening per 0.1 °C error (default 12)")
            .withCategory("config"),
        e
            .numeric("regulator_ti", ea.STATE_SET)
            .withUnit("min")
            .withValueMin(10)
            .withValueMax(600)
            .withValueStep(1)
            .withDescription("Integral time (default 150 min)")
            .withCategory("config"),
        e
            .numeric("regulator_kd", ea.STATE_SET)
            .withValueMin(0)
            .withValueMax(50)
            .withValueStep(1)
            .withDescription("Derivative gain, used only with the room sensor (external_temperature_input): permille of valve opening per 0.1 \u00b0C change over the last 20-30 min. Closes the valve early while the room warms up fast (heat still stored in the radiator). 0 = off, default 10")
            .withCategory("config"),
        e
            .numeric("battery_park_position", ea.STATE_SET)
            .withUnit("%")
            .withValueMin(0)
            .withValueMax(100)
            .withValueStep(10)
            .withDescription("Valve opening held when the battery is empty, 10 % steps (0 = closed, 100 = like stock; default 10 %)")
            .withCategory("config"),
        e
            .enum("battery_type", ea.STATE_SET, BATTERY_TYPES)
            .withDescription("Cells: alkaline (also lithium AA) or NiMH rechargeables. Changes the battery % curve and the park thresholds.")
            .withCategory("config"),
        e
            .numeric("battery_cutoff_voltage", ea.STATE_SET)
            .withUnit("V")
            .withValueMin(2.0)
            .withValueMax(2.6)
            .withValueStep(0.05)
            .withDescription(
                "Park the valve when the resting voltage of both cells stays below this for 4 readings (about 2 min). " +
                    "Applies to the selected battery_type; each type keeps its own value (defaults: alkaline 2.15 V = stock, " +
                    "NiMH 2.30 V). Below 2.15 V the stock critical level is ignored; the voltage sags during motor moves " +
                    "and the head may reset. Leaves park mode at cut-off + 0.15 V or more. Set battery_type first.",
            )
            .withCategory("config"),
        e
            .binary("window_open_external", ea.STATE_SET, "ON", "OFF")
            .withDescription(
                "Window open from another sensor: ON closes the valve (frost protection still works), OFF resumes heating. " +
                    "ON lasts at most window_open_timeout minutes (device option, default 180), then the head heats again.",
            ),
        ...paramExposes(),
    ],
};
