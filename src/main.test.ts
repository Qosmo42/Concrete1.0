import assert from "node:assert/strict";
import { VARSET_PREFIX } from "./lib/eta-client";

describe("ETA adapter", () => {
	it("uses a variable-set prefix that cannot collide with smarthome", () => {
		assert.equal(VARSET_PREFIX, "iobrokereta");
		assert.notEqual(VARSET_PREFIX, "smarthome");
	});
});
