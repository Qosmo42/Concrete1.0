const assert = require('assert');
const { anonymity, links, checkLink } = require('./checks');

const files = [
    { path: '/p/info.tex', text: '\\author{Ana Souza}\n\\email{ana@puc-rio.br}\n\\affiliation{\\institution{PUC-Rio}\\country{Brazil}}' },
    { path: '/p/a.tex', text: [
        'Fine text about Brazil \\cite{Souza_2020} \\label{sec:souza}.',
        'As Souza showed at PUC-Rio,',
        'our previous work \\url{https://github.com/ana/tool}.',
        '% our prior work by Ana Souza',
        '\\section*{Acknowledgments}',
        'Write to bob@example.org or see https://anonymous.4open.science/r/x.'
    ].join('\n') }
];
const found = anonymity(files).map(p => `${p.line} ${p.message}`);
assert.deepStrictEqual(found.map(f => f.split(' ')[0]), ['2', '2', '3', '3', '5', '6'], found.join('\n'));
for (const word of ['"Souza"', '"PUC-Rio"', 'third person', 'repository', 'Acknowledg', 'E-mail']) assert(found.join().includes(word), word);
assert.deepStrictEqual(anonymity([{ path: '/p/a.tex', text: 'We build on prior work.' }]), []);

const urls = links([
    { path: 'a.tex', text: '\\url{https://a.org/x\\_y} and \\href{http://b.org/p?q=1\\&r=2}{here}, see https://c.org/z. % https://no.org\n' },
    { path: 'm.bib', text: '@misc{k,\n  url = {https://a.org/x\\_y},\n}\n' }
]);
assert.deepStrictEqual(urls.map(u => u.url), ['https://a.org/x_y', 'http://b.org/p?q=1&r=2', 'https://c.org/z', 'https://a.org/x_y']);
assert.strictEqual(urls[3].line, 2);

const answers = (...statuses) => { let i = 0; return async () => ({ status: statuses[i++], ok: statuses[i - 1] < 300 }); };
(async () => {
    assert.strictEqual(await checkLink('https://a.org', answers(200)), null);
    assert.strictEqual(await checkLink('https://a.org', answers(405, 200)), null); // HEAD refused, GET works
    assert(/^Broken/.test(await checkLink('https://a.org', answers(404, 404))));
    assert(/^Could not check/.test(await checkLink('https://a.org', answers(403, 403))));
    const fails = code => async () => { throw Object.assign(new Error('fetch failed'), { cause: { code } }); };
    assert(/^Broken/.test(await checkLink('https://no.invalid', fails('ENOTFOUND'))));
    assert(/^Could not check/.test(await checkLink('https://a.org', fails('ETIMEDOUT'))));
    console.log('checks ok');
})().catch(e => { console.error(e); process.exit(1); });
