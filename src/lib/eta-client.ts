import {
	assertSuccess,
	parseDocument,
	parseErrors,
	parseMenu,
	parseValue,
	parseVarInfo,
	parseVarset,
	parseVarsetNames,
	type EtaNode,
} from "./eta-xml";
import { EtaResponseError } from "./eta-types";
import type { EtaFault, EtaMenuEntry, EtaValue, EtaVarInfo } from "./eta-types";

export const VARSET_PREFIX = "iobrokereta";
const CHUNK_SIZE = 120;
const PROTECTED_VARSET = "smarthome";

export interface EtaClientOptions {
	host: string;
	port: number;
	timeoutMs: number;
}

interface VarChunk {
	name: string;
	addresses: string[];
}

export class EtaClient {
	private readonly baseUrl: string;
	private readonly timeoutMs: number;
	private queue: Promise<unknown> = Promise.resolve();
	private chunks: VarChunk[] = [];
	private individual: string[] = [];
	private preparedFor: string[] | null = null;
	private closed = false;

	public constructor(options: EtaClientOptions) {
		const host = options.host.replace(/^https?:\/\//, "").replace(/\/+$/, "");
		this.baseUrl = `http://${host}:${options.port}`;
		this.timeoutMs = options.timeoutMs;
	}

	public close(): void {
		this.closed = true;
	}

	public menu(): Promise<EtaMenuEntry[]> {
		return this.enqueue(async () => parseMenu(await this.request("GET", "/user/menu")));
	}

	public errors(): Promise<EtaFault[]> {
		return this.enqueue(async () => parseErrors(await this.request("GET", "/user/errors")));
	}

	public varInfo(address: string): Promise<EtaVarInfo> {
		return this.enqueue(async () => parseVarInfo(await this.request("GET", `/user/varinfo/${address}`)));
	}

	public read(addresses: string[]): Promise<Map<string, EtaValue>> {
		return this.enqueue(() => this.readUnlocked(addresses));
	}

	public write(address: string, raw: number): Promise<EtaValue> {
		return this.enqueue(async () => {
			assertSuccess(
				await this.request("POST", `/user/var/${address}`, new URLSearchParams({ value: String(raw) })),
			);
			return parseValue(await this.request("GET", `/user/var/${address}`));
		});
	}

	public releaseSets(): Promise<void> {
		return this.enqueue(async () => {
			await this.dropOwnSetsUnlocked();
			this.chunks = [];
			this.individual = [];
			this.preparedFor = null;
		});
	}

	private async readUnlocked(addresses: string[]): Promise<Map<string, EtaValue>> {
		if (!sameAddresses(this.preparedFor ?? [], addresses)) {
			await this.prepareUnlocked(addresses);
		}
		const values = new Map<string, EtaValue>();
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
				values.set(address, parseValue(await this.request("GET", `/user/var/${address}`)));
			} catch (error) {
				if (!(error instanceof EtaResponseError)) {
					throw error;
				}
			}
		}
		return values;
	}

	private async readChunksUnlocked(values: Map<string, EtaValue>): Promise<void> {
		for (const chunk of this.chunks) {
			for (const [uri, value] of parseVarset(await this.request("GET", `/user/vars/${chunk.name}`))) {
				values.set(uri, value);
			}
		}
	}

	private async prepareUnlocked(addresses: string[]): Promise<void> {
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
			assertSuccess(await this.request("PUT", `/user/vars/${name}`));
			const accepted: string[] = [];
			for (const address of slice) {
				try {
					assertSuccess(await this.request("PUT", `/user/vars/${name}/${address}`));
					accepted.push(address);
				} catch (error) {
					if (error instanceof EtaResponseError && isNotAddable(error.detail)) {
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

	private async dropOwnSetsUnlocked(): Promise<void> {
		let names: string[] = this.chunks.map(chunk => chunk.name);
		try {
			names = parseVarsetNames(await this.request("GET", "/user/vars"));
		} catch {
			// Fall back to the sets created in this process.
		}
		for (const name of names) {
			if (name === PROTECTED_VARSET || !name.startsWith(VARSET_PREFIX)) {
				continue;
			}
			await this.deleteSetUnlocked(name);
		}
	}

	private async deleteSetUnlocked(name: string): Promise<void> {
		if (name === PROTECTED_VARSET || !name.startsWith(VARSET_PREFIX)) {
			return;
		}
		try {
			assertSuccess(await this.request("DELETE", `/user/vars/${name}`));
		} catch (error) {
			if (!isMissingVarset(error)) {
				throw error;
			}
		}
	}

	private enqueue<T>(fn: () => Promise<T>): Promise<T> {
		const run = this.queue.then(fn, fn);
		this.queue = run.then(
			() => undefined,
			() => undefined,
		);
		return run;
	}

	private async request(method: string, path: string, body?: URLSearchParams): Promise<EtaNode> {
		if (this.closed) {
			throw new Error("ETA client is closed");
		}
		let response: Response;
		try {
			response = await fetch(`${this.baseUrl}${path}`, {
				method,
				body,
				headers: body ? { "content-type": "application/x-www-form-urlencoded" } : undefined,
				signal: AbortSignal.timeout(this.timeoutMs),
			});
		} catch (error) {
			const detail = error instanceof Error ? error.message : "request failed";
			throw new Error(`Cannot reach ETA at ${this.baseUrl}: ${detail}`);
		}
		return parseDocument(await response.text(), response.status);
	}
}

function sameAddresses(left: string[], right: string[]): boolean {
	if (left.length !== right.length) {
		return false;
	}
	return left.every((value, index) => value === right[index]);
}

function isNotAddable(message: string): boolean {
	return message === "Invalid permission" || message.startsWith("Can not add");
}

function isMissingVarset(error: unknown): boolean {
	return error instanceof EtaResponseError && (error.status === 404 || error.detail.includes("not available"));
}
