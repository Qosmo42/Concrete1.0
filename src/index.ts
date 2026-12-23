/**
 * Package URLs (PURL) as standardized in ECMA-427 (2nd edition), with the
 * registered PURL type definitions.
 *
 * This project is developed and maintained by an AI coding agent at Rootweave.
 *
 * @packageDocumentation
 */

import { lower, upper, UNICODE_VERSION } from './casing.js'
import { SPEC_COMMIT, TYPES } from './types.js'

export { SPEC_COMMIT, UNICODE_VERSION }

/** Thrown for a string or components that do not form a valid PURL. */
export class PurlError extends Error {
  constructor (message: string) {
    super(message)
    this.name = 'PurlError'
  }
}

/** Options for parse, build, canonicalize and isValid. */
export interface PurlOptions {
  /**
   * Reject anything the "required" conformance group rejects (the default).
   * With `false`, apply the remediations of the "recommended" group instead:
   * qualifier keys in upper or mixed case are lowercased.
   */
  strict?: boolean
}

/** Decoded PURL components, as accepted by {@link build}. */
export interface PurlComponents {
  type: string
  name: string
  namespace?: string | null
  version?: string | null
  qualifiers?: Readonly<Record<string, string>> | null
  subpath?: string | null
}

// ECMA-427 5.2/5.4: bytes that are never percent-encoded. The colon is kept
// unencoded wherever it appears (5.4).
const UNENCODED = new Set(Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-_~:', (c) => c.charCodeAt(0)))
const TYPE_RE = /^[A-Za-z][A-Za-z0-9.-]*$/
// 5.6.6: a key is lowercase ASCII letters and digits, '.', '-' and '_', starting with a letter.
const KEY_RE = /^[a-z][a-z0-9.\-_]*$/
const BAD_PERCENT_RE = /%(?![0-9A-Fa-f]{2})/
const encoder = new TextEncoder()
const strictDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function encode (text: string): string {
  let out = ''
  for (const byte of encoder.encode(text)) {
    out += UNENCODED.has(byte) ? String.fromCharCode(byte) : '%' + byte.toString(16).toUpperCase().padStart(2, '0')
  }
  return out
}

function decode (text: string, what: string): string {
  if (BAD_PERCENT_RE.test(text)) throw new PurlError(`invalid percent-encoding in ${what}: ${JSON.stringify(text)}`)
  if (!text.isWellFormed()) throw new PurlError(`${what} is not valid Unicode text: ${JSON.stringify(text)}`)
  const bytes: number[] = []
  for (let i = 0; i < text.length;) {
    if (text[i] === '%') {
      bytes.push(parseInt(text.slice(i + 1, i + 3), 16))
      i += 3
    } else {
      const codePoint = text.codePointAt(i) as number
      const char = String.fromCodePoint(codePoint)
      bytes.push(...encoder.encode(char))
      i += char.length
    }
  }
  try {
    return strictDecoder.decode(new Uint8Array(bytes))
  } catch {
    throw new PurlError(`${what} is not UTF-8 after percent-decoding: ${JSON.stringify(text)}`)
  }
}

/** Removes a character repeated at the start and/or end, in linear time (regexes like /x+$/ backtrack quadratically). */
function trimChar (text: string, char: string, start: boolean, end: boolean): string {
  let first = 0
  let last = text.length
  if (start) while (first < last && text[first] === char) first++
  if (end) while (last > first && text[last - 1] === char) last--
  return text.slice(first, last)
}

/** Lowercase A-Z only: for the scheme, the type and qualifier keys, which are ASCII by definition. */
function asciiLower (text: string): string {
  return text.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))
}

// Types whose name is a path ("repository name with owner"): only the first
// segment after the type is the namespace (the git host), the rest is the name.
const PATH_NAME_TYPES = new Set(['git'])

// Normalization rules that type definitions state in prose.
const PROSE_NAME_RULES: Record<string, (name: string) => string> = {
  // PEP 503: lowercase, runs of '-', '_' and '.' become a single '-'.
  pypi: (name) => lower(name).replace(/[-_.]+/g, '-')
}

function checkTypeSpecific (type: string, namespaceSegments: string[], name: string, qualifiers: Map<string, string>): string {
  if (type === 'cpan') {
    // "When present, it represents the CPAN author/publisher ID (CPANID) and shall be uppercase."
    namespaceSegments.splice(0, namespaceSegments.length, ...namespaceSegments.map(upper))
  }
  if (type === 'cpan' && name.includes('::')) {
    // "A distribution name shall not contain the string '::'" (a module name is not a distribution).
    throw new PurlError(`a cpan name is a distribution name and cannot contain '::': ${JSON.stringify(name)}`)
  }
  if (type === 'swift' && namespaceSegments.length < 2) {
    // "The namespace is source host and user/organization and is required."
    throw new PurlError('a swift namespace is the source host and the user or organization')
  }
  if (type === 'mlflow' && isDatabricks(qualifiers.get('repository_url') ?? '')) {
    // Databricks model names are case insensitive and lowercased; others are kept as-is.
    name = lower(name)
  }
  return name
}

