import assert from 'assert';
import path from 'path';
import { readFileSync } from 'fs';
import { merge, getNode as get, parsePath as parse, compilePath as compile, Op, JsonValue } from '../src/index';

interface Fixture {
  description: string;
  state: JsonValue | null;
  ops: Op[];
  nextState?: JsonValue;
  rollbacks?: Op[];
  throws?: boolean;
}

const cases: Fixture[] = JSON.parse(
  readFileSync(path.join(__dirname, '../../fixtures/cases.json'), 'utf-8')
);

let passed = 0;
let failed = 0;

for (const c of cases) {
  try {
    if (c.throws) {
      assert.throws(() => merge(c.state, c.ops), Error);
    } else {
      const result = merge(c.state, c.ops);
      assert.deepStrictEqual(result.nextState, c.nextState, 'nextState mismatch');
      assert.deepStrictEqual(result.rollbacks, c.rollbacks, 'rollbacks mismatch');

      // Rollback roundtrip: applying rollbacks to nextState must restore original state
      const restored = merge(result.nextState, result.rollbacks);
      const original = c.state ?? {};
      assert.deepStrictEqual(restored.nextState, original, 'rollback roundtrip failed');
    }
    console.log('  PASS:', c.description);
    passed++;
  } catch (err) {
    console.error('  FAIL:', c.description);
    console.error('       ', (err as Error).message);
    failed++;
  }
}

// --- Public get/parse/compile API ---
interface PointerFixture {
  description: string;
  fn: 'parse' | 'get' | 'compile';
  path?: string;
  obj?: JsonValue;
  keys?: Array<string | number>;
  expected?: JsonValue;
  missing?: boolean;
  throws?: boolean;
}

const pointerCases: PointerFixture[] = JSON.parse(
  readFileSync(path.join(__dirname, '../../fixtures/pointer-cases.json'), 'utf-8')
);

for (const c of pointerCases) {
  try {
    if (c.fn === 'parse') {
      if (c.throws) assert.throws(() => parse(c.path as string), Error);
      else assert.deepStrictEqual(parse(c.path as string), c.expected);
    } else if (c.fn === 'compile') {
      assert.strictEqual(compile(c.keys as Array<string | number>), c.expected);
    } else {
      if (c.throws) assert.throws(() => get(c.obj as JsonValue, c.path as string), Error);
      else if (c.missing) assert.strictEqual(get(c.obj as JsonValue, c.path as string), undefined);
      else assert.deepStrictEqual(get(c.obj as JsonValue, c.path as string), c.expected);
    }
    console.log('  PASS:', c.description);
    passed++;
  } catch (err) {
    console.error('  FAIL:', c.description);
    console.error('       ', (err as Error).message);
    failed++;
  }
}

// compile is the inverse of parse — every non-throwing parse fixture must round-trip.
for (const c of pointerCases) {
  if (c.fn !== 'parse' || c.throws) continue;
  try {
    assert.strictEqual(compile(parse(c.path as string)), c.path);
    console.log('  PASS: roundtrip compile(parse(...)) ===', JSON.stringify(c.path));
    passed++;
  } catch (err) {
    console.error('  FAIL: roundtrip for', c.description);
    console.error('       ', (err as Error).message);
    failed++;
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
