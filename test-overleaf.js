// A local bare repository stands in for Overleaf.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { sync, parseUrl } = require('./overleaf');

assert.strictEqual(parseUrl('git clone https://git@git.overleaf.com/0123abc456 My_Paper'), 'https://git.overleaf.com/0123abc456');
assert.strictEqual(parseUrl('https://git.overleaf.com/0123abc456'), 'https://git.overleaf.com/0123abc456');
assert.strictEqual(parseUrl('https://evil.example/git.overleaf.com/0123abc456'), null);

(async () => {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'overleaf-'));
    const p = (...a) => path.join(t, ...a);
    const write = (f, text) => { fs.mkdirSync(path.dirname(p(f)), { recursive: true }); fs.writeFileSync(p(f), text); };
    const read = f => fs.readFileSync(p(f), 'utf8');
    const git = (dir, ...a) => execFileSync('git', ['-C', p(dir), '-c', 'user.name=c', '-c', 'user.email=c@c', ...a], { stdio: 'pipe' }).toString();
    const theirs = (msg = 'their edit') => { git('friend', 'add', '-A'); git('friend', 'commit', '-qm', msg); git('friend', 'push', '-q'); };
    const pull = () => git('friend', 'pull', '-q');

    // Overleaf already has a blank project; my folder has a paper.
    execFileSync('git', ['init', '-q', '--bare', '-b', 'master', p('overleaf.git')]);
    execFileSync('git', ['clone', '-q', p('overleaf.git'), p('friend')], { stdio: 'pipe' });
    write('friend/main.tex', 'blank project\n');
    git('friend', 'checkout', '-qb', 'master'); git('friend', 'add', '-A'); git('friend', 'commit', '-qm', 'new'); git('friend', 'push', '-qu', 'origin', 'master');
    write('paper/main.tex', 'one\ntwo\nthree\nfour\nfive\n');
    write('paper/pdf/main.pdf', 'built');
    write('paper/main.tex.bak', 'backup');
    const opts = { root: p('paper'), gitDir: p('link.git'), url: p('overleaf.git') };

    // first link: the two main.tex differ, so it asks which to keep
    let r = await sync({ ...opts, push: true });
    assert.deepStrictEqual(r.differ, ['main.tex']);
    assert(!fs.existsSync(p('link.git')), 'nothing kept after asking');
    r = await sync({ ...opts, push: true, keep: 'mine' });
    assert(r.pushed);
    pull();
    assert.strictEqual(read('friend/main.tex'), read('paper/main.tex'));
    assert(!fs.existsSync(p('friend/pdf')) && !fs.existsSync(p('friend/main.tex.bak')), 'sent build files');

    // both edit different lines: merged, nobody loses anything
    write('friend/main.tex', 'ONE\ntwo\nthree\nfour\nfive\n'); write('friend/new.tex', 'theirs\n'); theirs();
    write('paper/main.tex', 'one\ntwo\nthree\nfour\nFIVE\n');
    r = await sync({ ...opts, push: false });
    assert.strictEqual(read('paper/main.tex'), 'ONE\ntwo\nthree\nfour\nFIVE\n');
    assert.strictEqual(read('paper/new.tex'), 'theirs\n');
    pull();
    assert(read('friend/main.tex').includes('five'), 'Get must not send');
    await sync({ ...opts, push: true }); pull();
    assert(read('friend/main.tex').includes('FIVE'));

    // same line: markers in my file, nothing sent until resolved
    write('friend/main.tex', 'ONE\ntheirs\nthree\nfour\nFIVE\n'); theirs();
    write('paper/main.tex', 'ONE\nmine\nthree\nfour\nFIVE\n');
    r = await sync({ ...opts, push: true });
    assert.deepStrictEqual(r.conflicts, ['main.tex']);
    assert(read('paper/main.tex').includes('<<<<<<<'));
    pull(); assert(!read('friend/main.tex').includes('mine'));
    await assert.rejects(sync({ ...opts, push: true }), /main\.tex/);
    write('paper/main.tex', 'ONE\nboth\nthree\nfour\nFIVE\n');
    assert((await sync({ ...opts, push: true })).pushed); pull();
    assert.strictEqual(read('friend/main.tex'), read('paper/main.tex'));

    // deletions travel both ways
    fs.rmSync(p('friend/new.tex')); theirs();
    await sync({ ...opts, push: false });
    assert(!fs.existsSync(p('paper/new.tex')));
    assert(fs.existsSync(p('paper/pdf/main.pdf')) && fs.existsSync(p('paper/main.tex.bak')));
    // the page that creates a new Overleaf project from a folder
    const { uploadPage } = require('./overleaf');
    write('up/My "Paper"/main.tex', '\\documentclass{article}');
    write('up/My "Paper"/.latexmkrc', '$pdf_mode = 1;');
    write('up/My "Paper"/chapters/a.tex', 'a');
    for (const skip of ['pdf/main.pdf', 'main.tex.bak', 'main.aux', '.localleaf/settings.json', '.vscode/x.json', '.git/config']) write(`up/My "Paper"/${skip}`, 'x');
    const html = await uploadPage(p('up/My "Paper"'));
    assert(html.includes('action="https://www.overleaf.com/docs" method="post"'));
    assert(html.includes('value="My &quot;Paper&quot;"'), 'name not escaped');
    fs.writeFileSync(p('up.zip'), Buffer.from(html.match(/base64,([^"]+)"/)[1], 'base64'));
    const names = execFileSync('unzip', ['-Z1', p('up.zip')]).toString().split('\n').filter(n => n && !n.endsWith('/')).sort();
    assert.deepStrictEqual(names, ['.latexmkrc', 'chapters/a.tex', 'main.tex']);
    console.log('overleaf ok');
})().catch(e => { console.error(e.stack); process.exit(1); });