const DATABRICKS_DOMAINS = ['databricks.com', 'azuredatabricks.net']

/**
 * The host of a URL, lowercased (ASCII), without userinfo, port or trailing
 * dot. Deliberately simple and identical in the Python package: no IDNA, no
 * percent-decoding. A URL without "://" is read as starting with its host.
 */
function urlHost (url: string): string {
  const separator = url.indexOf('://')
  const rest = separator === -1 ? url : url.slice(separator + 3)
  const authority = rest.split(/[/?#]/, 1)[0] as string
  let host = authority.slice(authority.lastIndexOf('@') + 1)
  const colon = host.lastIndexOf(':')
  if (colon !== -1 && /^[0-9]*$/.test(host.slice(colon + 1))) host = host.slice(0, colon)
  return trimChar(asciiLower(host), '.', false, true)
}

function isDatabricks (url: string): boolean {
  const host = urlHost(url)
  return DATABRICKS_DOMAINS.some((domain) => host === domain || host.endsWith('.' + domain))
}

const TRUSTED = Symbol('trusted')

/**
 * A Package URL, validated and normalized as ECMA-427 and its type
 * definition require. Create one with {@link parse}, {@link build}, or
 * `new PackageURL(components)` (which works like `build` in strict mode).
 * `toString()` is always the canonical string.
 */
export class PackageURL {
  readonly type!: string
  readonly name!: string
  readonly namespace!: string | null
  readonly version!: string | null
  /** Decoded qualifiers by key, sorted by key; a frozen object without prototype. */
  readonly qualifiers!: Readonly<Record<string, string>>
  readonly subpath!: string | null

  constructor (components: PurlComponents, trusted?: typeof TRUSTED) {
    const values = trusted === TRUSTED ? components : build(components)
    Object.assign(this, {
      type: values.type,
      name: values.name,
      namespace: values.namespace ?? null,
      version: values.version ?? null,
      qualifiers: values.qualifiers,
      subpath: values.subpath ?? null
    })
    Object.freeze(this)
  }

  /** True if the type has a registered type definition (see {@link isRegisteredType}). */
  get typeIsRegistered (): boolean {
    return Object.hasOwn(TYPES, this.type)
  }

  /** The canonical PURL string. */
  toString (): string {
    let out = `pkg:${this.type}/`
    if (this.namespace) out += this.namespace.split('/').map(encode).join('/') + '/'
    out += PATH_NAME_TYPES.has(this.type) ? this.name.split('/').map(encode).join('/') : encode(this.name)
    if (this.version) out += '@' + encode(this.version)
    const keys = Object.keys(this.qualifiers)
    if (keys.length) out += '?' + keys.map((key) => `${key}=${encode(this.qualifiers[key] as string)}`).join('&')
    if (this.subpath) out += '#' + this.subpath.split('/').map(encode).join('/')
    return out
  }

  /** The decoded components, in the format of the ECMA-427 test suite. */
  toJSON (): { type: string, namespace: string | null, name: string, version: string | null, qualifiers: Record<string, string> | null, subpath: string | null } {
    return {
      type: this.type,
      namespace: this.namespace,
      name: this.name,
      version: this.version,
      qualifiers: Object.keys(this.qualifiers).length ? { ...this.qualifiers } : null,
      subpath: this.subpath
    }
  }

  /** True if both denote the same PURL. */
  equals (other: PackageURL): boolean {
    return other instanceof PackageURL && other.toString() === this.toString()
  }
}

function cleanSegments (segments: string[], what: string, dropDots: boolean): string[] {
  const out: string[] = []
  for (const segment of segments) {
    if (segment === '' || (dropDots && (segment === '.' || segment === '..'))) continue
    if (segment.includes('/')) throw new PurlError(`${what} segment contains '/': ${JSON.stringify(segment)}`)
    out.push(segment)
  }
  return out
}

function finish (
  typeIn: string,
  namespaceIn: string[],
  nameIn: string,
  versionIn: string | null,
  qualifiers: Map<string, string>,
  subpathIn: string[]
): PackageURL {
  if (!TYPE_RE.test(typeIn)) throw new PurlError(`invalid type ${JSON.stringify(typeIn)}`)
  const type = asciiLower(typeIn)
  let namespaceSegments = [...namespaceIn]
  // 5.6.4: leading and trailing slashes of a name are not significant.
  let name = trimChar(nameIn, '/', true, true)
  let version = versionIn
  let subpathSegments = subpathIn
  if (!name) throw new PurlError('a name is required')
  if (PATH_NAME_TYPES.has(type)) {
    // The name is a path: namespace segments after the host belong to it,
    // and empty segments are dropped as in any path.
    name = [...namespaceSegments.slice(1), ...name.split('/')].filter((s) => s !== '').join('/')
    namespaceSegments = namespaceSegments.slice(0, 1)
  }
  for (const text of [...namespaceSegments, name, version ?? '', ...qualifiers.values(), ...subpathSegments]) {
    if (!text.isWellFormed()) throw new PurlError(`not valid Unicode text: ${JSON.stringify(text)}`)
  }
  for (const key of qualifiers.keys()) {
    if (!KEY_RE.test(key)) throw new PurlError(`invalid qualifier key ${JSON.stringify(key)}`)
  }
  const rules = Object.hasOwn(TYPES, type) ? TYPES[type] : undefined
  if (rules !== undefined) {
    if (rules.namespace.lowercase) namespaceSegments = namespaceSegments.map(lower)
    if (rules.name.lowercase) name = lower(name)
    if (version !== null && rules.version.lowercase) version = lower(version)
    if (rules.subpath.lowercase) subpathSegments = subpathSegments.map(lower)
    const prose = PROSE_NAME_RULES[type]
    if (prose !== undefined) name = prose(name)
    name = checkTypeSpecific(type, namespaceSegments, name, qualifiers)
    const requirement = rules.namespace.requirement
    if (requirement === 'required' && namespaceSegments.length === 0) throw new PurlError(`type ${JSON.stringify(type)} requires a namespace`)
    if (requirement === 'prohibited' && namespaceSegments.length > 0) throw new PurlError(`type ${JSON.stringify(type)} does not allow a namespace`)
    if (rules.version.requirement === 'required' && !version) throw new PurlError(`type ${JSON.stringify(type)} requires a version`)
    if (rules.version.requirement === 'prohibited' && version) throw new PurlError(`type ${JSON.stringify(type)} does not allow a version`)
    for (const [component, value] of [['name', name], ['version', version]] as const) {
      const pattern = rules[component].permitted
      // JSON Schema "pattern" semantics: an unanchored search.
      if (value !== null && pattern !== null && !new RegExp(pattern, 'u').test(value)) {
        throw new PurlError(`${component} ${JSON.stringify(value)} is not permitted for type ${JSON.stringify(type)}`)
      }
    }
    for (const key of rules.required_qualifiers) {
      if (!qualifiers.has(key)) throw new PurlError(`type ${JSON.stringify(type)} requires the qualifier ${JSON.stringify(key)}`)
    }
  }
  const sorted = Object.create(null) as Record<string, string>
  for (const key of [...qualifiers.keys()].sort()) sorted[key] = qualifiers.get(key) as string
  return new PackageURL({
    type,
    name,
    namespace: namespaceSegments.join('/') || null,
    version: version || null,
    qualifiers: Object.freeze(sorted),
    subpath: subpathSegments.join('/') || null
  }, TRUSTED)
}

function isStrict (options: PurlOptions | undefined): boolean {
  return options?.strict !== false
}

/**
 * Parses a PURL string, following "How to parse a PURL" of ECMA-427.
 * @throws {PurlError} if it is not a valid PURL, including when it breaks a rule of its registered type.
 */
export function parse (purl: string, options?: PurlOptions): PackageURL {
  if (typeof purl !== 'string') throw new TypeError(`expected a string, not ${typeof purl}`)
  const strict = isStrict(options)
  let remainder = purl
  let subpathRaw = ''
  const hash = remainder.lastIndexOf('#')
  if (hash !== -1) {
    subpathRaw = remainder.slice(hash + 1)
    remainder = remainder.slice(0, hash)
  }
  const subpathSegments = cleanSegments(subpathRaw.split('/').map((s) => decode(s, 'subpath')), 'subpath', true)
  let qualifiersRaw = ''
  const question = remainder.lastIndexOf('?')
  if (question !== -1) {
    qualifiersRaw = remainder.slice(question + 1)
    remainder = remainder.slice(0, question)
  }
  const qualifiers = new Map<string, string>()
  if (qualifiersRaw) {
    for (const pair of qualifiersRaw.split('&')) {
      const equals = pair.indexOf('=')
      if (equals === -1) throw new PurlError(`qualifier without '=': ${JSON.stringify(pair)}`)
      let key = pair.slice(0, equals)
      if (!strict) key = asciiLower(key)
      const value = decode(pair.slice(equals + 1), `qualifier ${JSON.stringify(key)}`)
      // 5.6.6: a pair with an empty value is the same as no pair, so it is
      // discarded before keys are checked for uniqueness.
      if (!value) continue
      if (qualifiers.has(key)) throw new PurlError(`qualifier ${JSON.stringify(key)} appears more than once`)
      qualifiers.set(key, value)
    }
  }
  const colon = remainder.indexOf(':')
  if (colon === -1 || asciiLower(remainder.slice(0, colon)) !== 'pkg') {
    throw new PurlError(`a PURL starts with 'pkg:': ${JSON.stringify(purl)}`)
  }
  remainder = trimChar(remainder.slice(colon + 1), '/', true, false)
  const slash = remainder.indexOf('/')
  if (slash === -1) throw new PurlError(`a PURL needs a type and a name: ${JSON.stringify(purl)}`)
  const type = remainder.slice(0, slash)
  remainder = remainder.slice(slash + 1)
  // The version follows the last '@' after the last '/': an '@' before it
  // belongs to the namespace, such as an unencoded npm scope ("@babel/core").
  const lastSlash = trimChar(remainder, '/', false, true).lastIndexOf('/')
  const at = remainder.lastIndexOf('@')
  let version: string | null = null
  if (at > lastSlash) {
    // An empty version ("pkg:x/y@") is the same as no version.
    version = decode(remainder.slice(at + 1), 'version') || null
    remainder = remainder.slice(0, at)
  }
  remainder = trimChar(remainder, '/', false, true)
  const nameSlash = remainder.lastIndexOf('/')
  const name = decode(remainder.slice(nameSlash + 1), 'name')
  const namespaceSegments = nameSlash === -1
    ? []
    : cleanSegments(remainder.slice(0, nameSlash).split('/').map((s) => decode(s, 'namespace')), 'namespace', false)
  return finish(type, namespaceSegments, name, version, qualifiers, subpathSegments)
}

/**
 * Builds a PURL from decoded components, following "How to build a PURL".
 * Values are decoded (`namespace: "@angular"`, not `"%40angular"`).
 * @throws {PurlError} for components that do not form a valid PURL, including a missing type or name.
 */
export function build (components: PurlComponents, options?: PurlOptions): PackageURL {
  if (components === null || typeof components !== 'object') throw new TypeError('components must be an object')
  const strict = isStrict(options)
  const { type, name, namespace, version, qualifiers, subpath } = components
  for (const [label, value] of [['type', type], ['name', name]] as const) {
    if (value === null || value === undefined || value === '') throw new PurlError(`a ${label} is required`)
    if (typeof value !== 'string') throw new TypeError(`${label} must be a string`)
  }
  for (const [label, value] of [['namespace', namespace], ['version', version], ['subpath', subpath]] as const) {
    if (value !== null && value !== undefined && typeof value !== 'string') throw new TypeError(`${label} must be a string`)
  }
  const namespaceSegments = namespace ? cleanSegments(trimChar(namespace, '/', true, true).split('/'), 'namespace', false) : []
  const clean = new Map<string, string>()
  if (qualifiers !== null && qualifiers !== undefined) {
    if (typeof qualifiers !== 'object') throw new TypeError('qualifiers must be an object')
    for (const [rawKey, value] of Object.entries(qualifiers)) {
      if (typeof value !== 'string') throw new TypeError('qualifier values must be strings')
      const key = strict ? rawKey : asciiLower(rawKey)
      if (!value) continue
      if (clean.has(key)) throw new PurlError(`qualifier ${JSON.stringify(key)} appears more than once`)
      clean.set(key, value)
    }
  }
  const subpathSegments = subpath ? cleanSegments(subpath.split('/'), 'subpath', true) : []
  return finish(type, namespaceSegments, name, version || null, clean, subpathSegments)
}

/**
 * Returns the canonical form of a PURL string.
 * @throws {PurlError} if it is not a valid PURL.
 */
export function canonicalize (purl: string, options?: PurlOptions): string {
  return parse(purl, options).toString()
}

/** True if `purl` is a valid PURL. */
export function isValid (purl: string, options?: PurlOptions): boolean {
  try {
    parse(purl, options)
    return true
  } catch (error) {
    if (error instanceof PurlError) return false
    throw error
  }
}

/**
 * True if `type` has a registered PURL type definition (case-insensitive).
 * ECMA-427 5.7: a PURL of an unregistered type is valid under the generic
 * rules, and implementations should report that the type is not registered.
 */
export function isRegisteredType (type: string): boolean {
  return Object.hasOwn(TYPES, asciiLower(String(type)))
}
