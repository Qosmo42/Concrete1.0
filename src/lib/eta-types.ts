export interface EtaOption {
	raw: number;
	label: string;
}

export interface EtaVarInfo {
	uri: string;
	name: string;
	type: string;
	unit: string;
	scale: number;
	writable: boolean;
	min: number | null;
	max: number | null;
	options: EtaOption[];
}

export interface EtaValue {
	uri: string;
	raw: number;
	text: string;
	unit: string;
	scale: number;
	decPlaces: number;
	textOffset: number;
}

export interface EtaReading {
	uri: string;
	value: number | string | boolean | null;
	text: string;
	unit: string;
}

export interface EtaFault {
	source: string;
	message: string;
	priority: string;
	time: string | null;
	description: string;
}

export interface EtaMenuEntry {
	uri: string;
	name: string;
	path: string[];
	parent: string | null;
}

export class EtaResponseError extends Error {
	public readonly status: number;
	public readonly detail: string;

	public constructor(status: number, detail: string) {
		super(detail);
		this.name = "EtaResponseError";
		this.status = status;
		this.detail = detail;
	}
}
