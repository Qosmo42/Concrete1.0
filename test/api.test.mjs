import assert from 'node:assert/strict'
import { test } from 'node:test'

import { PackageURL, PurlError, SPEC_COMMIT, build, canonicalize, isRegisteredType, isValid, parse } from '../dist/index.js'

test('canonical encoding', () => {
  const purl = build({ type: 'generic', name: 'a bä', version: '1.0+build', qualifiers: { download_url: 'https://x.org/a b?c=d&e#f' } })
  assert.equal(purl.toString(), 'pkg:generic/a%20b%C3%A4@1.0%2Bbuild?download_url=https:%2F%2Fx.org%2Fa%20b%3Fc%3Dd%26e%23f')
  assert.ok(parse(purl.toString()).equals(purl))
  assert.equal(build({ type: 'deb', namespace: 'debian', name: 'attr', version: '1:2.4.47-2+b1' }).toString(), 'pkg:deb/debian/attr@1:2.4.47-2%2Bb1')
  assert.equal(build({ type: 'generic', name: '\u{1F600}' }).toString(), 'pkg:generic/%F0%9F%98%80')
})

test('normalization', () => {
  const cases = [
    ['PKG://PyPI/Requests@2.0', 'pkg:pypi/requests@2.0'],
    ['pkg:///npm/foo', 'pkg:npm/foo'],
    ['pkg:pypi/Django_Rest.Framework', 'pkg:pypi/django-rest-framework'],
    ['pkg:npm/@babel/core@7.0.0', 'pkg:npm/%40babel/core@7.0.0'],
    ['pkg:github/Package-URL/PURL-Spec', 'pkg:github/package-url/purl-spec'],
    ['pkg:generic/x#a/./b/../c/', 'pkg:generic/x#a/b/c'],
    ['pkg:generic/x?b=2&a=1&c=', 'pkg:generic/x?a=1&b=2'],
    ['pkg:generic/x?checksum=sha1:aa,sha256:bb', 'pkg:generic/x?checksum=sha1:aa%2Csha256:bb'],
    ['pkg:git/github.com/Owner/Repo@abc', 'pkg:git/github.com/Owner/Repo@abc'],
    ['pkg:x-unregistered/Name@V', 'pkg:x-unregistered/Name@V'],
    ['pkg:mlflow/Model@1?repository_url=https://dbc-1.cloud.databricks.com', 'pkg:mlflow/model@1?repository_url=https:%2F%2Fdbc-1.cloud.databricks.com']
  ]
  for (const [given, expected] of cases) assert.equal(canonicalize(given), expected, given)
})

test('invalid', () => {
  const cases = ['', 'pkg', 'pkg:', 'pkg:pypi', 'pkg:pypi/', 'foo:pypi/x', 'pkg:1pypi/x', 'pkg:py_pi/x', 'pkg:pypi/x%',
    'pkg:pypi/x%2', 'pkg:pypi/x%zz', 'pkg:pypi/%FF', 'pkg:pypi/x?a', 'pkg:pypi/x?a=1&a=2', 'pkg:pypi/x?A=1', 'pkg:pypi/x?1a=1',
    'pkg:pypi/ns/x', 'pkg:maven/x', 'pkg:julia/x', 'pkg:chrome-extension/abc', 'pkg:cpan/URI::PackageURL', 'pkg:swift/github.com/x',
    'pkg:generic/x#a%2Fb', 'pkg:generic/a%2Fb/x', 'pkg:generic/\uD800', 'pkg:chrome-extension/' + 'a'.repeat(32) + '@١.٢']
  for (const given of cases) {
    assert.throws(() => parse(given), PurlError, given)
    assert.equal(isValid(given), false)
  }
  assert.ok(isValid('pkg:pypi/requests@2.0'))
  assert.throws(() => isValid(null), TypeError)
  assert.equal(canonicalize('pkg:mlflow/Model@1?repository_url=not%20a%20url'), 'pkg:mlflow/Model@1?repository_url=not%20a%20url')
})

test('lenient keys', () => {
  assert.equal(canonicalize('pkg:pypi/x?A=1', { strict: false }), 'pkg:pypi/x?a=1')
  assert.throws(() => parse('pkg:pypi/x?A=1&a=2', { strict: false }), PurlError)
  assert.equal(build({ type: 'pypi', name: 'x', qualifiers: { File_Name: 'x.whl' } }, { strict: false }).toString(), 'pkg:pypi/x?file_name=x.whl')
  assert.throws(() => build({ type: 'pypi', name: 'x', qualifiers: { File_Name: 'x.whl' } }), PurlError)
})

