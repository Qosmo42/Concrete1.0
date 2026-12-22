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
var eta_xml_exports = {};
__export(eta_xml_exports, {
  assertSuccess: () => assertSuccess,
  parseDocument: () => parseDocument,
  parseErrors: () => parseErrors,
  parseMenu: () => parseMenu,
  parseValue: () => parseValue,
  parseVarInfo: () => parseVarInfo,
  parseVarset: () => parseVarset,
  parseVarsetNames: () => parseVarsetNames
});
module.exports = __toCommonJS(eta_xml_exports);
var import_fast_xml_parser = require("fast-xml-parser");
var import_eta_types = require("./eta-types");
var import_eta_values = require("./eta-values");
const ARRAY_TAGS = /* @__PURE__ */ new Set(["vars", "fub", "object", "variable", "error", "value", "varset"]);
const parser = new import_fast_xml_parser.XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  removeNSPrefix: true,
  textNodeName: "#text",
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (tagName, _path, _isLeaf, isAttribute) => !isAttribute && ARRAY_TAGS.has(tagName)
});
function parseDocument(xml, status) {
  let parsed;
  try {
    parsed = parser.parse(xml);
  } catch {
    throw new Error(`HTTP ${status}: response is not XML`);
  }
  const eta = asRecord(asRecord(parsed)?.eta);
  if (!eta) {
    throw new Error(`HTTP ${status}: response is not an ETA document`);
  }
  const message = readError(eta);
  if (message) {
    throw new import_eta_types.EtaResponseError(status, message);
  }
  if (status >= 400) {
    throw new import_eta_types.EtaResponseError(status, `HTTP ${status}`);
  }
  return eta;
}
function assertSuccess(doc) {
  if (doc.success == null) {
    throw new Error("ETA response was not acknowledged");
  }
}
function parseMenu(doc) {
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  for (const fub of asArray(asRecord(doc.menu)?.fub)) {
    const record = asRecord(fub);
    if (!record) {
      continue;
    }
    const name = stringAttr(record, "name");
    walkObjects(asArray(record.object), name ? [name] : [], null, entries, seen);
  }
  return entries;
}
function parseErrors(doc) {
  const faults = [];
  for (const fub of asArray(asRecord(doc.errors)?.fub)) {
    const record = asRecord(fub);
    if (!record) {
      continue;
    }
    for (const error of asArray(record.error)) {
      const node = asRecord(error);
      if (!node) {
        continue;
      }
      const time = stringAttr(node, "time");
      faults.push({
        source: stringAttr(record, "name"),
        message: stringAttr(node, "msg"),
        priority: stringAttr(node, "priority"),
        time: time || null,
        description: textOf(node)
      });
    }
  }
  return faults;
}
function parseValue(doc) {
  const record = asRecord(asArray(doc.value)[0]);
  if (!record) {
    throw new Error("ETA response has no value");
  }
  return parseValueNode(record);
}
function parseVarset(doc) {
  const values = /* @__PURE__ */ new Map();
  for (const node of asArray(asRecord(asArray(doc.vars)[0])?.variable)) {
    const record = asRecord(node);
    if (!record) {
      continue;
    }
    const value = parseValueNode(record);
    values.set(value.uri, value);
  }
  return values;
}
function parseVarsetNames(doc) {
  const names = [];
  for (const node of asArray(doc.vars)) {
    const record = asRecord(node);
    const uri = record ? stringAttr(record, "uri") : "";
    const parts = uri.split("/").filter((part) => part.length > 0);
    if (parts.length >= 3 && parts[parts.length - 2] === "vars") {
      names.push(parts[parts.length - 1]);
    }
  }
  return [...new Set(names)];
}
function parseVarInfo(doc) {
  const variable = asRecord(asArray(asRecord(doc.varInfo)?.variable)[0]);
  if (!variable) {
    throw new Error("ETA response has no variable info");
  }
  const valid = asRecord(variable.validValues) ?? {};
  const options = asArray(valid.value).flatMap((option) => {
    const record = asRecord(option);
    if (!record) {
      return [];
    }
    const raw = Number(textOf(record));
    if (!Number.isInteger(raw)) {
      return [];
    }
    return [{ raw, label: stringAttr(record, "strValue") }];
  });
  let min = readOptionalNumber(valid.min);
  let max = readOptionalNumber(valid.max);
  if (min === 0 && max === 0) {
    min = null;
    max = null;
  }
  return {
    uri: addressOf(variable),
    name: stringAttr(variable, "name"),
    type: elementText(variable.type),
    unit: stringAttr(variable, "unit"),
    scale: positiveInt(variable.scaleFactor, 1),
    writable: stringAttr(variable, "isWritable") === "1",
    min,
    max,
    options
  };
}
function parseValueNode(record) {
  const raw = Number(textOf(record));
  if (!Number.isFinite(raw)) {
    throw new Error("ETA value is not a number");
  }
  return {
    uri: addressOf(record),
    raw,
    text: stringAttr(record, "strValue"),
    unit: stringAttr(record, "unit"),
    scale: positiveInt(record.scaleFactor, 1),
    decPlaces: Number.isInteger(Number(record.decPlaces)) ? Number(record.decPlaces) : 0,
    textOffset: positiveInt(record.advTextOffset, 0)
  };
}
function walkObjects(nodes, ancestors, parent, into, seen) {
  for (const node of nodes) {
    const record = asRecord(node);
    if (!record) {
      continue;
    }
    const name = stringAttr(record, "name");
    const path = name ? [...ancestors, name] : ancestors;
    const uri = (0, import_eta_values.tryNormalizeAddress)(stringAttr(record, "uri"));
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      into.push({ uri, name, path, parent });
    }
    walkObjects(asArray(record.object), path, uri ?? parent, into, seen);
  }
}
function addressOf(record) {
  const uri = (0, import_eta_values.tryNormalizeAddress)(stringAttr(record, "uri"));
  if (!uri) {
    throw new Error("ETA response has no variable address");
  }
  return uri;
}
function readError(eta) {
  const first = asArray(eta.error)[0];
  if (typeof first === "string") {
    return first.trim() || null;
  }
  const record = asRecord(first);
  if (!record) {
    return null;
  }
  return textOf(record) || null;
}
function elementText(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  const record = asRecord(value);
  return record ? textOf(record) : "";
}
function readOptionalNumber(value) {
  if (typeof value === "string" || typeof value === "number") {
    if (value === "") {
      return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  const record = asRecord(value);
  if (!record) {
    return null;
  }
  return readOptionalNumber(record["#text"]);
}
function positiveInt(value, fallback) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}
function stringAttr(record, key) {
  return scalarText(record[key]);
}
function textOf(record) {
  return scalarText(record["#text"]);
}
function scalarText(value) {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  return "";
}
function asArray(value) {
  if (value == null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}
function asRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  assertSuccess,
  parseDocument,
  parseErrors,
  parseMenu,
  parseValue,
  parseVarInfo,
  parseVarset,
  parseVarsetNames
});
//# sourceMappingURL=eta-xml.js.map
