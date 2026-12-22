import { XMLParser } from "fast-xml-parser";
import { EtaResponseError } from "./eta-types";
import type { EtaFault, EtaMenuEntry, EtaValue, EtaVarInfo } from "./eta-types";
import { tryNormalizeAddress } from "./eta-values";

const ARRAY_TAGS = new Set(["vars", "fub", "object", "variable", "error", "value", "varset"]);

const parser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: "",
	removeNSPrefix: true,
	textNodeName: "#text",
	trimValues: true,
	parseTagValue: false,
	parseAttributeValue: false,
	isArray: (tagName, _path, _isLeaf, isAttribute) => !isAttribute && ARRAY_TAGS.has(tagName),
});

export type EtaNode = Record<string, unknown>;

export function parseDocument(xml: string, status: number): EtaNode {
	let parsed: unknown;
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
		throw new EtaResponseError(status, message);
	}
	if (status >= 400) {
		throw new EtaResponseError(status, `HTTP ${status}`);
	}
	return eta;
}

export function assertSuccess(doc: EtaNode): void {
	if (doc.success == null) {
		throw new Error("ETA response was not acknowledged");
	}
}

export function parseMenu(doc: EtaNode): EtaMenuEntry[] {
	const entries: EtaMenuEntry[] = [];
	const seen = new Set<string>();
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

export function parseErrors(doc: EtaNode): EtaFault[] {
	const faults: EtaFault[] = [];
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
				description: textOf(node),
			});
		}
	}
	return faults;
}

export function parseValue(doc: EtaNode): EtaValue {
	const record = asRecord(asArray(doc.value)[0]);
	if (!record) {
		throw new Error("ETA response has no value");
	}
	return parseValueNode(record);
}

export function parseVarset(doc: EtaNode): Map<string, EtaValue> {
	const values = new Map<string, EtaValue>();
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

export function parseVarsetNames(doc: EtaNode): string[] {
	const names: string[] = [];
	for (const node of asArray(doc.vars)) {
		const record = asRecord(node);
		const uri = record ? stringAttr(record, "uri") : "";
		const parts = uri.split("/").filter(part => part.length > 0);
		if (parts.length >= 3 && parts[parts.length - 2] === "vars") {
			names.push(parts[parts.length - 1]);
		}
	}
	return [...new Set(names)];
}

export function parseVarInfo(doc: EtaNode): EtaVarInfo {
	const variable = asRecord(asArray(asRecord(doc.varInfo)?.variable)[0]);
	if (!variable) {
		throw new Error("ETA response has no variable info");
	}
	const valid = asRecord(variable.validValues) ?? {};
	const options = asArray(valid.value).flatMap(option => {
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
		options,
	};
}

function parseValueNode(record: EtaNode): EtaValue {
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
		textOffset: positiveInt(record.advTextOffset, 0),
	};
}

function walkObjects(
	nodes: unknown[],
	ancestors: string[],
	parent: string | null,
	into: EtaMenuEntry[],
	seen: Set<string>,
): void {
	for (const node of nodes) {
		const record = asRecord(node);
		if (!record) {
			continue;
		}
		const name = stringAttr(record, "name");
		const path = name ? [...ancestors, name] : ancestors;
		const uri = tryNormalizeAddress(stringAttr(record, "uri"));
		if (uri && !seen.has(uri)) {
			seen.add(uri);
			into.push({ uri, name, path, parent });
		}
		walkObjects(asArray(record.object), path, uri ?? parent, into, seen);
	}
}

function addressOf(record: EtaNode): string {
	const uri = tryNormalizeAddress(stringAttr(record, "uri"));
	if (!uri) {
		throw new Error("ETA response has no variable address");
	}
	return uri;
}

function readError(eta: EtaNode): string | null {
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

function elementText(value: unknown): string {
	if (typeof value === "string") {
		return value.trim();
	}
	const record = asRecord(value);
	return record ? textOf(record) : "";
}

function readOptionalNumber(value: unknown): number | null {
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

function positiveInt(value: unknown, fallback: number): number {
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed < 0) {
		return fallback;
	}
	return parsed;
}

function stringAttr(record: EtaNode, key: string): string {
	return scalarText(record[key]);
}

function textOf(record: EtaNode): string {
	return scalarText(record["#text"]);
}

function scalarText(value: unknown): string {
	if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
		return String(value).trim();
	}
	return "";
}

function asArray(value: unknown): unknown[] {
	if (value == null) {
		return [];
	}
	return Array.isArray(value) ? value : [value];
}

function asRecord(value: unknown): EtaNode | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		return null;
	}
	return value as EtaNode;
}
