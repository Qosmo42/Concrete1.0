import test from "node:test";
import assert from "node:assert/strict";
import { generateProfiles, pilotSample } from "../src/profiles.mjs";
import { loadProject, defaultA11yProfiles } from "../src/project.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("profiles are reproducible and match the archetype counts", async () => {
  const { project, archetypes, a11yProfiles } = await loadProject(root, "demo");
  const a = generateProfiles({ archetypes, a11yProfiles, seed: 1, testData: project.testData });
  const b = generateProfiles({ archetypes, a11yProfiles, seed: 1, testData: project.testData });
  const c = generateProfiles({ archetypes, a11yProfiles, seed: 2, testData: project.testData });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map((p) => p.name), c.map((p) => p.name));
  assert.equal(a.length, archetypes.reduce((s, x) => s + x.count, 0));
  assert.equal(new Set(a.map((p) => p.name)).size, a.length, "names are unique");
  assert.ok(a.every((p) => p.email.endsWith("@example.com")), "test emails use the reserved example.com domain");
});

test("accessibility needs follow project.json counts", async () => {
  const { project, archetypes, a11yProfiles } = await loadProject(root, "demo");
  const people = generateProfiles({ archetypes, a11yProfiles, seed: 1 });
  const byMode = {};
  for (const p of people) if (p.a11y) byMode[p.a11y.mode] = (byMode[p.a11y.mode] ?? 0) + 1;
  assert.deepEqual(byMode, project.a11y);
  assert.equal(defaultA11yProfiles({ language: "es", a11y: { keyboard: 2 } })[0].label, "Solo teclado");
});

test("pilot sample covers different groups and respects n", async () => {
  const { project, archetypes, a11yProfiles } = await loadProject(root, "demo");
  const people = generateProfiles({ archetypes, a11yProfiles, seed: 1 });
  const s = pilotSample(people, 5);
  assert.equal(s.length, 5);
  assert.ok(new Set(s.map((p) => p.group)).size >= 3);
});

test("only a minority reads the fine print, and the prompt tells each person which kind they are", async () => {
  const { project, archetypes, a11yProfiles } = await loadProject(root, "demo");
  const people = generateProfiles({ archetypes, a11yProfiles, seed: 1, testData: project.testData });
  const readers = people.filter((p) => p.readsFinePrint);
  assert.ok(readers.length < people.length / 2, "most people do not read privacy policies");
  const skeptics = people.filter((p) => p.archetype === "skeptic");
  assert.ok(skeptics.filter((p) => p.readsFinePrint).length >= skeptics.length / 2, "sceptics usually do");
  for (const lang of ["en", "es"]) {
    const T = (await import(`../src/i18n/${lang}.mjs`)).default;
    const card = (p) => T.agent.personaCard(p, project);
    assert.match(card(readers[0] ?? skeptics[0]), lang === "en" ? /reads the privacy policy|are the kind of person who reads/i : /leen la política/);
    const non = people.find((p) => !p.readsFinePrint);
    assert.match(card(non), lang === "en" ? /do NOT read privacy policies/ : /NO lees políticas/);
    const head = T.agent.systemHead({ ...project, focus: ["forms look consistent"] });
    assert.match(head, /forms look consistent/);
    assert.doesNotMatch(head, /privacy, contact…\) before deciding|privacidad, contacto…\) antes de decidir/);
  }
});
