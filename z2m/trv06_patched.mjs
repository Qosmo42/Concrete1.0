// Zigbee2MQTT external converter: AVATTO TRV06 (ZT5 + HC32L130F8UA, MCU hvaxb2tc) with the patched HC32 firmware.
//
// Copy to  <z2m data>/external_converters/trv06_patched.mjs  and restart Zigbee2MQTT.
// If configuration.yaml has  advanced: { enable_external_js: false }  (new installations write it), set it to true.
//
// Same as the built-in "TS0601_thermostat_5" (AVATTO TRV06_1b) definition, plus the DPs of the patch.
// A head with stock firmware keeps working; its extra entities just stay empty.
//
//   DP   4  current_heating_setpoint    0.5 C steps work with the patch (the knob still steps 1 C)
//   DP   5  local_temperature           0.1 C (stock: whole degrees), head offset 3.0 C like stock (param_head_offset);
//                                       with a room sensor in use (DP 136) the thermostat shows that value and the head's own
//                                       reading goes to head_temperature (device option thermostat_room_temperature, default true)
//   DP  35  battery_low, sensor_fault   stock bitmap: bit 0 low battery (stock threshold, icon), bit 1 sensor fault
//   DP 131  position                    %      valve opening (time based, from the stroke measured at the adaptation)
//   DP 132  voltage                     mV     battery voltage of the 2 cells at rest (scale: param_battery_calibration)
//   DP 133  pi_heating_demand           %      PI output
//   DP 134  regulator_mode              enum
//   DP 135  motor_moves                        motor runs since the last MCU reset
//   DP 136  external_temperature_input  writable, room temperature from another sensor, 0 = head sensor
//   DP 137  regulator_kp                writable, 1..50
//   DP 138  regulator_ti                writable, 10..600 min
//   DP 147  regulator_kd                writable, 0..50: derivative term with the room sensor (0 = off, default 10)
//   DP 139  battery_park_position       writable, 0..100 % in 10 % steps
//   DP 140  battery                     %, counted from the cut-off voltage (0 % = valve parks)
//   DP 141  control_temperature         temperature the regulator is using right now
//   DP 142  battery_type                writable, alkaline | nimh
//   DP 143  battery_cutoff_voltage      writable, 1.80..2.60 V in 0.05 V steps (2 cells at rest), per battery_type
//   DP 145  window_open_external        writable ON/OFF: window open from another sensor -> valve closed (frost protection
//                                       still works); ON is sent as minutes (device option window_open_timeout, default 180)
//   DP 148/149  param_*, parameters, patch_version: every other regulator parameter (see PARAMS below)
//               stock_thermostat (DP 148 index 25): ON = original regulator of the head
//
// Version 12. Patch and converter share one version number on every head (SEA802-Z01, AVATTO N-TRV16, AVATTO TRV06):
// same regulator core, parameter numbers and regulator modes. patch_version (DP 148 header) must read 12; an older
// patch used other parameter numbers, so update the head and this file together.

import * as exposes from "zigbee-herdsman-converters/lib/exposes";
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

// regulator_mode (DP 134): the same list on every patched head (shared core, common/trv_core.h)
const REGULATOR_MODES = ["pi", "off", "frost_protection", "window_open", "on_full", "special", "not_adapted", "battery_park",
    "pi_external", "window_external", "stock", "sensor_error", "anti_scaling"];
const WINDOW_TIMEOUT_DEFAULT = 180; // min
// DP 35 (stock bitmap): bit 0 battery low (stock threshold, latched until the batteries are changed), bit 1 NTC fault.
const faultConverter = {
    from: (v, meta, options, publish) => {
        publish({error: v, sensor_fault: (v & 2) !== 0});
        return (v & 1) !== 0;
    },
};

const windowConverter = {
    from: (v) => (v > 0 ? "ON" : "OFF"),
    to: (v, meta) => {
        const on = v === true || String(v).toUpperCase() === "ON";
        if (!on && v !== false && String(v).toUpperCase() !== "OFF") throw new Error("window_open_external: ON or OFF");
        const t = Number(meta?.options?.window_open_timeout ?? WINDOW_TIMEOUT_DEFAULT);
        return on ? Math.min(1440, Math.max(1, Math.round(Number.isFinite(t) ? t : WINDOW_TIMEOUT_DEFAULT))) : 0;
    },
};

