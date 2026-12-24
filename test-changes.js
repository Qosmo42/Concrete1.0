// Needs git, latexmk and latexdiff (LATEXDIFF=/path/to/latexdiff if not on PATH).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { commits, buildChanges } = require('./changes');

(async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'changes-'));
    const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
    const write = (f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); };
    const main = '\\documentclass{article}\n\\begin{document}\n\\input{chapters/a}\n\\bibliographystyle{plain}\n\\bibliography{main}\n\\end{document}\n';
    git('init', '-q');
    write('src/main.tex', main);
    write('src/chapters/a.tex', 'The old sentence about ducks~\\cite{gone}.\n');
    write('src/main.bib', '@book{gone, author={A. Uthor}, title={Gone Book}, publisher={P}, year={2000}}\n');
    git('add', '.'); git('commit', '-qm', 'first');
    // the folder moves (not committed yet), the text changes and a reference disappears
    fs.mkdirSync(path.join(repo, 'projects'));
    git('mv', 'src', "projects/My Paper's");
    const root = path.join(repo, 'projects', "My Paper's");
    write("projects/My Paper's/chapters/a.tex", 'The new sentence about geese.\n');
    write("projects/My Paper's/main.bib", '');

    const [first] = await commits(root);
    assert(first.label.includes('first'));
    const { pdf, errors } = await buildChanges(root, first.hash);
    assert.strictEqual(path.dirname(pdf), path.join(root, 'pdf'));
    const text = execFileSync('pdftotext', [pdf, '-']).toString();
    for (const word of ['ducks', 'geese', 'Gone Book']) assert(text.includes(word), `missing ${word} in:\n${text}`);
    assert.strictEqual(errors, false);
    assert.strictEqual(fs.readFileSync(path.join(root, 'main.bib'), 'utf8'), '', 'project must not change');

    write('new/main.tex', main);
    await assert.rejects(buildChanges(path.join(repo, 'new'), first.hash), /not in that commit/);
    console.log('changes ok');
})().catch(e => { console.error(e.message); process.exit(1); });
