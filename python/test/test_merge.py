import json
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from json_patch_merge import merge, MISSING
from json_patch_merge import get_node as get, parse_path as parse, compile_path as compile

fixtures_path = os.path.join(os.path.dirname(__file__), '../../fixtures/cases.json')
with open(fixtures_path) as f:
    cases = json.load(f)

passed = 0
failed = 0

for c in cases:
    try:
        if c.get('throws'):
            try:
                merge(c['state'], c['ops'])
                raise AssertionError('expected an exception but none was raised')
            except (ValueError, KeyError):
                pass  # expected
        else:
            result = merge(c['state'], c['ops'])

            assert result['nextState'] == c['nextState'], \
                f"nextState mismatch:\n  got:      {result['nextState']}\n  expected: {c['nextState']}"
            assert result['rollbacks'] == c['rollbacks'], \
                f"rollbacks mismatch:\n  got:      {result['rollbacks']}\n  expected: {c['rollbacks']}"

            # Rollback roundtrip: applying rollbacks to nextState must restore original state
            restored = merge(result['nextState'], result['rollbacks'])
            original = c['state'] if c['state'] is not None else {}
            assert restored['nextState'] == original, \
                f"rollback roundtrip failed:\n  got:      {restored['nextState']}\n  expected: {original}"

        print(f"  PASS: {c['description']}")
        passed += 1
    except Exception as e:
        print(f"  FAIL: {c['description']}")
        print(f"        {e}")
        failed += 1


# --- Public get/parse API ---
pointer_fixtures_path = os.path.join(os.path.dirname(__file__), '../../fixtures/pointer-cases.json')
with open(pointer_fixtures_path) as f:
    pointer_cases = json.load(f)

for c in pointer_cases:
    try:
        if c['fn'] == 'parse':
            if c.get('throws'):
                try:
                    parse(c['path'])
                    raise AssertionError('expected an exception but none was raised')
                except ValueError:
                    pass  # expected
            else:
                assert parse(c['path']) == c['expected'], \
                    f"parse mismatch:\n  got:      {parse(c['path'])}\n  expected: {c['expected']}"
        elif c['fn'] == 'compile':
            result = compile(c['keys'])
            assert result == c['expected'], \
                f"compile mismatch:\n  got:      {result}\n  expected: {c['expected']}"
        else:  # get
            if c.get('throws'):
                try:
                    get(c['obj'], c['path'])
                    raise AssertionError('expected an exception but none was raised')
                except ValueError:
                    pass  # expected
            elif c.get('missing'):
                assert get(c['obj'], c['path']) is MISSING, \
                    f"expected MISSING, got: {get(c['obj'], c['path'])}"
            else:
                result = get(c['obj'], c['path'])
                assert result == c['expected'], \
                    f"get mismatch:\n  got:      {result}\n  expected: {c['expected']}"

        print(f"  PASS: {c['description']}")
        passed += 1
    except Exception as e:
        print(f"  FAIL: {c['description']}")
        print(f"        {e}")
        failed += 1

# compile is the inverse of parse — every non-throwing parse fixture must round-trip.
for c in pointer_cases:
    if c['fn'] != 'parse' or c.get('throws'):
        continue
    try:
        result = compile(parse(c['path']))
        assert result == c['path'], \
            f"roundtrip mismatch:\n  got:      {result}\n  expected: {c['path']}"
        print(f"  PASS: roundtrip compile(parse(...)) == {c['path']!r}")
        passed += 1
    except Exception as e:
        print(f"  FAIL: roundtrip for {c['description']}")
        print(f"        {e}")
        failed += 1

print(f"\n{passed} passed, {failed} failed")
if failed > 0:
    sys.exit(1)
