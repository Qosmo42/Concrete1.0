const vscode = require('vscode');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

exports.run = async () => {
    await vscode.extensions.getExtension('local.tex-manager').activate(); // registers the commands
    const refs = require('./refs');
    const workspace = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const root = path.join(workspace, 'projects', "Master's Dissertation");
    const other = path.join(workspace, 'projects', 'Other');
    const open = f => vscode.window.showTextDocument(vscode.Uri.file(f));
    await open(path.join(root, 'main.tex'));
    const read = f => fs.readFileSync(path.join(root, f), 'utf8');
    const bibPath = path.join(root, 'main.bib');
    const answer = value => { vscode.window.showInputBox = async () => value; };
    const step = name => console.log(`STEP ok: ${name}`);

    // A stand-in for the Zotero app, so the real library is never touched. HOME is a scratch folder.
    const library = [], imports = [], realFetch = global.fetch;
    let running = true;
    global.fetch = async (url, options = {}) => {
        if (!String(url).startsWith('http://127.0.0.1:23119/')) return realFetch(url, options);
        if (!running) throw new Error('fetch failed');
        if (String(url).includes('/connector/import')) {
            imports.push(options.body);
            library.push(options.body.replace(/^(@\w+\{)[^,]+/, `$1zoteroKey${library.length}`)); // Zotero makes its own keys
            return new Response('[]', { status: 201 });
        }
        return Response.json(library.map((bibtex, i) => ({ key: `ITEM${i}`, bibtex, data: { tags: [] } })), { headers: { 'Total-Results': String(library.length) } });
    };
    const zoteroBib = () => fs.readFileSync(path.join(require('os').homedir(), 'references', 'zotero.bib'), 'utf8');
    const project = read('main.bib');

    answer('10.1145/3292500.3330701');
    await refs.addById();
    assert.strictEqual(imports.length, 1, 'not sent to Zotero');
    assert(/urldate=\{\d{4}-\d\d-\d\d\}/.test(imports[0]), 'no access date');
    assert(zoteroBib().includes('zoteroKey0'), 'library not synced');
    assert.strictEqual(read('main.bib'), project, 'project must not change');
    step('add by DOI goes to Zotero');

    answer('https://arxiv.org/abs/1810.04805');
    await refs.addById();
    assert(zoteroBib().includes('1810.04805'), 'arXiv entry not in library');
    step('add by arXiv ID goes to Zotero');

    answer('arXiv:1810.04805');
    await refs.addById();
    assert.strictEqual(imports.length, 2, 'imported twice');
    step('no duplicate in Zotero');

    running = false;
    answer('10.1016/j.eurger.2015.08.005');
    await refs.addById();
    assert.strictEqual(imports.length, 2);
    running = true;
    step('Zotero closed: nothing changes');

    for (const entry of require('./library').splitEntries(zoteroBib())) {
        await vscode.commands.executeCommand('texManager.addReference', { entry });
    }
    // The project may already hold one of these works under another key; it must not be doubled.
    const { findSame, splitEntries } = require('./library');
    for (const entry of splitEntries(zoteroBib())) assert(findSame(read('main.bib'), { ...entry, key: '' }), 'not added to project');
    assert.strictEqual(read('main.bib').split('eprint={1810.04805}').length, 2, 'doubled');
    step('library entry added to project');

    answer('vaswani2017attention');
    await refs.rename({ entry: { key: 'Attention_Is_All_You_Need', file: bibPath } });
    assert(read('main.bib').includes('@misc{vaswani2017attention,'), 'bib key not renamed');
    assert(read('chapters/1-introduction.tex').includes('\\cite{vaswani2017attention}'), 'cite not renamed');
    step('rename');

    const problems = await refs.check();
    const shown = vscode.languages.getDiagnostics(vscode.Uri.file(bibPath)).filter(d => d.source === 'TeX Manager');
    assert.strictEqual(shown.length, problems.length);
    for (const p of problems) console.log(`CHECK main.bib:${p.line} ${p.key}: ${p.message}`);
    step('check references');

    for (const e of require('./library').splitEntries(read('main.bib'))) {
        const t = await refs.target({ entry: { key: e.key, file: bibPath } });
        console.log(`OPEN ${e.key} -> ${t ? t.pdf || t.url : 'nothing'}`);
    }
    step('resolve PDF or link');

    const masters = read('main.bib');
    const otherBib = () => fs.readFileSync(path.join(other, 'main.bib'), 'utf8');
    await open(path.join(other, 'chapters', '1-introduction.tex'));
    const [first] = require('./library').splitEntries(zoteroBib());
    await vscode.commands.executeCommand('texManager.addReference', { entry: first });
    assert(otherBib().includes(first.key) && read('main.bib') === masters, 'added to the wrong project');
    await refs.check();
    assert.strictEqual(vscode.languages.getDiagnostics(vscode.Uri.file(bibPath)).filter(d => d.source === 'TeX Manager').length, 0);
    step('commands follow the project of the open file');

    answer('renamed2017');
    await refs.rename({ entry: { key: 'vaswani2017attention', file: bibPath } });
    assert(read('main.bib').includes('renamed2017') && !otherBib().includes('renamed2017'), 'rename left its project');
    step('rename stays inside its project');

    // Insert all four at the end of a chapter.
    const chapter = path.join(root, 'chapters', '5-conclusions.tex');
    const editor = await open(chapter);
    const end = editor.document.positionAt(editor.document.getText().length);
    editor.selection = new vscode.Selection(end, end);
    for (const [kind, file] of [['Figure', 'image01.png'], ['Table'], ['Algorithm'], ['Code listing', 'mean.R']]) {
        vscode.window.showQuickPick = async items => typeof items[0] === 'string' ? file : items.find(i => i.label === kind);
        answer(`Inserted ${kind} 100%`);
        await vscode.commands.executeCommand('texManager.insert');
        const bottom = editor.document.positionAt(editor.document.getText().length);
        editor.selection = new vscode.Selection(bottom, bottom);
    }
    await editor.document.save();
    for (const label of ['fig:inserted-figure-100', 'tab:inserted-table-100', 'alg:inserted-algorithm-100', 'lst:inserted-code-listing-100']) {
        assert(editor.document.getText().includes(label), `missing ${label}`);
    }
    step('insert figure, table, algorithm, listing');

    // PDF of changes (skipped without latexdiff: set LATEXDIFF).
    const { execFileSync } = require('child_process');
    const has = (() => { try { execFileSync(process.env.LATEXDIFF || 'latexdiff', ['--version']); return true; } catch { return false; } })();
    if (has) {
        const git = (...a) => execFileSync('git', ['-C', workspace, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
        git('init', '-q'); git('add', '.'); git('commit', '-qm', 'base');
        await open(chapter);
        vscode.window.showQuickPick = async items => items[0];
        await vscode.commands.executeCommand('texManager.changes');
        assert(fs.readdirSync(path.join(root, 'pdf')).some(f => /^changes-since-\w{7}\.pdf$/.test(f)), 'no PDF of changes');
        step('PDF of changes since a commit');
    }

    const commands = await vscode.commands.getCommands(true);
    assert(commands.includes('texManager.overleafGet') && commands.includes('texManager.overleafSend'));
    assert(commands.includes('texManager.overleafUpload'));
    step('Overleaf commands registered');

    vscode.window.showQuickPick = async () => 'puc-rio';
    answer('Second');
    await vscode.commands.executeCommand('texManager.newProject');
    const second = path.join(workspace, 'projects', 'Second');
    for (const f of ['main.tex', 'main.bib', '.latexmkrc', 'chapters/1-introduction.tex', 'figures/example.png', 'styles/thesispuc.cls']) {
        assert(fs.existsSync(path.join(second, f)), `new project lacks ${f}`);
    }
    assert(!fs.existsSync(path.join(second, '.vscode')));
    assert.strictEqual(vscode.window.activeTextEditor.document.uri.fsPath, path.join(second, 'main.tex'));
    step('new project in projects/');
};
