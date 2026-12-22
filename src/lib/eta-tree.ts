import type { EtaMenuEntry } from "./eta-types";

/** Segment for the value a menu group carries itself, e.g. the state of the particle separator. */
export const GROUP_VALUE = "Wert";

export interface TreeNode {
	id: string;
	name: string;
	type: "folder" | "device" | "channel";
	native: Record<string, unknown>;
}

export interface TreeState {
	id: string;
	uri: string;
	name: string;
	path: string[];
	group: boolean;
}

export interface EtaTree {
	nodes: TreeNode[];
	states: TreeState[];
}

interface Area {
	id: string;
	name: string;
}

const AREAS: { test: RegExp; area: Area }[] = [
	{ test: /^hk\b|heizkreis/i, area: { id: "Heizkreise", name: "Heizkreise" } },
	{ test: /fwm|warmwasser|^ww\b|boiler/i, area: { id: "Warmwasser", name: "Warmwasser" } },
	{ test: /puffer/i, area: { id: "Puffer", name: "Puffer" } },
	{ test: /lager|pellet|austrag/i, area: { id: "Pelletslager", name: "Pelletslager" } },
	{ test: /kessel|absch|feuer|brenner/i, area: { id: "Kessel", name: "Kessel" } },
	{ test: /^sys|diagnose/i, area: { id: "System", name: "System" } },
	{ test: /solar/i, area: { id: "Solar", name: "Solar" } },
];

const OTHER: Area = { id: "Sonstiges", name: "Sonstiges" };

const FUB_NAMES: Record<string, string> = {
	"Part.-Absch.": "Partikelabscheider",
	"LagerUm.": "Lagerumschaltung",
	Sys: "System",
};

export function areaFor(fub: string): Area {
	return AREAS.find(entry => entry.test.test(fub))?.area ?? OTHER;
}

export function readableFub(fub: string): string {
	return FUB_NAMES[fub] ?? fub;
}

export function idSegment(name: string): string {
	return name
		.replaceAll("ä", "ae")
		.replaceAll("ö", "oe")
		.replaceAll("ü", "ue")
		.replaceAll("Ä", "Ae")
		.replaceAll("Ö", "Oe")
		.replaceAll("Ü", "Ue")
		.replaceAll("ß", "ss")
		.replaceAll("°", "")
		.replaceAll("%", "Prozent")
		.replace(/[^A-Za-z0-9-]+/g, "_")
		.replace(/_+/g, "_")
		.replace(/^[_-]+|[_-]+$/g, "");
}

/**
 * Lays the ETA menu out as area, function block, menu groups, then values.
 * Siblings that read the same get a numeric suffix in menu order.
 */
export function buildTree(entries: EtaMenuEntry[]): EtaTree {
	const nodes: TreeNode[] = [];
	const states: TreeState[] = [];
	const taken = new Map<string, Set<string>>();
	const idOfUri = new Map<string, string>();
	const fubIds = new Map<string, string>();
	const groups = new Set(entries.map(entry => entry.parent).filter((uri): uri is string => uri != null));

	const claim = (parentId: string, wanted: string): string => {
		const used = taken.get(parentId) ?? new Set<string>();
		taken.set(parentId, used);
		const base = wanted || "Wert";
		let segment = base;
		for (let n = 2; used.has(segment); n += 1) {
			segment = `${base}_${n}`;
		}
		used.add(segment);
		return parentId ? `${parentId}.${segment}` : segment;
	};

	const fubNode = (fub: string): string => {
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
		const parentId = (entry.parent && idOfUri.get(entry.parent)) || fubNode(fub);
		const id = claim(parentId, idSegment(entry.name) || entry.uri.split("/").pop() || "");
		idOfUri.set(entry.uri, id);
		if (groups.has(entry.uri)) {
			nodes.push({ id, name: entry.name, type: "channel", native: { uri: entry.uri, path: entry.path } });
			states.push({
				id: claim(id, GROUP_VALUE),
				uri: entry.uri,
				name: entry.name,
				path: entry.path,
				group: true,
			});
		} else {
			states.push({ id, uri: entry.uri, name: entry.name, path: entry.path, group: false });
		}
	}
	return { nodes, states };
}
