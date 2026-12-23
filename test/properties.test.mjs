// Property-based tests: invariants for every input.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as fc from 'fast-check'

import { PurlError, build, parse } from '../dist/index.js'

const PERMITTED = /^[A-Za-z0-9.\-_~%:/@?=&#]*$/
const atoms = fc.constantFrom(...'pkg:/@?#=&%2F40aAzZ09.-_~ '.split(''), '%20', '%C3%A4', '%FF', 'ä', '\u{1F600}', '\x00', 'pkg:pypi/', 'pkg:npm/', 'pkg:git/')
const strings = fc.oneof(fc.string({ unit: 'grapheme' }), fc.array(atoms, { maxLength: 20 }).map((a) => a.join('')))
const segment = fc.string({ unit: 'grapheme', minLength: 1 }).filter((s) => !s.includes('/') && s !== '.' && s !== '..')
const types = fc.constantFrom('pypi', 'npm', 'generic', 'git', 'maven', 'golang', 'github', 'x-test')

test('parse throws only PurlError, and canonical strings are stable', () => {
  fc.assert(fc.property(strings, fc.boolean(), (text, strict) => {
    let purl
    try {
      purl = parse(text, { strict })
    } catch (error) {
      if (!(error instanceof PurlError)) throw error
      return
    }
    const canonical = purl.toString()
    assert.match(canonical, PERMITTED)
    assert.ok(parse(canonical).equals(purl))
    assert.equal(parse(canonical).toString(), canonical)
  }), { numRuns: 3000 })
})

test('lenient accepts what strict accepts, with the same result', () => {
  fc.assert(fc.property(strings, (text) => {
    let strict
    try { strict = parse(text) } catch { return }
    assert.ok(parse(text, { strict: false }).equals(strict))
  }), { numRuns: 3000 })
})

test('built PURLs round-trip', () => {
  fc.assert(fc.property(
    types, segment,
    fc.option(fc.array(segment, { minLength: 1, maxLength: 3 }).map((a) => a.join('/'))),
    fc.option(fc.string({ unit: 'grapheme', minLength: 1 })),
    fc.dictionary(fc.stringMatching(/^[a-z][a-z0-9._-]{0,6}$/), fc.string({ unit: 'grapheme', minLength: 1 }), { maxKeys: 3 }),
    fc.option(fc.array(segment, { minLength: 1, maxLength: 3 }).map((a) => a.join('/'))),
    (type, name, namespace, version, qualifiers, subpath) => {
      let purl
      try {
        purl = build({ type, name, namespace, version, qualifiers, subpath })
      } catch (error) {
        if (!(error instanceof PurlError)) throw error
        return
      }
      assert.match(purl.toString(), PERMITTED)
      assert.ok(parse(purl.toString()).equals(purl))
      assert.ok(build(purl.toJSON()).equals(purl))
    }), { numRuns: 2000 })
})
