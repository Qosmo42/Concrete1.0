import type { EtaReading, EtaValue, EtaVarInfo } from "./eta-types";

const UNAVAILABLE = new Set(["xxx", "---"]);

/** Two-option lists the boiler uses as switches, listed as [false, true]. */
const BOOLEAN_PAIRS: [string, string][] = [
	["Aus", "Ein"],
	["Nein", "Ja"],
	["Nicht invertiert", "Invertiert"],
];

const DATE_TEXT = /^\d{2}\.\d{2}\.\d{4}( \d{2}:\d{2}(:\d{2})?)?$/;
const TIMESLOT_TEXT = /^\d{2}:\d{2} - \d{2}:\d{2}/;

export type EtaKind = "boolean" | "option" | "text" | "date" | "number";

export function booleanCodes(info: EtaVarInfo | undefined): { off: number; on: number } | null {
	if (info?.options.length !== 2) {
		return null;
	}
	const [first, second] = info.options;
	const pair = BOOLEAN_PAIRS.find(([off, on]) => first.label === off && second.label === on);
	return pair ? { off: first.raw, on: second.raw } : null;
}

/** Classifies a variable from its info and, where the info says nothing, from a sample of its display text. */
export function kindOf(info: EtaVarInfo | undefined, text = ""): EtaKind {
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

export function normalizeAddress(uri: string): string {
	const parts = uri
		.trim()
		.split("/")
		.filter(part => part.length > 0);
	const tail = parts.slice(-5);
	if (tail.length !== 5 || tail.some(part => !/^\d+$/.test(part))) {
		throw new Error(`Not an ETA variable address: ${uri}`);
	}
	return tail.join("/");
}

export function tryNormalizeAddress(uri: string): string | null {
	try {
		return normalizeAddress(uri);
	} catch {
		return null;
	}
}

export function toReading(value: EtaValue, info?: EtaVarInfo): EtaReading {
	const unit = value.unit || info?.unit || "";
	const text = value.text.trim();
	if (text === "" || UNAVAILABLE.has(text)) {
		return { uri: value.uri, value: null, text: value.text, unit };
	}
	const codes = booleanCodes(info);
	if (codes && (value.raw === codes.on || value.raw === codes.off)) {
		return { uri: value.uri, value: value.raw === codes.on, text: value.text, unit };
	}
	const option = info?.options.find(item => item.raw === value.raw);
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
	const numeric = Math.round((value.raw / scale) * factor) / factor;
	return { uri: value.uri, value: numeric, text: value.text, unit };
}

export function encodeWrite(info: EtaVarInfo, value: unknown): number {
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

export function roleFor(kind: EtaKind, unit: string, writable: boolean): string {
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
	if (unit === "°C") {
		return writable ? "level.temperature" : "value.temperature";
	}
	if (unit === "s") {
		return writable ? "level.timer" : "value.interval";
	}
	return writable ? "level" : "value";
}

export function commonTypeFor(kind: EtaKind): ioBroker.CommonType {
	if (kind === "boolean") {
		return "boolean";
	}
	return kind === "number" ? "number" : "string";
}

function encodeOption(info: EtaVarInfo, value: unknown): number {
	if (typeof value === "string") {
		const match = info.options.find(option => option.label === value);
		if (!match) {
			throw new Error(`${JSON.stringify(value)} is not a valid option for ${info.name}`);
		}
		return match.raw;
	}
	if (typeof value === "number" && info.options.some(option => option.raw === value)) {
		return value;
	}
	throw new Error(`${info.name} expects an option label or code`);
}

function coerceNumber(value: unknown): number {
	if (typeof value === "number") {
		return value;
	}
	if (typeof value === "string") {
		return Number(value.trim().replace(",", "."));
	}
	return Number.NaN;
}
