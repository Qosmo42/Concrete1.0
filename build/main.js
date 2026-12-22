"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var utils = __toESM(require("@iobroker/adapter-core"));
var import_eta_client = require("./lib/eta-client");
var import_eta_tree = require("./lib/eta-tree");
var import_eta_values = require("./lib/eta-values");
const KEPT_IDS = ["info", "info.connection", "errors", "errors.count", "errors.text"];
class Eta extends utils.Adapter {
  client = null;
  timer;
  stopped = false;
  polling = false;
  states = [];
  byId = /* @__PURE__ */ new Map();
  groupStates = /* @__PURE__ */ new Set();
  infos = /* @__PURE__ */ new Map();
  lastValues = /* @__PURE__ */ new Map();
  units = /* @__PURE__ */ new Map();
  texts = /* @__PURE__ */ new Map();
  constructor(options = {}) {
    super({
      ...options,
      name: "eta"
    });
    this.on("ready", this.onReady.bind(this));
    this.on("stateChange", this.onStateChange.bind(this));
    this.on("unload", this.onUnload.bind(this));
  }
  async onReady() {
    await this.setState("info.connection", false, true);
    const host = String(this.config.host || "").trim();
    const port = Number(this.config.port) || 8080;
    if (!host) {
      this.log.error("ETA host is not configured");
      return;
    }
    this.client = new import_eta_client.EtaClient({ host, port, timeoutMs: 1e4 });
    this.subscribeStates("*");
    await this.refresh(true);
  }
  async refresh(discover) {
    if (this.stopped || !this.client || this.polling) {
      return;
    }
    this.polling = true;
    try {
      if (discover || this.states.length === 0) {
        await this.ensureObjects(await this.client.menu());
        this.log.info(`ETA menu contains ${this.states.length} datapoints`);
      }
      const values = await this.client.read(this.states.map((state) => state.uri));
      for (const state of this.states) {
        const value = values.get(state.uri);
        if (!value) {
          continue;
        }
        if (state.group && !this.groupStates.has(state.id)) {
          if (value.text.trim() === "") {
            continue;
          }
          await this.createDatapoint(state, {});
          this.groupStates.add(state.id);
        }
        const reading = (0, import_eta_values.toReading)(value, this.infos.get(state.uri));
        if (value.unit) {
          this.units.set(state.uri, value.unit);
        }
        this.texts.set(state.uri, value.text);
        this.lastValues.set(state.id, reading.value);
        await this.setState(state.id, { val: reading.value, ack: true });
      }
      await this.publishErrors();
      await this.setState("info.connection", true, true);
      if (discover) {
        void this.loadVarInfos();
      }
    } catch (error) {
      await this.setState("info.connection", false, true);
      this.log.error(`ETA poll failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.polling = false;
      this.scheduleNext();
    }
  }
  scheduleNext() {
    if (this.stopped) {
      return;
    }
    const seconds = Math.max(10, Number(this.config.pollInterval) || 30);
    this.timer = this.setTimeout(() => {
      void this.refresh(false);
    }, seconds * 1e3);
  }
  async ensureObjects(menu) {
    const tree = (0, import_eta_tree.buildTree)(menu);
    this.states = tree.states;
    this.byId.clear();
    for (const state of tree.states) {
      this.byId.set(state.id, state);
    }
    for (const node of tree.nodes) {
      await this.extendObject(node.id, { type: node.type, common: { name: node.name }, native: node.native });
    }
    const existing = await this.getAdapterObjectsAsync();
    for (const obj of Object.values(existing)) {
      const native = obj.native;
      if (obj.type === "state" && native?.uri && native.info) {
        this.infos.set(native.uri, native.info);
      }
    }
    for (const state of tree.states) {
      if (!state.group) {
        await this.createDatapoint(state, existing);
      }
    }
    await this.removeStaleObjects(existing, [
      ...tree.nodes.map((node) => node.id),
      ...tree.states.map((state) => state.id)
    ]);
    await this.setObjectNotExistsAsync("errors", {
      type: "channel",
      common: { name: "St\xF6rungen" },
      native: {}
    });
    await this.setObjectNotExistsAsync("errors.count", {
      type: "state",
      common: {
        name: "Anzahl aktiver St\xF6rungen",
        type: "number",
        role: "value",
        read: true,
        write: false,
        def: 0
      },
      native: {}
    });
    await this.setObjectNotExistsAsync("errors.text", {
      type: "state",
      common: {
        name: "Aktive St\xF6rmeldungen",
        type: "string",
        role: "text",
        read: true,
        write: false,
        def: ""
      },
      native: {}
    });
  }
  async createDatapoint(state, existing) {
    const common = { name: state.name, desc: state.path.join(" \u203A ") };
    if (existing[`${this.namespace}.${state.id}`] || await this.getObjectAsync(state.id)) {
      await this.extendObject(state.id, { common, native: { uri: state.uri, path: state.path } });
      return;
    }
    await this.setObjectAsync(state.id, {
      type: "state",
      common: { ...common, type: "mixed", role: "value", read: true, write: false },
      native: { uri: state.uri, path: state.path }
    });
  }
  async removeStaleObjects(existing, ids) {
    const keep = /* @__PURE__ */ new Set([...KEPT_IDS, ...ids]);
    let removed = 0;
    const prefix = `${this.namespace}.`;
    for (const fullId of Object.keys(existing)) {
      const id = fullId.slice(prefix.length);
      if (fullId.startsWith(prefix) && !keep.has(id)) {
        await this.delObjectAsync(id);
        removed += 1;
      }
    }
    if (removed > 0) {
      this.log.info(`Removed ${removed} ETA objects that are no longer in the menu`);
    }
  }
  async loadVarInfos() {
    if (!this.client) {
      return;
    }
    let loaded = 0;
    for (const state of this.states) {
      if (this.stopped) {
        return;
      }
      if (state.group && !this.groupStates.has(state.id)) {
        continue;
      }
      try {
        const info = await this.client.varInfo(state.uri);
        this.infos.set(state.uri, info);
        await this.applyInfo(state, info);
        loaded += 1;
      } catch (error) {
        this.log.debug(
          `No variable info for ${state.uri}: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
    this.log.info(`Loaded variable info for ${loaded} ETA datapoints`);
  }
  async applyInfo(state, info) {
    const obj = await this.getObjectAsync(state.id);
    if (obj?.type !== "state") {
      return;
    }
    const kind = (0, import_eta_values.kindOf)(info, this.texts.get(state.uri));
    const writable = info.writable && kind !== "text" && kind !== "date";
    const unit = kind === "number" ? info.unit || this.units.get(state.uri) || "" : "";
    const scale = info.scale || 1;
    const { unit: _unit, min: _min, max: _max, states: _states, ...kept } = obj.common;
    const common = {
      ...kept,
      name: state.name,
      desc: state.path.join(" \u203A "),
      type: (0, import_eta_values.commonTypeFor)(kind),
      role: (0, import_eta_values.roleFor)(kind, unit, writable),
      read: true,
      write: writable
    };
    if (unit) {
      common.unit = unit;
    }
    if (kind === "boolean") {
      common.states = { true: info.options[1].label, false: info.options[0].label };
    } else if (kind === "option") {
      common.states = Object.fromEntries(info.options.map((option) => [option.label, option.label]));
    }
    await this.setObjectAsync(state.id, {
      type: "state",
      common,
      native: {
        uri: state.uri,
        path: state.path,
        writable,
        info,
        ...info.min != null ? { writeMin: info.min / scale } : {},
        ...info.max != null ? { writeMax: info.max / scale } : {}
      }
    });
  }
  async publishErrors() {
    if (!this.client) {
      return;
    }
    const faults = await this.client.errors();
    const text = faults.map((fault) => [fault.source, fault.message, fault.description].filter((part) => part.length > 0).join(": ")).join(" | ");
    await this.setState("errors.count", { val: faults.length, ack: true });
    await this.setState("errors.text", { val: text, ack: true });
  }
  onStateChange(id, state) {
    if (!state || state.ack) {
      return;
    }
    const shortId = id.startsWith(`${this.namespace}.`) ? id.slice(this.namespace.length + 1) : id;
    const target = this.byId.get(shortId);
    if (!target) {
      return;
    }
    void this.handleWrite(shortId, target.uri, state.val);
  }
  async handleWrite(id, uri, value) {
    const info = this.infos.get(uri);
    const previous = this.lastValues.get(id) ?? null;
    if (!this.client || !info) {
      this.log.warn(`Ignoring write to ${uri} until ETA variable info is loaded`);
      await this.setState(id, { val: previous, ack: true });
      return;
    }
    if (!info.writable || ["text", "date"].includes((0, import_eta_values.kindOf)(info, this.texts.get(uri)))) {
      this.log.warn(`Ignoring write to read-only ETA datapoint ${uri}`);
      await this.setState(id, { val: previous, ack: true });
      return;
    }
    try {
      const raw = (0, import_eta_values.encodeWrite)(info, value);
      const written = await this.client.write(uri, raw);
      const reading = (0, import_eta_values.toReading)(written, info);
      this.lastValues.set(id, reading.value);
      await this.setState(id, { val: reading.value, ack: true });
    } catch (error) {
      this.log.error(`ETA write ${uri} failed: ${error instanceof Error ? error.message : String(error)}`);
      await this.setState(id, { val: previous, ack: true });
    }
  }
  onUnload(callback) {
    this.stopped = true;
    if (this.timer) {
      this.clearTimeout(this.timer);
      this.timer = void 0;
    }
    const client = this.client;
    this.client = null;
    if (!client) {
      callback();
      return;
    }
    void client.releaseSets().catch((error) => {
      this.log.warn(
        `Could not remove ETA variable sets: ${error instanceof Error ? error.message : String(error)}`
      );
    }).finally(() => {
      client.close();
      callback();
    });
  }
}
if (require.main !== module) {
  module.exports = (options) => new Eta(options);
} else {
  (() => new Eta())();
}
//# sourceMappingURL=main.js.map
