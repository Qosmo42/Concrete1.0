const assert = require('assert');
const { verifyEntry } = require('./verify');
const { splitEntries } = require('./library');

const reply = (status, body) => ({ ok: status === 200, status, json: async () => body });
// routes: [substring of the URL, status, body]; anything else is 404.
const net = (...routes) => async url => {
    const hit = routes.find(r => url.includes(r[0]));
    return hit ? reply(hit[1], hit[2]) : reply(404, {});
};
const check = (bib, fetch) => verifyEntry(splitEntries(bib)[0], fetch);

const work = { title: ['Fabrication and errors in citations: a study'], author: [{ family: 'Walters' }, { family: 'Wilder' }],
    'published-online': { 'date-parts': [[2023, 9]] }, issued: { 'date-parts': [[2023]] }, DOI: '10.1/x' };
const crossref = net(['api.crossref.org/works/10.1', 200, { message: work }]);

(async () => {
    const good = '@article{a, title={Fabrication and Errors in {Citations}}, author={Walters, William H. and Wilder, Esther}, year={2023}, doi={10.1/x}}';
    assert.deepStrictEqual(await check(good, crossref), []);

    const bad = await check('@article{a, title={Another thing}, author={Smith, J. and Wilder, E.}, year={2019}, doi={https://doi.org/10.1/x}}', crossref);
    assert.strictEqual(bad.length, 3, bad.join('\n'));
    assert(/Title/.test(bad[0]) && /Authors/.test(bad[1]) && /Year.*2023/.test(bad[2]), bad.join('\n'));
    assert(/Authors/.test((await check('@a{a, title={Fabrication and errors in citations: a study}, author={Walters, W.}, year={2023}, doi={10.1/x}}', crossref))[0]));

    // LaTeX accents, von parts and "and others" are not mismatches
    const accents = net(['crossref', 200, { message: { title: ['Ação &amp; <i>Reação</i>'], author: [{ family: 'Gonçalves' }, { family: 'van der Berg' }, { family: 'Ørsted' }], issued: { 'date-parts': [[2020]] } } }]);
    assert.deepStrictEqual(await check("@a{a, title={A{\\c{c}}\\~ao \\& Rea\\c{c}\\~ao}, author={Gon\\c{c}alves, A. and John van der Berg and others}, year={2020}, doi={10.1/y}}", accents), []);

    // arXiv: looked up in DataCite by its DOI
    const datacite = net(['api.datacite.org/dois/10.48550', 200, { data: { attributes: { titles: [{ title: 'CheckIfExist' }], creators: [{ familyName: 'Abbonato' }], publicationYear: 2026, doi: '10.48550/arXiv.2602.15871' } } }]);
    assert.deepStrictEqual(await check('@misc{c, title={CheckIfExist}, author={Abbonato, D.}, year={2026}, eprint={2602.15871}, archivePrefix={arXiv}}', datacite), []);

    assert(/DOI not found/.test((await check(good, net()))[0]));

    // no DOI: searched by title, OpenAlex after Crossref; a missing DOI is pointed out
    const openalex = net(['api.crossref.org/works?', 200, { message: { items: [{ title: ['Something else'] }] } }],
        ['api.openalex.org', 200, { results: [{ title: 'Deep Nets.', authorships: [{ author: { display_name: 'Wei Wang' } }], publication_year: 2018, doi: 'https://doi.org/10.1/z' }] }]);
    assert.deepStrictEqual(await check('@a{d, title={Deep nets}, author={Wang, Wei}, year={2018}}', openalex), ['No DOI here; the matching record has 10.1/z']);
    const dash = net(['crossref', 200, { message: { title: ['Errors in articles\u2014a review'] } }]);
    assert.deepStrictEqual(await check('@a{e, title={Errors in articles{\\textemdash}a review}, doi={10.1/e}}', dash), []);
    const none = net(['api.crossref.org/works?', 200, { message: { items: [] } }], ['api.openalex.org', 200, { results: [] }]);
    assert(/Not found in Crossref or OpenAlex/.test((await check('@a{d, title={Invented}, year={2018}}', none))[0]));

    // a failed request is not "not found"
    for (const broken of [net(['', 429, {}]), async () => { throw new Error('offline'); }]) {
        for (const bib of [good, '@a{d, title={Invented}}']) {
            const messages = await check(bib, broken);
            assert.strictEqual(messages.length, 1);
            assert(/^Could not check/.test(messages[0]), messages[0]);
        }
    }
    // retracted: Crossref marks the work, and often its title
    for (const [type, word] of [['retraction', 'RETRACTED'], ['expression_of_concern', 'expression of concern']]) {
        const gone = net(['crossref', 200, { message: { title: ['RETRACTED: A study'], 'updated-by': [{ type }] } }]);
        const out = await check('@a{r, title={A study}, doi={10.1/r}}', gone);
        assert.strictEqual(out.length, 1, out.join('\n'));
        assert(out[0].includes(word), out[0]);
    }
    console.log('verify ok');
})().catch(e => { console.error(e); process.exit(1); });