const parkConverter = {
    from: (v) => v,
    to: (v) => Math.min(100, Math.max(0, Math.round(Number(v) / 10) * 10)),
};
const cutoffConverter = {
    from: (v) => v / 1000,
    to: (v) => {
        const n = Number(v);
        const mv = Math.round((n < 10 ? n * 1000 : n) / 50) * 50;      // V or mV; the MCU rounds to 50 mV too
        if (!(mv >= 1800 && mv <= 2600)) throw new Error("battery_cutoff_voltage: 1.80..2.60 V");
        return mv;
    },
};
const tempConverter = {                   // value DP, 0.1 C; 0 = back to the head sensor
    from: (v) => v / 10,
    to: (v) => Math.round(Number(v) * 10),
};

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
    ["param_battery_exit_alkaline", 15, 0.001, "V", 2000, 3000, 0.01, "Alkaline: leave battery park from this voltage at rest, at least cut-off + 0.15 V (default 2.30 V)"],
    ["param_external_timeout", 16, 1 / 60, "min", 300, 14400, 1, "external_temperature_input is used this long after the last update (default 45 min)"],
    ["param_report_interval", 17, 1, "min", 30, 1440, 1, "All reports are sent again every (default 360 min)"],
    ["param_integral_band", 18, 0.1, "°C", 0, 50, 0.1, "Integrate only while the error is at most this, 0 = always (default 1.0 °C)"],
    ["param_battery_exit_nimh", 21, 0.001, "V", 2100, 2900, 0.01, "NiMH: leave battery park from this voltage at rest, at least cut-off + 0.15 V (default 2.60 V)"],
    ["param_derivative_sample", 24, 1, "s", 120, 1800, 1, "Sampling period of the derivative term (default 600 s)"],
    ["param_rezero_interval", 26, 1, "h", 0, 168, 1, "Close to the end stop at least this often, 0 = never (default 24 h)"],
    ["param_head_offset", 27, 0.1, "°C", 0, 60, 0.1, "Subtracted from the head sensor (default 3.0 °C, like stock)"],
    ["param_battery_calibration", 28, 0.1, "%", 800, 1300, 0.1, "Battery voltage scale: set to multimeter / reported x 100 % (default 100 %)"],
];
// stock_thermostat ON = the original TRV06 regulator again (still in flash, only skipped), with its whole-degree
// temperature; battery park (cut-off, park position), window_open_external and all reports stay those of the patch.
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
            "ON: the original regulator of the head (stock algorithm: 25 % steps, temperature in whole degrees) " +
                "instead of the PI. Battery " +
                "cut-off, battery park position, window_open_external and the reports (position, regulator_mode = stock) keep " +
                "working. OFF: PI (default)",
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
const headTempConverter = {               // stock DP 5, key null: returns head_temperature + local_temperature
    from: (v, meta, options) => {
        const head = v / 10;
        return {head_temperature: head, local_temperature: localFor(meta?.state?.external_temperature_input, head, options)};
    },
};
const fzParams = {                        // DP 148: parameter values and the dump header
    cluster: "manuSpecificTuya",
    type: ["commandDataResponse", "commandDataReport"],
    convert: (model, msg, publish, options, meta) => {
        const result = {};
        for (const dpValue of msg.data.dpValues) if (dpValue.dp === DP_PARAM) Object.assign(result, paramFromDp(dpValueOf(dpValue)));
        return result;
    },
};
const fzRoomTemp = {                      // DP 136 echo / timeout report -> local_temperature
    cluster: "manuSpecificTuya",
    type: ["commandDataResponse", "commandDataReport"],
    convert: (model, msg, publish, options, meta) => {
        for (const dpValue of msg.data.dpValues) {
            if (dpValue.dp !== 136) continue;
            const ext = dpValueOf(dpValue) / 10;
            const head = meta.state?.head_temperature;
            if (head !== undefined || (showRoom(options) && ext > 0)) return {local_temperature: localFor(ext, head, options)};
        }
    },
};

