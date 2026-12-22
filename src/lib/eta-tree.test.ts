import assert from "node:assert/strict";
import { areaFor, buildTree, idSegment } from "./eta-tree";
import type { EtaMenuEntry } from "./eta-types";

const menu: EtaMenuEntry[] = [
	{ uri: "264/10241/0/0/10990", name: "Außentemperatur", path: ["Sys", "Außentemperatur"], parent: null },
	{
		uri: "264/10241/0/11127/0",
		name: "Außentemperaturfühler",
		path: ["Sys", "Außentemperatur", "Außentemperaturfühler"],
		parent: "264/10241/0/0/10990",
	},
	{
		uri: "264/10571/0/0/19439",
		name: "Partikelabscheider",
		path: ["Part.-Absch.", "Partikelabscheider"],
		parent: null,
	},
	{
		uri: "264/10571/14912/0/0",
		name: "Abscheider Netzteil",
		path: ["Part.-Absch.", "Partikelabscheider", "Abscheider Netzteil"],
		parent: "264/10571/0/0/19439",
	},
	{
		uri: "264/10571/14913/0/0",
		name: "Abscheider Netzteil",
		path: ["Part.-Absch.", "Partikelabscheider", "Abscheider Netzteil"],
		parent: "264/10571/0/0/19439",
	},
	{ uri: "264/10101/0/0/12111", name: "Vorlauf bei -10°C", path: ["HK Haus", "Vorlauf bei -10°C"], parent: null },
];

describe("ETA tree", () => {
	it("sorts function blocks into areas", () => {
		assert.equal(areaFor("Kessel").id, "Kessel");
		assert.equal(areaFor("Part.-Absch.").id, "Kessel");
		assert.equal(areaFor("LagerUm.").id, "Pelletslager");
		assert.equal(areaFor("PufferFlex").id, "Puffer");
		assert.equal(areaFor("HK Lüftung").id, "Heizkreise");
		assert.equal(areaFor("FWM links").id, "Warmwasser");
		assert.equal(areaFor("US FWM").id, "Warmwasser");
		assert.equal(areaFor("Sys").id, "System");
		assert.equal(areaFor("Diagnose").id, "System");
	});

	it("turns menu names into readable id segments", () => {
		assert.equal(idSegment("Außentemperaturfühler"), "Aussentemperaturfuehler");
		assert.equal(idSegment("Vorlauf bei -10°C"), "Vorlauf_bei_-10C");
		assert.equal(idSegment("Part.-Absch."), "Part_-Absch");
	});

	it("nests datapoints under area, function block and menu groups", () => {
		const tree = buildTree(menu);
		const ids = tree.states.map(state => state.id);
		assert.deepEqual(ids, [
			"System.System.Aussentemperatur.Wert",
			"System.System.Aussentemperatur.Aussentemperaturfuehler",
			"Kessel.Partikelabscheider.Partikelabscheider.Wert",
			"Kessel.Partikelabscheider.Partikelabscheider.Abscheider_Netzteil",
			"Kessel.Partikelabscheider.Partikelabscheider.Abscheider_Netzteil_2",
			"Heizkreise.HK_Haus.Vorlauf_bei_-10C",
		]);
		const devices = tree.nodes.filter(node => node.type === "device").map(node => node.name);
		assert.deepEqual(devices, ["System", "Partikelabscheider", "HK Haus"]);
		assert.equal(new Set(ids).size, ids.length);
	});
});
