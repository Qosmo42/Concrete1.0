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
var eta_tree_exports = {};
__export(eta_tree_exports, {
  GROUP_VALUE: () => GROUP_VALUE,
  areaFor: () => areaFor,
  buildTree: () => buildTree,
  idSegment: () => idSegment,
  readableFub: () => readableFub
});
module.exports = __toCommonJS(eta_tree_exports);
const GROUP_VALUE = "Wert";
const AREAS = [
  { test: /^hk\b|heizkreis/i, area: { id: "Heizkreise", name: "Heizkreise" } },
  { test: /fwm|warmwasser|^ww\b|boiler/i, area: { id: "Warmwasser", name: "Warmwasser" } },
  { test: /puffer/i, area: { id: "Puffer", name: "Puffer" } },
  { test: /lager|pellet|austrag/i, area: { id: "Pelletslager", name: "Pelletslager" } },
  { test: /kessel|absch|feuer|brenner/i, area: { id: "Kessel", name: "Kessel" } },
  { test: /^sys|diagnose/i, area: { id: "System", name: "System" } },
  { test: /solar/i, area: { id: "Solar", name: "Solar" } }
];
const OTHER = { id: "Sonstiges", name: "Sonstiges" };
const FUB_NAMES = {
  "Part.-Absch.": "Partikelabscheider",
  "LagerUm.": "Lagerumschaltung",
  Sys: "System"
};
function areaFor(fub) {
  return AREAS.find((entry) => entry.test.test(fub))?.area ?? OTHER;
}
function readableFub(fub) {
  return FUB_NAMES[fub] ?? fub;
}
function idSegment(name) {
  return name.replaceAll("\xE4", "ae").replaceAll("\xF6", "oe").replaceAll("\xFC", "ue").replaceAll("\xC4", "Ae").replaceAll("\xD6", "Oe").replaceAll("\xDC", "Ue").replaceAll("\xDF", "ss").replaceAll("\xB0", "").replaceAll("%", "Prozent").replace(/[^A-Za-z0-9-]+/g, "_").replace(/_+/g, "_").replace(/^[_-]+|[_-]+$/g, "");
}
function buildTree(entries) {
  const nodes = [];
  const states = [];
  const taken = /* @__PURE__ */ new Map();
  const idOfUri = /* @__PURE__ */ new Map();
  const fubIds = /* @__PURE__ */ new Map();
  const groups = new Set(entries.map((entry) => entry.parent).filter((uri) => uri != null));
  const claim = (parentId, wanted) => {
    const used = taken.get(parentId) ?? /* @__PURE__ */ new Set();
    taken.set(parentId, used);
    const base = wanted || "Wert";
    let segment = base;
    for (let n = 2; used.has(segment); n += 1) {
      segment = `${base}_${n}`;
    }
    used.add(segment);
    return parentId ? `${parentId}.${segment}` : segment;
  };
  const fubNode = (fub) => {
    const known = fubIds.get(fub);
    if (known) {
      return known;
    }
    const area = areaFor(fub);
    if (!taken.get("")?.has(area.id)) {
      claim("", area.id);
      nodes.push({ id: area.id, name: area.name, type: "folder", native: {} });
    }
    const id = claim(area.id, idSegment(readableFub(fub)));
    nodes.push({ id, name: readableFub(fub), type: "device", native: { etaName: fub } });
    fubIds.set(fub, id);
    return id;
  };
  for (const entry of entries) {
    const fub = entry.path[0] ?? "ETA";
    const parentId = entry.parent && idOfUri.get(entry.parent) || fubNode(fub);
    const id = claim(parentId, idSegment(entry.name) || entry.uri.split("/").pop() || "");
    idOfUri.set(entry.uri, id);
    if (groups.has(entry.uri)) {
      nodes.push({ id, name: entry.name, type: "channel", native: { uri: entry.uri, path: entry.path } });
      states.push({
        id: claim(id, GROUP_VALUE),
        uri: entry.uri,
        name: entry.name,
        path: entry.path,
        group: true
      });
    } else {
      states.push({ id, uri: entry.uri, name: entry.name, path: entry.path, group: false });
    }
  }
  return { nodes, states };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GROUP_VALUE,
  areaFor,
  buildTree,
  idSegment,
  readableFub
});
//# sourceMappingURL=eta-tree.js.map