test('build arguments', () => {
  for (const components of [{ type: null, name: 'x' }, { type: 'pypi', name: null }, { type: '', name: 'x' }, { name: 'x' }]) {
    assert.throws(() => build(components), PurlError)
  }
  assert.throws(() => build({ type: 1, name: 'x' }), TypeError)
  assert.throws(() => build({ type: 'pypi', name: 'x', qualifiers: { a: 1 } }), TypeError)
  assert.throws(() => build({ type: 'pypi', name: 'x', qualifiers: 'a=1' }), TypeError)
  assert.throws(() => build({ type: 'pypi', name: 'x', version: 1 }), TypeError)
  assert.throws(() => build(null), TypeError)
  assert.throws(() => parse(null), TypeError)
  assert.throws(() => build({ type: 'pypi', name: 'x', qualifiers: { a: '1', A: '2' } }, { strict: false }), PurlError)
  assert.equal(build({ type: 'generic', name: 'x', namespace: '/a//b/' }).toString(), 'pkg:generic/a/b/x')
  assert.equal(build({ type: 'pypi', name: 'x', qualifiers: { a: '', b: '1' } }).toString(), 'pkg:pypi/x?b=1')
  assert.throws(() => build({ type: 'pypi', name: '\uD800' }), PurlError)
})

test('object behaviour', () => {
  const purl = new PackageURL({ type: 'PyPI', name: 'Django', version: '5.0', qualifiers: { file_name: 'x.whl' } })
  assert.equal(String(purl), 'pkg:pypi/django@5.0?file_name=x.whl')
  assert.ok(purl.equals(parse('pkg:pypi/Django@5.0?file_name=x.whl')))
  assert.equal(purl.equals('pkg:pypi/django@5.0?file_name=x.whl'), false)
  assert.deepEqual(purl.toJSON(), { type: 'pypi', namespace: null, name: 'django', version: '5.0', qualifiers: { file_name: 'x.whl' }, subpath: null })
  assert.equal(JSON.stringify(purl), JSON.stringify(purl.toJSON()))
  assert.ok(Object.isFrozen(purl) && Object.isFrozen(purl.qualifiers))
  assert.equal(Object.getPrototypeOf(purl.qualifiers), null)
  assert.throws(() => new PackageURL({ type: 'julia', name: 'x' }), PurlError)
  assert.throws(() => parse('pkg:generic/x?__proto__=1'), PurlError)
  const q = parse('pkg:generic/x?constructor=2&hasownproperty=3').qualifiers
  assert.equal(q.constructor, '2')
  assert.equal(q.hasownproperty, '3')
  assert.equal(({}).constructor, Object)
  assert.equal(SPEC_COMMIT.length, 40)
})

test('registered types', () => {
  assert.ok(isRegisteredType('PyPI'))
  assert.equal(isRegisteredType('x-unregistered'), false)
  assert.equal(isRegisteredType('toString'), false)
  assert.ok(parse('pkg:npm/x').typeIsRegistered)
  assert.equal(parse('pkg:x-unregistered/x').typeIsRegistered, false)
  assert.equal(parse('pkg:constructor/x').typeIsRegistered, false)
})

