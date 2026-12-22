import assert from "node:assert/strict";
import {
	parseDocument,
	parseErrors,
	parseMenu,
	parseValue,
	parseVarInfo,
	parseVarset,
	parseVarsetNames,
} from "./eta-xml";

describe("ETA XML", () => {
	it("keeps the first menu path when a URI appears twice", () => {
		const menu = parseMenu(
			parseDocument(
				`<?xml version="1.0" encoding="utf-8"?>
<eta xmlns="http://www.eta.co.at/rest/v1" version="1.0">
 <menu uri="/user/menu">
  <fub uri="/40/10021" name="Kessel">
   <object uri="/40/10021/0/0/19402" name="Kessel">
    <object uri="/40/10021/0/11109/0" name="Kessel"/>
   </object>
   <object uri="/40/10021/0/0/10990" name="Eingänge">
    <object uri="/40/10021/0/11109/0" name="Kessel"/>
   </object>
  </fub>
 </menu>
</eta>`,
				200,
			),
		);
		assert.equal(menu.length, 3);
		assert.equal(menu.filter(entry => entry.uri === "40/10021/0/11109/0").length, 1);
		assert.deepEqual(menu[1]?.path, ["Kessel", "Kessel", "Kessel"]);
	});

	it("reads a scaled value, variable info, a variable set, and faults", () => {
		const value = parseValue(
			parseDocument(
				`<eta version="1.0" xmlns="http://www.eta.co.at/rest/v1"><value advTextOffset="0" unit="°C" uri="/user/var/40/10021/0/11109/0" strValue="60" scaleFactor="10" decPlaces="0">600</value></eta>`,
				200,
			),
		);
		assert.equal(value.raw, 600);
		assert.equal(value.scale, 10);

		const info = parseVarInfo(
			parseDocument(
				`<eta version="1.0" xmlns="http://www.eta.co.at/rest/v1"><varInfo uri="/user/varinfo/120/10111/0/0/12080"><variable advTextOffset="1802" unit="" uri="120/10111/0/0/12080" isWritable="1" scaleFactor="1" name="Ein/Aus Taste" fullName="Sonstiges &gt; Ein/Aus Taste" decPlaces="0"><type>TEXT</type><validValues><value strValue="Aus">1802</value><value strValue="Ein">1803</value></validValues></variable></varInfo></eta>`,
				200,
			),
		);
		assert.equal(info.writable, true);
		assert.equal(info.options[1]?.label, "Ein");

		const values = parseVarset(
			parseDocument(
				`<eta version="1.0" xmlns="http://www.eta.co.at/rest/v1"><vars uri="/user/vars/iobrokereta0"><variable scaleFactor="10" uri="264/10241/0/11127/0" advTextOffset="0" unit="°C" decPlaces="1" strValue="5,1">51</variable></vars></eta>`,
				200,
			),
		);
		assert.equal(values.get("264/10241/0/11127/0")?.raw, 51);

		const names = parseVarsetNames(
			parseDocument(
				`<eta xmlns="http://www.eta.co.at/rest/v1" version="1.0"><vars uri="/user/vars/iobrokereta0"/><vars uri="/user/vars/smarthome"/></eta>`,
				200,
			),
		);
		assert.deepEqual(names, ["iobrokereta0", "smarthome"]);

		const faults = parseErrors(
			parseDocument(
				`<eta version="1.0" xmlns="http://www.eta.co.at/rest/v1"><errors uri="/user/errors"><fub uri="/40/10021" name="Kessel"><error msg="Abgasfühler" priority="Error" time="2026-09-16 12:47:50">Fühler defekt</error></fub></errors></eta>`,
				200,
			),
		);
		assert.equal(faults.length, 1);
		assert.equal(faults[0]?.message, "Abgasfühler");
	});
});
