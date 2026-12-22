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
var eta_client_exports = {};
__export(eta_client_exports, {
  EtaClient: () => EtaClient,
  VARSET_PREFIX: () => VARSET_PREFIX
});
module.exports = __toCommonJS(eta_client_exports);
var import_eta_xml = require("./eta-xml");
var import_eta_types = require("./eta-types");
const VARSET_PREFIX = "iobrokereta";
const CHUNK_SIZE = 120;
const PROTECTED_VARSET = "smarthome";
class EtaClient {
  baseUrl;
  timeoutMs;
  queue = Promise.resolve();
  chunks = [];
  individual = [];
  preparedFor = null;
  closed = false;
  constructor(options) {
    const host = options.host.replace(/^https?:\/\//, "").replace(/\/+$/, "");
    this.baseUrl = `http://${host}:${options.port}`;
    this.timeoutMs = options.timeoutMs;
  }
  close() {
    this.closed = true;
  }
  menu() {
    return this.enqueue(async () => (0, import_eta_xml.parseMenu)(await this.request("GET", "/user/menu")));
  }
  errors() {
    return this.enqueue(async () => (0, import_eta_xml.parseErrors)(await this.request("GET", "/user/errors")));
  }
  varInfo(address) {
    return this.enqueue(async () => (0, import_eta_xml.parseVarInfo)(await this.request("GET", `/user/varinfo/${address}`)));
  }
  read(addresses) {
    return this.enqueue(() => this.readUnlocked(addresses));
  }
  write(address, raw) {
    return this.enqueue(async () => {
      (0, import_eta_xml.assertSuccess)(
        await this.request("POST", `/user/var/${address}`, new URLSearchParams({ value: String(raw) }))
      );
      return (0, import_eta_xml.parseValue)(await this.request("GET", `/user/var/${address}`));
    });
  }
  releaseSets() {
    return this.enqueue(async () => {
      await this.dropOwnSetsUnlocked();
      this.chunks = [];
      this.individual = [];
      this.preparedFor = null;
    });
  }
  async readUnlocked(addresses) {
    if (!sameAddresses(this.preparedFor ?? [], addresses)) {
      await this.prepareUnlocked(addresses);
    }
    const values = /* @__PURE__ */ new Map();
    try {
      await this.readChunksUnlocked(values);
    } catch (error) {
      if (!isMissingVarset(error)) {
        throw error;
      }
      this.preparedFor = null;
      await this.prepareUnlocked(addresses);
      await this.readChunksUnlocked(values);
    }
    for (const address of this.individual) {
      try {
        values.set(address, (0, import_eta_xml.parseValue)(await this.request("GET", `/user/var/${address}`)));
      } catch (error) {
        if (!(error instanceof import_eta_types.EtaResponseError)) {
          throw error;
        }
      }
    }
    return values;
  }
  async readChunksUnlocked(values) {
    for (const chunk of this.chunks) {
      for (const [uri, value] of (0, import_eta_xml.parseVarset)(await this.request("GET", `/user/vars/${chunk.name}`))) {
        values.set(uri, value);
      }
    }
  }
  async prepareUnlocked(addresses) {
    await this.dropOwnSetsUnlocked();
    this.chunks = [];
    this.individual = [];
    let index = 0;
    let pending = [...addresses];
    while (pending.length > 0) {
      const slice = pending.slice(0, CHUNK_SIZE);
      pending = pending.slice(CHUNK_SIZE);
      const name = `${VARSET_PREFIX}${index}`;
      index += 1;
      (0, import_eta_xml.assertSuccess)(await this.request("PUT", `/user/vars/${name}`));
      const accepted = [];
      for (const address of slice) {
        try {
          (0, import_eta_xml.assertSuccess)(await this.request("PUT", `/user/vars/${name}/${address}`));
          accepted.push(address);
        } catch (error) {
          if (error instanceof import_eta_types.EtaResponseError && isNotAddable(error.detail)) {
            this.individual.push(address);
            continue;
          }
          if (accepted.length > 0) {
            pending = [address, ...slice.slice(slice.indexOf(address) + 1), ...pending];
            break;
          }
          throw error;
        }
      }
      if (accepted.length > 0) {
        this.chunks.push({ name, addresses: accepted });
      } else {
        await this.deleteSetUnlocked(name);
      }
    }
    this.preparedFor = [...addresses];
  }
  async dropOwnSetsUnlocked() {
    let names = this.chunks.map((chunk) => chunk.name);
    try {
      names = (0, import_eta_xml.parseVarsetNames)(await this.request("GET", "/user/vars"));
    } catch {
    }
    for (const name of names) {
      if (name === PROTECTED_VARSET || !name.startsWith(VARSET_PREFIX)) {
        continue;
      }
      await this.deleteSetUnlocked(name);
    }
  }
  async deleteSetUnlocked(name) {
    if (name === PROTECTED_VARSET || !name.startsWith(VARSET_PREFIX)) {
      return;
    }
    try {
      (0, import_eta_xml.assertSuccess)(await this.request("DELETE", `/user/vars/${name}`));
    } catch (error) {
      if (!isMissingVarset(error)) {
        throw error;
      }
    }
  }
  enqueue(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => void 0,
      () => void 0
    );
    return run;
  }
  async request(method, path, body) {
    if (this.closed) {
      throw new Error("ETA client is closed");
    }
    let response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        body,
        headers: body ? { "content-type": "application/x-www-form-urlencoded" } : void 0,
        signal: AbortSignal.timeout(this.timeoutMs)
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "request failed";
      throw new Error(`Cannot reach ETA at ${this.baseUrl}: ${detail}`);
    }
    return (0, import_eta_xml.parseDocument)(await response.text(), response.status);
  }
}
function sameAddresses(left, right) {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((value, index) => value === right[index]);
}
function isNotAddable(message) {
  return message === "Invalid permission" || message.startsWith("Can not add");
}
function isMissingVarset(error) {
  return error instanceof import_eta_types.EtaResponseError && (error.status === 404 || error.detail.includes("not available"));
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  EtaClient,
  VARSET_PREFIX
});
//# sourceMappingURL=eta-client.js.map
