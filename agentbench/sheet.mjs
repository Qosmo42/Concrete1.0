// Build a contact sheet: rows = sessions, columns = given shot names.
import { chromium } from "playwright-core";
import fs from "node:fs";
const [out, cols, ...dirs] = process.argv.slice(2);
const split = (x) => { const [a, b] = x.split("="); return [a, b || a]; };
const names = cols.split(",").map(split);
const img = (p) => fs.existsSync(p) ? `<img src="data:image/png;base64,${fs.readFileSync(p).toString("base64")}">` : `<div class=miss>missing</div>`;
let html = `<style>body{margin:0;font:14px sans-serif;background:#fff}table{border-collapse:collapse}td{padding:4px;vertical-align:top}img{width:400px;display:block}th{text-align:left;padding:4px 8px;font-size:15px}.miss{width:400px;height:250px;background:#eee}</style><table><tr><th></th>${names.map(([,l])=>`<th>${l}</th>`).join("")}</tr>`;
for (const [d, label] of dirs.map(split)) html += `<tr><th>${label === d ? d.split("/").pop() : label}</th>${names.map(([n])=>`<td>${img(`${d}/shots/${n}.png`)}</td>`).join("")}</tr>`;
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
await p.setContent(html + "</table>");
await p.screenshot({ path: out, fullPage: true });
await b.close();
