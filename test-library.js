// Tags and filters, and writing a tag to a stand-in Zotero.
const assert = require('assert');
const { splitEntries, tagsOf, setFields, matches } = require('./library');
const { changeTags } = require('./zotero');

const raw = '@article{k,\n  title = {Attention, again},\n  keywords = {nlp,\n to read},\n  year = {2017}\n}';
assert.deepStrictEqual(tagsOf(raw), ['nlp', 'to read']);
const changed = setFields(raw, { keywords: 'a, b', zoterokey: 'X1' });
assert.deepStrictEqual(tagsOf(changed), ['a', 'b']);
assert.strictEqual(splitEntries(changed)[0].title, 'Attention, again');
assert(!setFields(changed, { keywords: '' }).includes('keywords'));

const entry = { title: 'Atenção', author: 'Vaswani, A', key: 'k', year: '2017', tags: ['nlp', 'to read'] };
assert(matches(entry, {}));
assert(matches(entry, { text: 'atencao vasw', from: '2017', to: '2017', tags: ['nlp'] }));
assert(!matches(entry, { text: 'bert' }));
assert(!matches(entry, { from: '2018' }));
assert(!matches(entry, { to: '2016' }));
assert(!matches(entry, { tags: ['nlp', 'other'] }));
assert(!matches({ ...entry, year: '' }, { from: '2000' }));
const { unreadKeys } = require('./library');
const lib = '@misc{a,\n  title = {One},\n  keywords = {Read},\n}\n@misc{b,\n  title = {Two},\n}';
const mine = '@misc{renamed,\n  title = {One},\n}\n@misc{b,\n  title = {Two},\n}\n@misc{c,\n  title = {Three},\n  keywords = {read},\n}';
assert.deepStrictEqual([...unreadKeys(mine, lib)], ['b']);
// The panel runs this function from its source text.
assert(new Function(`${matches}; return matches`)()(entry, { text: 'ATEN' }));

(async () => {
    const calls = [], kept = new Map();
    const secrets = { get: async k => kept.get(k), store: async (k, v) => kept.set(k, v), delete: async k => kept.delete(k) };
    global.fetch = async (url, options = {}) => {
        calls.push({ url, ...options });
        if (url.endsWith('/api/')) return new Response('', { headers: { 'Zotero-Server-ID': 'S' } });
        if (url.endsWith('/authorize')) return Response.json({ key: 'KEY', remember: true });
        if (options.method === 'PATCH') return new Response(null, { status: 204 });
        return Response.json({ version: 7, data: { tags: [{ tag: 'auto', type: 1 }] } });
    };
    assert.deepStrictEqual(await changeTags(secrets, 'ITEM', t => [...t, 'mine']), ['auto', 'mine']);
    const patch = calls.find(c => c.method === 'PATCH');
    assert.deepStrictEqual(JSON.parse(patch.body), { tags: [{ tag: 'auto', type: 1 }, { tag: 'mine' }] });
    assert.strictEqual(patch.headers['If-Unmodified-Since-Version'], '7');
    assert.strictEqual(patch.headers['Zotero-API-Key'], 'KEY');
    global.fetch = async () => new Response('');
    await assert.rejects(changeTags(secrets, 'ITEM', t => t), /Zotero 10/);
    console.log('library ok');
})();
