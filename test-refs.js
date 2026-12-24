const assert = require('assert');
const { splitEntries, parseId, formatEntry } = require('./library');

// 1. add by ID
assert.deepStrictEqual(parseId(' https://doi.org/10.1016/j.eurger.2015.08.005 '), { type: 'doi', id: '10.1016/j.eurger.2015.08.005' });
assert.deepStrictEqual(parseId('doi:10.1145/3292500.3330701'), { type: 'doi', id: '10.1145/3292500.3330701' });
assert.deepStrictEqual(parseId('https://arxiv.org/pdf/1706.03762v7.pdf'), { type: 'arxiv', id: '1706.03762v7' });
assert.deepStrictEqual(parseId('arXiv:1506.02640'), { type: 'arxiv', id: '1506.02640' });
assert.strictEqual(parseId('attention is all you need'), null);
// doi.org answers on one line; it has to parse and to be written one field per line
const oneLine = ' @article{K_2015, title={A {B}, c}, volume={6}, url={http://x.org/a,b}, month=dec, year={2015} }';
const [e] = splitEntries(oneLine);
assert.strictEqual(e.title, 'A B, c');
assert.strictEqual(e.year, '2015');
const pretty = formatEntry(e.raw, { urldate: '2026-12-19' });
assert.strictEqual(pretty, '@article{K_2015,\n  title={A {B}, c},\n  volume={6},\n  url={http://x.org/a,b},\n  month=dec,\n  year={2015},\n  urldate={2026-12-19}\n}');
const { renameRanges, validKey, checkEntries, resources } = require('./library');

// 2. rename
const tex = '\\cite{a} \\citeonline[p.~2]{b, a} % \\cite{a}\n50\\% \\nocite{ab,a}\n\\cites[1]{x}[2]{a} \\ref{a} \\Citeauthor*{a}';
const ranges = renameRanges(tex, 'a');
assert.strictEqual(ranges.length, 5);
assert(ranges.every(([from, to]) => tex.slice(from, to) === 'a'));
assert(validKey('silva_2020:x-y'));
for (const bad of ['', 'a b', 'a,b', 'a{', 'a}', 'a%', 'a#', 'a\\b']) assert(!validKey(bad), bad);

// 3. check
const problems = checkEntries([
    { path: 'a.bib', text: '@article{k1,\n  title={Same},\n  author={X},\n  year={2000},\n  journal={J},\n  doi={10.1/a},\n}\n@article{K1,\n  title={same!},\n  doi={10.1/A},\n}\n@inproceedings{k3,\n  title={T3},\n  editor={E},\n  date={2001-01},\n  url={http://x},\n}\n@book{ok,\n  title={B},\n  author={X},\n  year={2000},\n  url={http://y},\n  urldate={2020-01-01},\n}\n' }
]).map(p => `${p.line} ${p.message}`);
for (const expected of ['8 Duplicate key "K1"', '8 Same DOI as "k1"', '8 Same title as "k1"', '8 Missing author', '8 Missing year', '8 Missing journal',
    '12 Missing booktitle', '12 Has a URL but no access date (urldate)']) assert(problems.includes(expected), expected);
assert.strictEqual(problems.length, 8, problems.join('\n'));

// 4. open
const [z] = splitEntries('@misc{z,\n  doi = {10.1/x},\n  url = {http://u},\n  file = {Snapshot:/s/a.html:text/html;Preprint PDF:/s/A - B\\: c.pdf:application/pdf},\n}');
assert.deepStrictEqual(resources(z), { pdfs: ['/s/A - B: c.pdf'], url: 'https://doi.org/10.1/x' });
const [u] = splitEntries('@misc{u,\n  url = {file:///etc/passwd},\n  file = {docs/p.pdf},\n}');
assert.deepStrictEqual(resources(u), { pdfs: ['docs/p.pdf'], url: null });
// doi.org sends HTML entities and tags, which LaTeX cannot read
assert.strictEqual(formatEntry('@inproceedings{k, booktitle={Data &amp; Mining 100% <i>C#</i> \\& co}, url={http://x.org/a%20b&amp;c#d}}'),
    '@inproceedings{k,\n  booktitle={Data \\& Mining 100\\% C\\# \\& co},\n  url={http://x.org/a%20b&c#d}\n}');