export default {
    fingerprint: tuya.fingerprint("TS0601", ["_TZE200_hvaxb2tc"]),
    model: "TRV06_PI",
    vendor: "AVATTO",
    description: `Thermostatic radiator valve TRV06 (patched HC32 firmware v${PATCH_VERSION}, PI regulator)`,
    extend: [tuya.modernExtend.tuyaBase({dp: true, timeStart: "2000"})],
    fromZigbee: [fzRoomTemp, fzParams],
    toZigbee: [tzParams],
    exposes: [
        e
            .numeric("head_temperature", ea.STATE)
            .withUnit("°C")
            .withDescription("The head's own sensor (minus param_head_offset). Same as local_temperature unless a room sensor is in use."),
        e
            .climate()
            .withSetpoint("current_heating_setpoint", 5, 35, 0.5, ea.STATE_SET)
            .withLocalTemperature(ea.STATE)
            .withSystemMode(["auto", "heat", "off"], ea.STATE_SET)
            .withRunningState(["idle", "heat"], ea.STATE)
            .withPiHeatingDemand(ea.STATE)
            .withLocalTemperatureCalibration(-9, 9, 1, ea.STATE_SET),
        e.child_lock(),
        e.battery(),
        e.battery_low(),
        e.binary("sensor_fault", ea.STATE, true, false).withDescription("Temperature sensor fault (DP 35 bit 1)").withCategory("diagnostic"),
        e.battery_voltage(),
        ...tuya.exposes.scheduleAllDays(ea.STATE_SET, "HH:MM/C HH:MM/C HH:MM/C HH:MM/C HH:MM/C HH:MM/C"),
        e
            .binary("scale_protection", ea.STATE_SET, "ON", "OFF")
            .withDescription("Every 14 days without a full opening the head runs the adaptation again (full open and close)."),
        e
            .binary("frost_protection", ea.STATE_SET, "ON", "OFF")
            .withDescription("Heating off or window open: the valve opens below 5 °C and closes again from 8 °C."),
        e.numeric("position", ea.STATE).withUnit("%").withValueMin(0).withValueMax(100).withDescription("Valve opening (time based, from the stroke measured at the adaptation)"),
        e.numeric("control_temperature", ea.STATE).withUnit("°C").withDescription("Temperature the regulator is using (head sensor or external)"),
        e.enum("regulator_mode", ea.STATE, REGULATOR_MODES).withDescription("Active regulator branch").withCategory("diagnostic"),
        e.numeric("motor_moves", ea.STATE).withDescription("Motor runs since the last MCU reset").withCategory("diagnostic"),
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
            .withDescription("Valve opening held when the battery is empty, 10 % steps (0 = closed like stock; default 10 %)")
            .withCategory("config"),
        e
            .enum("battery_type", ea.STATE_SET, ["alkaline", "nimh"])
            .withDescription("Cells: alkaline (also lithium AA) or NiMH rechargeables. Changes the battery % curve and the park thresholds.")
            .withCategory("config"),
        e
            .numeric("battery_cutoff_voltage", ea.STATE_SET)
            .withUnit("V")
            .withValueMin(1.8)
            .withValueMax(2.6)
            .withValueStep(0.05)
            .withDescription(
                "Park the valve when the resting voltage of the 2 cells stays below this for 4 readings (4 min). " +
                    "Applies to the selected battery_type; each type keeps its own value (defaults 2.00 V alkaline, 2.20 V NiMH; " +
                    "the stock firmware does nothing on an empty battery). Battery % is counted from here. Leaves park mode at " +
                    "cut-off + 0.15 V or more. Set battery_type first.",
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
    meta: {
        tuyaDatapoints: [
            [2, "system_mode", tuya.valueConverterBasic.lookup({auto: tuya.enum(0), heat: tuya.enum(1), off: tuya.enum(2)})],
            [3, "running_state", tuya.valueConverterBasic.lookup({heat: tuya.enum(0), idle: tuya.enum(1)})],
            [4, "current_heating_setpoint", tuya.valueConverter.divideBy10],
            [5, null, headTempConverter],
            [7, "child_lock", tuya.valueConverter.lockUnlock],
            [28, "schedule_wednesday", tuya.valueConverter.thermostatScheduleDayMultiDPWithDayNumber(1, 6)],
            [29, "schedule_thursday", tuya.valueConverter.thermostatScheduleDayMultiDPWithDayNumber(2, 6)],
            [30, "schedule_friday", tuya.valueConverter.thermostatScheduleDayMultiDPWithDayNumber(3, 6)],
            [31, "schedule_saturday", tuya.valueConverter.thermostatScheduleDayMultiDPWithDayNumber(4, 6)],
            [32, "schedule_sunday", tuya.valueConverter.thermostatScheduleDayMultiDPWithDayNumber(5, 6)],
            [33, "schedule_monday", tuya.valueConverter.thermostatScheduleDayMultiDPWithDayNumber(6, 6)],
            [34, "schedule_tuesday", tuya.valueConverter.thermostatScheduleDayMultiDPWithDayNumber(7, 6)],
            [35, "battery_low", faultConverter],
            [36, "frost_protection", tuya.valueConverter.onOff],
            [39, "scale_protection", tuya.valueConverter.onOff],
            [47, "local_temperature_calibration", tuya.valueConverter.raw],
            // patch
            [131, "position", tuya.valueConverter.raw],
            [132, "voltage", tuya.valueConverter.raw],
            [133, "pi_heating_demand", tuya.valueConverter.raw],
            [134, "regulator_mode", tuya.valueConverterBasic.lookup(Object.fromEntries(REGULATOR_MODES.map((m, i) => [m, i])))],
            [135, "motor_moves", tuya.valueConverter.raw],
            [136, "external_temperature_input", tempConverter],
            [137, "regulator_kp", tuya.valueConverter.raw],
            [138, "regulator_ti", tuya.valueConverter.raw],
            [147, "regulator_kd", tuya.valueConverter.raw],
            [139, "battery_park_position", parkConverter],
            [140, "battery", tuya.valueConverter.raw],
            [141, "control_temperature", tuya.valueConverter.divideBy10],
            [142, "battery_type", tuya.valueConverterBasic.lookup({alkaline: 0, nimh: 1})],
            [143, "battery_cutoff_voltage", cutoffConverter],
            [145, "window_open_external", windowConverter],
            [148, null, {from: () => ({})}],           // handled by fzParams (one DP, many parameters)
        ],
    },
};
