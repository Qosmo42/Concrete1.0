const assert = require('assert');
const { parse, status } = require('./parse');

const items = parse([
    { path: 'a.tex', text: '% \\cite{no}\n50\\% \\citeonline[p.~2]{k1, k2}\n\\Cref{fig:a,tab:b}\n\\label{fig:a}\n\\lstinputlisting[label=lst:m,language=R]{m.R}' },
    { path: 'a.bib', text: '@misc{k1,\n  title = {The {Title}},\n}\n' }
]);
const get = key => items.find(i => i.key === key);
assert(!get('no'));
assert.strictEqual(get('k1').uses[0].line, 2);
assert.strictEqual(get('k1').title, 'The Title');
assert.strictEqual(status(get('k2')), 'missing from .bib');
assert.strictEqual(status(get('tab:b')), 'label not defined');
assert.strictEqual(status(get('fig:a')), '1 use(s)');
assert.strictEqual(status(get('lst:m')), 'unused');
const listed = parse([
    { path: 'a.bib', text: '@misc{k1,\n  title = {T},\n}\n' },
    { path: 'main.bbl', text: '\\bibitem[A et al.\n 2020]{k1}\n\\abntrefinfo{A}\n{A. T.}\n' }
]);
assert.strictEqual(listed[0].listed.line, 4);
const fig = parse([
    { path: 'a.tex', text: '\\label{fig:a}' },
    { path: 'main.aux', text: '\\newlabel{fig:a}{{1.1}{15}{A {nested} title}{figure.caption.5}{}}\n' },
    { path: 'main.lof', text: '\\addvspace {10pt}\n\\contentsline {figure}{\\numberline {1.1}{\\ignorespaces A}}{15}{figure.caption.5}%\n' }
]);
assert.strictEqual(fig[0].listed.line, 2);
const { splitEntries, findSame, bibName } = require('./library');
// figures without a description (\Description or alt=) are flagged; other floats are not
const figures = parse([{ path: 'f.tex', text: [
    '\\begin{figure}\\includegraphics{a}\\label{fig:none}\\end{figure}',
    '\\begin{figure*}\\Description{Bars}\\label{fig:acm}\\end{figure*}',
    '\\begin{figure}\\includegraphics[width=\\textwidth,alt={Bars}]{a}\\label{fig:alt}\\end{figure}',
    '\\begin{figure}\\Description{ } % \\Description{no}\n\\label{fig:empty}\\end{figure}',
    '\\begin{table}\\label{tab:t}\\end{table}'
].join('\n') }]);
assert.deepStrictEqual(figures.filter(i => i.noAlt).map(i => i.key).sort(), ['fig:empty', 'fig:none']);

// outline: the document in reading order, floats under the heading they sit in
const { outline } = require('./parse');
const doc = outline([
    { path: '/p/main.tex', text: '\\documentclass{a}\n\\input{sec/eval}\n% \\input{sec/no}\n\\section*{Data}\n\\input{main}' },
    { path: '/p/sec/eval.tex', text: '\\section{Evaluation \\texorpdfstring{Design}{D}}\\label{s}\n\\subsection[Short]{Results {Rated}}\n\\input{tab.tex}\n\\begin{figure*}\n\\caption[s]{The {big} one}\n\\end{figure*}\n\\lstinputlisting[caption={Mean [x]},label=l]{c.R}\n\\subsection{Next}\n\\begin{algorithm}\\label{alg:x}\\end{algorithm}' },
    { path: '/p/tab.tex', text: '\\begin{table}\\caption{Scores}\\end{table}' }
], '/p/main.tex');
const shape = list => list.map(n => [n.kind, n.label, n.line, ...(n.children.length ? [shape(n.children)] : [])]);
assert.deepStrictEqual(shape(doc), [
    ['section', 'Evaluation Design', 1, [
        ['subsection', 'Results Rated', 2, [['table', 'Scores', 1], ['figure', 'The big one', 4], ['listing', 'Mean [x]', 7]]],
        ['subsection', 'Next', 8, [['algorithm', 'alg:x', 9]]]
    ]],
    ['section', 'Data', 4]
]);

// the reference list closes the outline: what is cited, in the order it is first cited
const cited = outline([
    { path: '/p/main.tex', text: '\\documentclass{a}\n\\section{A}\n\\cite{b,gone} \\cite{a,b}\n\\bibliographystyle{x}\n\\bibliography{main}' },
    { path: '/p/main.bib', text: '@misc{a, title={Alpha}}\n@misc{b, title={{Beta} B}}\n@misc{unused, title={U}}' }
], '/p/main.tex');
assert.deepStrictEqual(shape(cited), [['section', 'A', 2], ['references', 'References', 5,
    [['reference', 'Beta B', 2], ['reference', 'gone (not in the .bib)', 3], ['reference', 'Alpha', 1]]]]);

const [e] = splitEntries('@comment{x,}\n@misc{k1,\n  title = {A {B} c},\n  year={2020},\n}\njunk');
assert.strictEqual(e.title, 'A B c');
assert(e.raw.endsWith('}') && !e.raw.includes('junk'));
assert(findSame('@misc{other,\n title={a b C},\n}', e));
assert(!findSame('', e));
assert.strictEqual(bibName('% \\bibliography{no}\n\\bibliography{abnt-english,main}'), 'main.bib');
const { entryRange } = require('./library');
const two = '@misc{a,\n  title={A},\n}\n\n@misc{b,\n  title={B},\n}\n';
const [from, to] = entryRange(two, 'a');
assert.strictEqual(two.slice(0, from) + two.slice(to), '@misc{b,\n  title={B},\n}\n');
assert.strictEqual(entryRange(two, 'zz'), null);
console.log('ok');