// doi.org sends month=July; BibTeX only knows jan..dec
assert.strictEqual(formatEntry('@misc{k, month=July, year={2019}}'), '@misc{k,\n  month=jul,\n  year={2019}\n}');
// several projects in one workspace
const { projectRootOf } = require('./library');
const roots = ['/w/projects/Masters', '/w/projects/Masters2'];
assert.strictEqual(projectRootOf('/w/projects/Masters2/chapters/a.tex', roots), '/w/projects/Masters2');
assert.strictEqual(projectRootOf('/w/projects/Masters/main.bib', roots), '/w/projects/Masters');
assert.strictEqual(projectRootOf('/w/README.md', roots), null);
// insert a figure, table, algorithm or listing
const { labelFor, block } = require('./library');
assert.strictEqual(labelFor('fig', 'Arquitetura do Sistema (v2)!', ''), 'fig:arquitetura-do-sistema-v2');
assert.strictEqual(labelFor('tab', 'Results', '\\label{tab:results}\n[label=tab:results-2,x]'), 'tab:results-3');
assert.strictEqual(labelFor('alg', '???', ''), 'alg:item');
assert(block('fig', '50% & more', 'fig:x', 'a b.png').includes('\\includegraphics[width=0.8\\textwidth]{figures/a b.png}\n    \\caption{50\\% \\& more}\n    \\label{fig:x}'));
assert.strictEqual(block('lst', 'Mean', 'lst:mean', 'mean.R'), '\\lstinputlisting[caption={Mean},label=lst:mean,language=R]{codes/mean.R}\n');
assert.strictEqual(block('lst', 'N', 'lst:n', 'n.txt'), '\\lstinputlisting[caption={N},label=lst:n]{codes/n.txt}\n');
assert(block('fig', 'A', 'fig:a', 'a.png', true).includes('\\caption{A}\n    \\Description{A}\n    \\label{fig:a}'));
// cited-only export
const { citedKeys, exportCited, planCite } = require('./library');
assert.deepStrictEqual(citedKeys('\\citestyle{acmauthoryear} \\cite{a, b} % \\cite{no}\n\\citep[p.~1]{A} \\cite{#1}'), ['a', 'b', 'A']);
assert.deepStrictEqual(citedKeys('\\nocite{*}'), ['*']);
const lib = '@string{j = "Journal"}\n@article{a, title={One}, author={X}, year={2000}, journal=j}\n@inproceedings{b, title={Two}, crossref={proc}}\n@book{unused, title={U}}\n@article{A, title={Repeated key}}\n@proceedings{proc, title={Proc}}\n';
const out = exportCited([lib], ['b', 'a', 'gone']);
assert.strictEqual(out.count, 3);
assert.deepStrictEqual(out.missing, ['gone']);
assert.deepStrictEqual(splitEntries(out.text).map(x => x.key), ['a', 'b', 'proc']);
assert(out.text.startsWith('@string{j = "Journal"}') && !out.text.includes('unused'));
assert.strictEqual(exportCited([lib], ['*']).count, 4);
// Zotero pick -> keys to cite and entries to append
const mine = '@article{Other, title={Mine}, doi={10.1/m}}';
const plan = planCite(mine, '@article{zk, title={Mine!}, doi={10.1/M}}\n@book{k, title={Other}}\n@book{n, title={New}}');
assert.deepStrictEqual(plan.keys, ['Other', 'Othera', 'New']);
assert.deepStrictEqual(splitEntries(plan.append).map(x => x.key), ['Othera', 'New']);
assert.deepStrictEqual(planCite(mine, ''), { keys: [], append: '' });
// no DOI and no URL is a warning
assert.deepStrictEqual(checkEntries([{ path: 'n.bib', text: '@book{n, title={T}, author={A}, year={2000}}' }]).map(p => p.message), ['No link (DOI or URL)']);
const { parse } = require('./parse');
const cited = parse([{ path: 'n.bib', text: '@book{n, title={T}}\n@book{u, title={U}, url={https://x.org}}' }]);
assert.deepStrictEqual(cited.map(i => [i.key, i.noLink]), [['n', true], ['u', false]]);
// delete a citation from the text
const { removeCites } = require('./library');
const del = t => removeCites(t, 'a');
assert.strictEqual(del('One~\\cite{a}. Two \\citep[p.~1]{a} more.'), 'One. Two more.');
assert.strictEqual(del('\\cite{a, b} \\cite{b,a,c} \\cites[1]{a}[2]{b}'), '\\cite{b} \\cite{b,c} \\cites[2]{b}');
// a line holding only the citation goes too: a blank line would start a new paragraph
assert.strictEqual(del('x\n  \\nocite{a} \\cite{a}\ny\n\nz % \\cite{a}'), 'x\ny\n\nz % \\cite{a}');
assert.strictEqual(del('\\cite{ab} \\citestyle{a}'), '\\cite{ab} \\citestyle{a}');
// keys come from the title
const { titleKeys } = require('./library');
const keys = t => splitEntries(titleKeys(t)).map(x => x.key);
assert.deepStrictEqual(keys('@misc{a_2017, title={Attention {Is} All You Need}}'), ['Attention_Is_All_You_Need']);
assert.deepStrictEqual(keys("@book{b, title={{AI}-{Powered}, {But} a{\\c{c}}\\~ao{\\textemdash}100\\% {S{\\o}ren}?}}"), ['AI_Powered_But_acao_100_Soren']);
assert.deepStrictEqual(keys('@misc{x, title={Same}}\n@misc{y, title={same}}\n@misc{z, note={no title}}'), ['Same', 'samea', 'z']);
// delete a figure, table, listing... and what points to it
const { removeLabel } = require('./library');
const fig = 'See Figure~\\ref{fig:a} and \\Cref{fig:a,fig:b}.\n\\begin{figure}[t]\n  \\includegraphics{x}\n  \\label{fig:a}\n\\end{figure}\nEnd \\ref{fig:ab}.';
assert.deepStrictEqual(removeLabel(fig, 'fig:a'), { text: 'See Figure and \\Cref{fig:b}.\nEnd \\ref{fig:ab}.', blocks: 1, labels: 0 });
assert.strictEqual(removeLabel('a\n\\lstinputlisting[caption={x [y]},label=lst:m,language=R]{codes/m.R}\nb', 'lst:m').text, 'a\nb');
assert.strictEqual(removeLabel('a\n\\begin{lstlisting}[label={lst:m}]\ncode\n\\end{lstlisting}\nb', 'lst:m').text, 'a\nb');
// subfigures have their own labels: the whole figure still goes
assert.strictEqual(removeLabel('\\begin{figure*}\\begin{subfigure}{1cm}\\label{s}\\end{subfigure}\\label{f}\\end{figure*}\nz', 'f').text, 'z');
// shared by several equations, or a section: only the label and the references go
assert.deepStrictEqual(removeLabel('\\begin{align}a\\label{eq:a}\\\\b\\label{eq:b}\\end{align} \\eqref{eq:a}', 'eq:a'),
    { text: '\\begin{align}a\\\\b\\label{eq:b}\\end{align}', blocks: 0, labels: 1 });
