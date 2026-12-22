"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var eta_values_exports = {};
__export(eta_values_exports, {
  booleanCodes: () => booleanCodes,
  commonTypeFor: () => commonTypeFor,
  encodeWrite: () => encodeWrite,
  kindOf: () => kindOf,
  normalizeAddress: () => normalizeAddress,
  roleFor: () => roleFor,
  toReading: () => toReading,
  tryNormalizeAddress: () => tryNormalizeAddress
});
module.exports = __toCommonJS(eta_values_exports);
const UNAVAILABLE = /* @__PURE__ */ new Set(["xxx", "---"]);
const BOOLEAN_PAIRS = [
  ["Aus", "Ein"],
  ["Nein", "Ja"],
  ["Nicht invertiert", "Invertiert"]
];
const DATE_TEXT = /^\d{2}\.\d{2}\.\d{4}( \d{2}:\d{2}(:\d{2})?)?$/;
const TIMESLOT_TEXT = /^\d{2}:\d{2} - \d{2}:\d{2}/;
function booleanCodes(info) {
  if (info?.options.length !== 2) {
    return null;
  }
  const [first, second] = info.options;
  const pair = BOOLEAN_PAIRS.find(([off, on]) => first.label === off && second.label === on);
  return pair ? { off: first.raw, on: second.raw } : null;
}
function kindOf(info, text = "") {
  if (booleanCodes(info)) {
    return "boolean";
  }
  if (info && info.options.length > 0) {
    return "option";
  }
  const sample = text.trim();
  if (DATE_TEXT.test(sample)) {
    return "date";
  }
  const type = info?.type.toUpperCase() ?? "";
  if (type === "TEXT" || type.includes("TIME") || TIMESLOT_TEXT.test(sample)) {
    return "text";
  }
  return "number";
}
function normalizeAddress(uri) {
  const parts = uri.trim().split("/").filter((part) => part.length > 0);
  const tail = parts.slice(-5);
  if (tail.length !== 5 || tail.some((part) => !/^\d+$/.test(part))) {
    throw new Error(`Not an ETA variable address: ${uri}`);
  }
  return tail.join("/");
}
function tryNormalizeAddress(uri) {
  try {
    return normalizeAddress(uri);
  } catch {
    return null;
  }
}
function toReading(value, info) {
  const unit = value.unit || info?.unit || "";
  const text = value.text.trim();
  if (text === "" || UNAVAILABLE.has(text)) {
    return { uri: value.uri, value: null, text: value.text, unit };
  }
  const codes = booleanCodes(info);
  if (codes && (value.raw === codes.on || value.raw === codes.off)) {
    return { uri: value.uri, value: value.raw === codes.on, text: value.text, unit };
  }
  const option = info?.options.find((item) => item.raw === value.raw);
  if (option) {
    return { uri: value.uri, value: option.label, text: option.label, unit };
  }
  const kind = kindOf(info, text);
  if (value.textOffset || kind === "text" || kind === "date") {
    return { uri: value.uri, value: text, text: value.text, unit };
  }
  const scale = value.scale || 1;
  const digits = Math.max(value.decPlaces, Math.ceil(Math.log10(scale)));
  const factor = 10 ** digits;
  const numeric = Math.round(value.raw / scale * factor) / factor;
  return { uri: value.uri, value: numeric, text: value.text, unit };
}
function encodeWrite(info, value) {
  if (!info.writable) {
    throw new Error(`${info.name} is read-only`);
  }
  if (info.type.toUpperCase().includes("TIME")) {
    throw new Error(`${info.name} uses a time interval and cannot be written as a single value`);
  }
  const codes = booleanCodes(info);
  if (codes && typeof value === "boolean") {
    return value ? codes.on : codes.off;
  }
  if (codes && (value === 0 || value === 1)) {
    return value === 1 ? codes.on : codes.off;
  }
  if (info.options.length > 0) {
    return encodeOption(info, value);
  }
  const numeric = coerceNumber(value);
  if (!Number.isFinite(numeric)) {
    throw new Error(`${info.name} expects a number`);
  }
  const raw = Math.round(numeric * (info.scale || 1));
  if (info.min != null && raw < info.min) {
    throw new Error(`${numeric} is below the minimum for ${info.name}`);
  }
  if (info.max != null && raw > info.max) {
    throw new Error(`${numeric} is above the maximum for ${info.name}`);
  }
  return raw;
}
function roleFor(kind, unit, writable) {
  switch (kind) {
    case "boolean":
      return writable ? "switch" : "indicator";
    case "option":
      return writable ? "level.mode" : "text";
    case "date":
      return "date";
    case "text":
      return "text";
    default:
      break;
  }
  if (unit === "\xB0C") {
    return writable ? "level.temperature" : "value.temperature";
  }
  if (unit === "s") {
    return writable ? "level.timer" : "value.interval";
  }
  return writable ? "level" : "value";
}
function commonTypeFor(kind) {
  if (kind === "boolean") {
    return "boolean";
  }
  return kind === "number" ? "number" : "string";
}
function encodeOption(info, value) {
  if (typeof value === "string") {
    const match = info.options.find((option) => option.label === value);
    if (!match) {
      throw new Error(`${JSON.stringify(value)} is not a valid option for ${info.name}`);
    }
    return match.raw;
  }
  if (typeof value === "number" && info.options.some((option) => option.raw === value)) {
    return value;
  }
  throw new Error(`${info.name} expects an option label or code`);
}
function coerceNumber(value) {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    return Number(value.trim().replace(",", "."));
  }
  return Number.NaN;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  booleanCodes,
  commonTypeFor,
  encodeWrite,
  kindOf,
  normalizeAddress,
  roleFor,
  toReading,
  tryNormalizeAddress
});
//# sourceMappingURL=eta-values.js.map
