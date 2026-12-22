import assert from "node:assert/strict";
import { commonTypeFor, encodeWrite, kindOf, roleFor, toReading } from "./eta-values";
import type { EtaValue, EtaVarInfo } from "./eta-types";

const temperature: EtaValue = {
	uri: "264/10241/0/11127/0",
	raw: 51,
	text: "5,1",
	unit: "°C",
	scale: 10,
	decPlaces: 1,
	textOffset: 0,
};

describe("ETA values", () => {
	it("scales a numeric reading and drops unavailable text", () => {
		assert.equal(toReading(temperature).value, 5.1);
		assert.equal(toReading({ ...temperature, text: "xxx", raw: 0 }).value, null);
	});

	it("writes the raw boiler value and rejects a read-only variable", () => {
		const info: EtaVarInfo = {
			uri: temperature.uri,
			name: "Außentemperaturfühler",
			type: "NUMERIC",
			unit: "°C",
			scale: 10,
			writable: true,
			min: 0,
			max: 1000,
			options: [],
		};
		assert.equal(encodeWrite(info, 5.1), 51);
		assert.throws(() => encodeWrite({ ...info, writable: false }, 5.1), /read-only/);
	});

	const pump: EtaVarInfo = {
		uri: "264/10101/0/0/12080",
		name: "Pumpe",
		type: "TEXT",
		unit: "",
		scale: 1,
		writable: true,
		min: null,
		max: null,
		options: [
			{ raw: 1802, label: "Aus" },
			{ raw: 1803, label: "Ein" },
		],
	};
	const raw = (value: number, text: string, extra: Partial<EtaValue> = {}): EtaValue => ({
		uri: pump.uri,
		raw: value,
		text,
		unit: "",
		scale: 1,
		decPlaces: 0,
		textOffset: 0,
		...extra,
	});

	it("reads Aus/Ein lists as booleans and writes them back as codes", () => {
		assert.equal(kindOf(pump), "boolean");
		assert.equal(toReading(raw(1803, "Ein"), pump).value, true);
		assert.equal(toReading(raw(1802, "Aus"), pump).value, false);
		assert.equal(encodeWrite(pump, true), 1803);
		assert.equal(encodeWrite(pump, false), 1802);
		assert.equal(encodeWrite(pump, "Ein"), 1803);
		const multi = { ...pump, options: [...pump.options, { raw: 1804, label: "Verriegelt" }] };
		assert.equal(kindOf(multi), "option");
		assert.equal(toReading(raw(1804, "Verriegelt"), multi).value, "Verriegelt");
	});

	it("keeps time slots, dates and empty values as text", () => {
		const slot = { ...pump, type: "TIMESLOT", options: [] };
		assert.equal(toReading(raw(0, "06:00 - 22:00 50", { unit: "°C" }), slot).value, "06:00 - 22:00 50");
		assert.equal(kindOf(slot), "text");
		assert.throws(() => encodeWrite(slot, 1), /time interval/);
		const date = { ...pump, type: "DEFAULT", options: [] };
		assert.equal(toReading(raw(1.78654e9, "12.08.2026 12:31:11"), date).value, "12.08.2026 12:31:11");
		assert.equal(kindOf(date, "12.08.2026 12:31:11"), "date");
		assert.equal(toReading(raw(0, ""), date).value, null);
	});

	it("keeps the precision the scale carries", () => {
		assert.equal(toReading({ ...temperature, raw: 245, text: "25", decPlaces: 0 }).value, 24.5);
		assert.equal(toReading(raw(3196730, "887h 58m", { unit: "s" })).value, 3196730);
	});

	it("picks roles and types by kind", () => {
		assert.equal(roleFor("boolean", "", true), "switch");
		assert.equal(roleFor("boolean", "", false), "indicator");
		assert.equal(roleFor("number", "s", false), "value.interval");
		assert.equal(commonTypeFor("boolean"), "boolean");
		assert.equal(commonTypeFor("date"), "string");
	});
});