// Regression tests for the pre-release review of the Python package (2026-12-20), same cases.
test('review regressions', () => {
  for (const given of ['pkg:generic/\uD800', 'pkg:generic/x#\uD800', 'pkg:generic/x?a=\uDFFF', 'pkg:\uD800/x']) {
    assert.throws(() => parse(given), PurlError, given)
    assert.equal(isValid(given), false)
  }
  const mlflow = [['http://[x', false], ['http://a%EF%BC%8Fb', false], ['https://notdatabricks.example.com/', false],
    ['https://databricks.com.evil.example/', false], ['adb-1.azuredatabricks.net/api', true],
    ['https://ADB-1.AzureDatabricks.NET/api', true], ['https://dbc-1.cloud.databricks.com', true], ['https://databricks.com/', true],
    ['https://user@x.databricks.com:443/a', true], ['https://x.databricks.com./', true]]
  for (const [url, lowercased] of mlflow) {
    assert.equal(build({ type: 'mlflow', name: 'Model', qualifiers: { repository_url: url } }).name, lowercased ? 'model' : 'Model', url)
  }
  for (const [given, expected] of [['pkg:git/h/a%2F', 'pkg:git/h/a'], ['pkg:generic/a%2F', 'pkg:generic/a'], ['pkg:generic/%2Fa%2Fb%2F', 'pkg:generic/a%2Fb']]) {
    const purl = parse(given)
    assert.equal(purl.toString(), expected)
    assert.ok(parse(purl.toString()).equals(purl))
    assert.ok(build(purl.toJSON()).equals(purl))
  }
  for (const given of ['pkg:git/h/%2F', 'pkg:generic/%2F', 'pkg:git/h//', 'pkg:git/h/a/%2F/b']) assert.throws(() => parse(given), PurlError, given)
  assert.equal(build({ type: 'git', namespace: 'h', name: 'a//b' }).toString(), 'pkg:git/h/a/b')
  assert.throws(() => build({ type: 'git', namespace: 'h/a', name: '/' }), PurlError)
  for (const suffix of ['%0A', '@1.2%0A', '@%D9%A1.%D9%A2']) assert.equal(isValid('pkg:chrome-extension/' + 'a'.repeat(32) + suffix), false)
  assert.equal(canonicalize('pkg:otp/asn1#SRC/Asn1ct.erl'), 'pkg:otp/asn1#src/asn1ct.erl')
  for (const strict of [true, false]) {
    assert.equal(canonicalize('pkg:generic/x?a=1&A=', { strict }), 'pkg:generic/x?a=1')
    assert.equal(canonicalize('pkg:generic/x?a=&a=b', { strict }), 'pkg:generic/x?a=b')
    assert.equal(canonicalize('pkg:generic/x?a=b&a=', { strict }), 'pkg:generic/x?a=b')
    assert.equal(build({ type: 'generic', name: 'x', qualifiers: { a: '1', A: '' } }, { strict }).toString(), 'pkg:generic/x?a=1')
  }
  const kelvin = 'K'
  assert.throws(() => parse(`pkg:generic/x?${kelvin}ey=v`, { strict: false }), PurlError)
  assert.throws(() => parse(`p${kelvin}g:generic/x`), PurlError)
  assert.equal(isRegisteredType(`hac${kelvin}age`), false)
  assert.equal(canonicalize('pkg:cpan/drolsky/DateTime@1.55'), 'pkg:cpan/DROLSKY/DateTime@1.55')
})

test('empty version is no version', () => {
  const chrome = 'pkg:chrome-extension/' + 'a'.repeat(32)
  assert.equal(canonicalize(chrome + '@'), chrome)
  assert.equal(canonicalize('pkg:pypi/x@'), 'pkg:pypi/x')
})

test('Unicode 16.0 case mapping, whatever the engine', async () => {
  const { UNICODE_VERSION } = await import('../dist/index.js')
  assert.equal(UNICODE_VERSION, '16.0.0')
  const cases = [
    ['pkg:pypi/%EA%9F%8E', 'pkg:pypi/%EA%9F%8E'],
    ['pkg:pypi/%EA%9F%8C', 'pkg:pypi/%EA%9F%8D'],
    ['pkg:luarocks/%CA%95%CE%A3', 'pkg:luarocks/%CA%95%CF%82'],
    ['pkg:luarocks/%CE%A3', 'pkg:luarocks/%CF%83'],
    ['pkg:pypi/%C4%B0', 'pkg:pypi/i%CC%87'],
    ['pkg:cpan/%C6%9B/x', 'pkg:cpan/%EA%9F%9C/x'],
    ['pkg:cpan/stra%C3%9Fe/x', 'pkg:cpan/STRASSE/x']
  ]
  for (const [given, expected] of cases) assert.equal(canonicalize(given), expected, given)
})

test('linear time on long runs of separators (no regex backtracking)', () => {
  const inputs = [
    () => parse('pkg:generic/' + '/'.repeat(200000) + 'x'),
    () => parse('pkg:generic' + '/'.repeat(200000) + 'x/y'),
    () => build({ type: 'generic', namespace: '/'.repeat(200000) + 'x', name: '/'.repeat(200000) + 'y' }),
    () => build({ type: 'mlflow', name: 'm', qualifiers: { repository_url: 'h:0' + '.'.repeat(200000) + 'x' } })
  ]
  for (const run of inputs) {
    const started = performance.now()
    try { run() } catch (error) { if (!(error instanceof PurlError)) throw error }
    assert.ok(performance.now() - started < 2000)
  }
})