assert.strictEqual(removeLabel('\\section{S}\\label{sec:s}\nText. % \\ref{sec:s}', 'sec:s').text, '\\section{S}\nText. % \\ref{sec:s}');
// alt text: ACM reads \Description, other classes the alt key of the image
assert(block('fig', 'C', 'fig:c', 'a.png', true, 'Peak 90% in 2025').includes('\\caption{C}\n    \\Description{Peak 90\\% in 2025}'));
assert(block('fig', 'C', 'fig:c', 'a.png', false, 'A, then B').includes('\\includegraphics[width=0.8\\textwidth,alt={A, then B}]{figures/a.png}'));
assert(!block('fig', 'C', 'fig:c', 'a.png', false, '').includes('alt='));
assert(block('fig', 'C', 'fig:c', 'a.png', true).includes('\\begin{figure}[!htbp]\n    \\centering\n    \\includegraphics[width=\\linewidth]')); // ACM: one column
assert(block('fig', 'C', 'fig:c', 'a.pdf', true, '', true).includes('\\begin{figure*}') && block('fig', 'C', 'fig:c', 'a.pdf', true, '', true).includes('width=\\textwidth') && block('fig', 'C', 'fig:c', 'a.pdf', true, '', true).endsWith('\\end{figure*}\n'));
console.log('refs ok');
