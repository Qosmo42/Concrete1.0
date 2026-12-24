const assert = require('assert');
const T = require('./table');

// paste: Excel gives tabs; CSV may quote; Brazilian Excel writes ";"
assert.deepStrictEqual(T.parseDelimited('a\tb\r\n1\t2,5\r\n'), [['a', 'b'], ['1', '2,5']]);
assert.deepStrictEqual(T.parseDelimited('a,"b, ""c""",d\n1,2,3'), [['a', 'b, "c"', 'd'], ['1', '2', '3']]);
assert.deepStrictEqual(T.parseDelimited('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']]);
assert.deepStrictEqual(T.parseDelimited('one\ntwo'), [['one'], ['two']]);

let m = T.setCells(T.blank(2, 2), 0, 0, [['Name', 'Score_%', 'N'], ['a&b', '90%', '$x_1$'], ['c', '7', '\\textbf{x_y}']]);
assert.deepStrictEqual([m.rows.length, m.rows[0].length, m.align.length], [3, 3, 3]);
assert.strictEqual(T.toLatex(m), '\\begin{tabular}{lll}\n\\toprule\nName & Score\\_\\% & N \\\\\n\\midrule\na\\&b & 90\\% & $x_1$ \\\\\nc & 7 & \\textbf{x_y} \\\\\n\\bottomrule\n\\end{tabular}');

// merge across and down, then read the result back unchanged
m = T.merge(T.setCells(T.blank(3, 3), 0, 0, [['H', '', 'z'], ['r', '1', '2'], ['', '3', '4']]), 0, 0, 0, 1);
m = T.merge(structuredClone(m), 1, 0, 2, 0);
const latex = T.toLatex(m);
assert(latex.includes('\\multicolumn{2}{l}{H} & z \\\\') && latex.includes('\\multirow{2}{*}{r} & 1 & 2 \\\\\n & 3 & 4 \\\\'), latex);
assert.strictEqual(T.toLatex(T.fromLatex(latex)), latex);
// merging keeps every text; unmerging gives single cells again
assert.strictEqual(T.merge(T.setCells(T.blank(1, 2), 0, 0, [['a', 'b']]), 0, 0, 0, 1).rows[0][0].text, 'a b');
assert.deepStrictEqual(T.unmerge(structuredClone(m), 0, 0).rows[0].map(c => c.text), ['H', '', 'z']);
// a selection that cuts through a merged cell grows to hold all of it
assert.deepStrictEqual([T.merge(structuredClone(m), 0, 1, 1, 1).rows[0][0].colspan, T.merge(structuredClone(m), 0, 1, 1, 1).rows[0][0].rowspan], [2, 3]);
assert.strictEqual(T.removeRow(structuredClone(m), 1).rows.length, 2);
assert.strictEqual(T.removeColumn(T.addColumn(structuredClone(m), 3), 0).rows[0].length, 3);
assert.strictEqual(T.addRow(structuredClone(m), 0).rows.length, 4);

// whatever would be lost on rewrite is refused
for (const body of ['{lp{3cm}}\na & b \\\\', '{ll}\n\\toprule\na & b \\\\\n\\cmidrule{1-2}\nc & d \\\\', '{ll}\na & b \\\\ % note\n', '{ll}\na & b \\\\[2pt]\n', '{ll}\na & b & c \\\\', '{ll}\na & b \\\\\n\\midrule\nc & d \\\\\n\\midrule\ne & f \\\\']) {
    assert.strictEqual(T.fromLatex(`\\begin{tabular}${body}\\end{tabular}`), null, body);
}
const doc = '\\begin{table}\n\\caption{C}\n\\begin{tabular}{lr}\n\\toprule\nA & B \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}\ntext';
assert.strictEqual(T.tabularAt(doc, 3).text, T.tabularAt(doc, doc.indexOf('A &')).text); // on the caption too
assert.strictEqual(T.tabularAt(doc, doc.length), null);
assert.strictEqual(T.tabularAt('\\begin{table}\\begin{tabularx}{1cm}{X}a\\end{tabularx}\\end{table}', 20).unsupported, true);
console.log('table ok');
