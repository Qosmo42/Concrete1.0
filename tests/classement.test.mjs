import { evaluate } from "../src/engine.js";
import { DEFAULT_SETTINGS } from "../src/cards.js";
import assert from "node:assert";
import fs from "node:fs";
const feed = JSON.parse(fs.readFileSync(new URL("./fixtures/offres-exemple.json", import.meta.url))).offers;
const wd = new Date("2026-12-16T12:00:00");
const s = (owned, extra={}) => ({ ...DEFAULT_SETTINGS, ownedCards: owned, ...extra });
const offers = [...DEFAULT_SETTINGS.myOffers, ...feed];
const ev = (owned, ctx, o=offers, extra) => evaluate(s(owned, extra), { currency:"EUR", amexStatus:"seen", amountEur:100, date:wd, ...ctx }, o);
assert.equal(DEFAULT_SETTINGS.mileValueCents, undefined);

// EUR : Amex Gold 80 > Standard 10
let r = ev(["revolut_standard","amex_gold"], {host:"fnac.com"});
assert.equal(r.best.card.id,"amex_gold"); assert.equal(r.deltaMiles,70);
// USD : on reste sur les miles → Amex gagne, avec un avertissement de frais
r = ev(["revolut_standard","amex_gold"], {host:"amazon.com",currency:"USD"});
assert.equal(r.best.card.id,"amex_gold"); assert.ok(r.warning.includes("2,50 €"));
// Égalité de miles : AF KLM 50 vs Metal 50 en USD → Metal (sans frais)
r = ev(["amex_afklm","revolut_metal"], {host:"shop.com",currency:"USD"});
assert.equal(r.best.card.id,"revolut_metal");
// Ultra 100 > Gold 80
r = ev(["revolut_ultra","amex_gold"], {host:"fnac.com"}); assert.equal(r.best.card.id,"revolut_ultra");
// Boost x20 (offre fictive)
r = ev(["revolut_ultra","amex_gold"], {host:"boutique-exemple.fr"}); assert.equal(r.best.miles,2100); assert.equal(r.deltaMiles,2020);
// Bonus fixe : 2000 points MR dès 250 € → 1600 miles + 200
const g=[{id:"g",merchant:"Guerlain",domains:["guerlain.com"],issuer:"amex",bonusPoints:2000,minSpendEur:250,via:"app"}];
r = ev(["amex_gold","revolut_metal"], {host:"guerlain.com",amountEur:250}, g);
assert.equal(r.best.card.id,"amex_gold"); assert.equal(r.best.miles,200+1600); assert.ok(r.warning.includes("Inscris"));
r = ev(["amex_gold"], {host:"guerlain.com",amountEur:200}, g); assert.equal(r.best.bonusMiles,0);
// Revolut Pay x2
r = ev(["revolut_standard"], {host:"shop.fr",revolutPay:true}); assert.equal(r.best.miles,20);
// Boost x15 Metal = 750
r = ev(["revolut_metal"], {host:"ancienne-offre.fr"}); assert.equal(r.best.miles,800);
// Plafond
r = ev(["revolut_ultra"], {host:"x.fr",amountEur:300}, [{id:"c",merchant:"X",domains:["x.fr"],issuer:"revolut",rates:{revolut_ultra:20},spendCapEur:200,via:"app"}]);
assert.equal(r.best.miles,4300);   // 300 de base + 200 € × 20 de boost
// Amex refusée
r = ev(["revolut_standard","amex_platinum"], {host:"x.fr",amexStatus:"refused"}); assert.equal(r.best.card.issuer,"revolut");
console.log("OK – classement en miles");
