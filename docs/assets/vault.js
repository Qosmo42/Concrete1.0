/* Encrypted profile portability is opt-in. Only the digest of the random
   transfer key belongs to the session. The user keeps the actual key. */
const Vault = (() => {
  'use strict';
  const encoder = new TextEncoder();
  const version = 'keyprint/1';
  const random = length => crypto.getRandomValues(new Uint8Array(length));
  const encode = bytes => btoa(String.fromCharCode(...bytes));
  const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

  async function phraseHash(value, salt) {
    const source = await crypto.subtle.importKey('raw', encoder.encode(value), 'PBKDF2', false, [
      'deriveBits',
    ]);
    const params = { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: decode(salt) };
    return encode(new Uint8Array(await crypto.subtle.deriveBits(params, source, 256)));
  }

  async function create(phrase) {
    const salt = encode(random(16));
    return { salt, hash: await phraseHash(phrase, salt), templates: {} };
  }

  function keyBytes(text) {
    const key = text.trim();
    if (!/^[A-Za-z0-9+/]{43}=$/.test(key)) throw new Error('Invalid key');
    const bytes = decode(key);
    if (encode(bytes) !== key) throw new Error('Invalid key');
    return bytes;
  }

  async function keyId(text) {
    return encode(new Uint8Array(await crypto.subtle.digest('SHA-256', keyBytes(text))));
  }

  async function issueKey(account) {
    const text = encode(random(32));
    account.keyId = await keyId(text);
    return text;
  }

  async function checkKey(account, text) {
    if ((await keyId(text)) !== account.keyId) throw new Error('Wrong profile key');
  }

  function importKey(text, operation) {
    return crypto.subtle.importKey('raw', keyBytes(text), 'AES-GCM', false, [operation]);
  }

  function parameters(iv) {
    return { name: 'AES-GCM', iv, additionalData: encoder.encode(version), tagLength: 128 };
  }

  async function seal(account, text) {
    await checkKey(account, text);
    const key = await importKey(text, 'encrypt');
    const iv = random(12);
    const { salt, hash, templates } = account;
    const bytes = encoder.encode(JSON.stringify({ salt, hash, templates }));
    const data = await crypto.subtle.encrypt(parameters(iv), key, bytes);
    return JSON.stringify({ format: version, iv: encode(iv), data: encode(new Uint8Array(data)) });
  }

  // Bound sizes and reconstruct the schema even after authenticated decryption.
  // An imported file and its key might both have come from someone else.
  function validate({ salt, hash, templates }) {
    if (
      typeof salt !== 'string' ||
      decode(salt).length !== 16 ||
      typeof hash !== 'string' ||
      decode(hash).length !== 32 ||
      !Array.isArray(templates.primary.pairs)
    )
      throw new Error('Invalid profile');
    const base = templates.primary.pairs;
    if (base.length < 7 || base.length > 63 || base.filter(p => !p.weak).length < 3) {
      throw new Error('Invalid template length');
    }
    function cleanColumn({ center, spread, weak }, expected) {
      if (
        !Number.isFinite(center) ||
        center <= 0 ||
        center > 3000 ||
        !Number.isFinite(spread) ||
        spread < Math.max(6, 0.12 * center) ||
        spread > Math.max(6, 0.4 * center) ||
        typeof weak !== 'boolean' ||
        weak !== expected
      )
        throw new Error('Invalid column');
      return { center, spread, weak };
    }
    const clean = {};
    for (const [name, { pairs, holds }] of Object.entries(templates)) {
      if (
        !['primary', 'relaxed', 'alternate'].includes(name) ||
        !Array.isArray(pairs) ||
        pairs.length !== base.length ||
        !Array.isArray(holds) ||
        holds.length !== base.length + 1
      ) {
        throw new Error('Invalid context');
      }
      clean[name] = {
        pairs: pairs.map((p, i) => cleanColumn(p, base[i].weak)),
        holds: holds.map(p => cleanColumn(p, false)),
      };
    }
    return { salt, hash, templates: clean };
  }

  async function open(file, text) {
    if (file.length > 65536) throw new Error('File too large');
    const { format, iv, data } = JSON.parse(file);
    if (format !== version || decode(iv).length !== 12) throw new Error('Invalid file');
    const key = await importKey(text, 'decrypt');
    const bytes = await crypto.subtle.decrypt(parameters(decode(iv)), key, decode(data));
    const account = validate(JSON.parse(new TextDecoder().decode(bytes)));
    account.keyId = await keyId(text);
    return account;
  }

  return { create, phraseHash, issueKey, checkKey, seal, open };
})();
if (typeof module !== 'undefined') module.exports = Vault;
