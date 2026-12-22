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
var eta_types_exports = {};
__export(eta_types_exports, {
  EtaResponseError: () => EtaResponseError
});
module.exports = __toCommonJS(eta_types_exports);
class EtaResponseError extends Error {
  status;
  detail;
  constructor(status, detail) {
    super(detail);
    this.name = "EtaResponseError";
    this.status = status;
    this.detail = detail;
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  EtaResponseError
});
//# sourceMappingURL=eta-types.js.map
