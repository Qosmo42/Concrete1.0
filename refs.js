// Add by DOI/arXiv ID, rename a key, check references, open a reference's PDF or link.
const vscode = require('vscode');
const fs = require('fs/promises');
const path = require('path');
const { splitEntries, findSame, parseId, formatEntry, validKey, renameRanges, checkEntries, resources, citedKeys, exportCited, removeCites, removeLabel, entryRange } = require('./library');
const { verifyEntry } = require('./verify');
const { anonymity, links, checkLink } = require('./checks');
const project = require('./project');
const { pullZotero, importToZotero } = require('./manager');

async function documents(root, glob) {
    if (!root) return [];
    const uris = await project.files(root, glob);
    return Promise.all(uris.filter(u => !path.basename(u.fsPath).startsWith('abnt')).map(u => vscode.workspace.openTextDocument(u)));
}

async function addById() {
    const input = await vscode.window.showInputBox({
        prompt: 'DOI or arXiv ID (a link works too)',
        validateInput: v => !v || parseId(v) ? null : 'Not a DOI or an arXiv ID'
    });
    const found = input && parseId(input);
    if (!found) return;
    const id = found.id.split('/').map(encodeURIComponent).join('/');
    const url = found.type === 'doi' ? `https://doi.org/${id}` : `https://arxiv.org/bibtex/${id}`;
    let entry;
    try {
        const res = await fetch(url, { headers: { Accept: 'application/x-bibtex' }, signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
        [entry] = splitEntries(await res.text());
        if (!entry) throw new Error('no BibTeX in the answer');
    } catch (e) {
        return vscode.window.showErrorMessage(`TeX Manager: could not fetch ${found.id}: ${e.message}`);
    }
    // ABNT wants the access date next to a URL.
    const today = new Date().toLocaleDateString('sv'); // yyyy-mm-dd, local time
    const raw = formatEntry(entry.raw, /\burl\s*=/i.test(entry.raw) ? { urldate: today } : {});
    await saveToZotero(found.id, entry, raw);
}

// Zotero is where references live; projects take them from the Reference library.
async function saveToZotero(id, entry, raw) {
    // Zotero makes its own keys, so the same work is recognised by DOI or title.
    const same = text => findSame(text, { ...entry, key: '' });
    try {
        let saved = same(await pullZotero());
        const already = Boolean(saved);
        if (!already) {
            await importToZotero(raw);
            saved = same(await pullZotero());
        }
        vscode.window.showInformationMessage(`${already ? 'Already in Zotero' : 'Saved to Zotero'}: ${saved ? saved.title || saved.key : id}. Add it to a project from Reference library.`);
    } catch (e) {
        vscode.window.showErrorMessage(`TeX Manager: could not save ${id} to Zotero (${e.message}). Is Zotero open, with local access allowed in Settings → Advanced?`);
    }
}

// node.entry = { key, file }
async function rename(node) {
    if (!node) return;
    const { key, file } = node.entry;
    const root = await project.current(file);
    const bibs = await documents(root, '**/*.bib');
    const others = bibs.flatMap(d => splitEntries(d.getText()).map(e => e.key.toLowerCase())).filter(k => k !== key.toLowerCase());
    const next = await vscode.window.showInputBox({
        prompt: `New key for ${key}`,
        value: key,
        validateInput: v => !validKey(v) ? 'No spaces, commas, braces, %, # or \\' : others.includes(v.toLowerCase()) ? 'Another reference already uses this key' : null
    });
    if (!next || next === key || !validKey(next) || others.includes(next.toLowerCase())) return;

    const bib = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    const entry = splitEntries(bib.getText()).find(e => e.key === key);
    if (!entry) return vscode.window.showErrorMessage(`TeX Manager: ${key} is no longer in ${path.basename(file)}.`);

    // One edit for every file, so it can be undone as one.
    const edit = new vscode.WorkspaceEdit();
    const changed = new Set();
    const replace = (doc, from, to) => {
        edit.replace(doc.uri, new vscode.Range(doc.positionAt(from), doc.positionAt(to)), next);
        changed.add(doc);
    };
    const header = bib.getText().indexOf(entry.raw) + entry.raw.indexOf(key, entry.raw.indexOf('{'));
    replace(bib, header, header + key.length);
    let cites = 0;
    for (const doc of await documents(root, '**/*.tex')) {
        for (const [from, to] of renameRanges(doc.getText(), key)) {
            replace(doc, from, to);
            cites++;
        }
    }
    if (!await vscode.workspace.applyEdit(edit)) return vscode.window.showErrorMessage('TeX Manager: the rename was not applied.');
    for (const doc of changed) {
        if (!await doc.save()) vscode.window.showErrorMessage(`TeX Manager: could not save ${doc.fileName}`);
    }
    vscode.window.showInformationMessage(`Renamed to ${next}: ${cites} citation(s) updated.`);
}

let diagnostics;

async function check() {
    const docs = await documents(await project.current(), '**/*.bib');
    const problems = checkEntries(docs.map(d => ({ path: d.uri.fsPath, text: d.getText() })));
    diagnostics.clear();
    for (const doc of docs) {
        diagnostics.set(doc.uri, problems.filter(p => p.path === doc.uri.fsPath).map(p => {
            const d = new vscode.Diagnostic(doc.lineAt(p.line - 1).range, `${p.key}: ${p.message}`, vscode.DiagnosticSeverity.Warning);
            d.source = 'TeX Manager';
            return d;
        }));
    }
    return problems;
}

async function checkAndShow() {
    const problems = await check();
    if (!problems.length) return vscode.window.showInformationMessage('TeX Manager: no problems in the references.');
    await vscode.commands.executeCommand('workbench.actions.view.problems');
}

let online;

async function verifyOnline() {
    const root = await project.current();
    const docs = await documents(root, '**/*.bib');
    const entries = docs.flatMap(doc => splitEntries(doc.getText()).map(entry => ({ doc, entry })));
    if (!entries.length) return vscode.window.showInformationMessage('TeX Manager: no references to verify.');
    const found = new Map(docs.map(d => [d, []]));
    let checked = 0, flagged = 0;
    online.clear();
    await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Verifying references', cancellable: true },
        async (progress, token) => {
            // One at a time: these are free public services.
            for (const { doc, entry } of entries) {
                if (token.isCancellationRequested) return;
                progress.report({ message: `${checked + 1}/${entries.length} ${entry.key}`, increment: 100 / entries.length });
                const messages = await verifyEntry(entry, fetch);
                checked++;
                if (!messages.length) continue;
                flagged++;
                const line = doc.positionAt(Math.max(0, doc.getText().indexOf(entry.raw))).line;
                for (const message of messages) {
                    const d = new vscode.Diagnostic(doc.lineAt(line).range, `${entry.key}: ${message}`, vscode.DiagnosticSeverity.Warning);
                    d.source = 'TeX Manager (online)';
                    found.get(doc).push(d);
                }
                online.set(doc.uri, found.get(doc));
            }
        });
    vscode.window.showInformationMessage(`TeX Manager: ${checked} of ${entries.length} references checked, ${flagged} to look at (see Problems).`);
    if (flagged) await vscode.commands.executeCommand('workbench.actions.view.problems');
}

async function exportCitedReferences() {
    const root = await project.current();
    if (!root) return vscode.window.showErrorMessage('TeX Manager: open a LaTeX project first.');
    const texts = async glob => (await documents(root, glob)).map(d => d.getText());
    const keys = [...new Set((await texts('**/*.tex')).flatMap(citedKeys))];
    const { text, missing, count } = exportCited(await texts('**/*.bib'), keys);
    if (!count) return vscode.window.showInformationMessage('TeX Manager: nothing cited is in the .bib files; nothing written.');
    const out = path.join(root, 'pdf', 'cited.bib');
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, text);
    const incomplete = new Set(checkEntries([{ path: out, text }]).map(p => p.key));
    await check(); // the details appear in Problems, on the source .bib
    const notes = [
        missing.length && `Not in any .bib: ${missing.join(', ')}.`,
        incomplete.size && `Check in Problems: ${[...incomplete].join(', ')}.`
    ].filter(Boolean);
    vscode.window[notes.length ? 'showWarningMessage' : 'showInformationMessage'](`TeX Manager: ${count} cited references written to pdf/cited.bib. ${notes.join(' ')}`);
    await vscode.window.showTextDocument(vscode.Uri.file(out));
}

const texDocuments = async (root, change) => (await documents(root, '**/*.tex'))
    .map(doc => ({ doc, ...change(doc.getText()) }))
    .filter(t => t.text !== t.doc.getText());

// Asks, then applies it all as one edit, so it can be undone as one.
// texts: [{ doc, text }] (the new contents); bibs: [{ doc, range }] (an entry to delete).
async function confirmDelete(key, detail, texts, bibs = []) {
    const docs = [...texts, ...bibs].map(x => x.doc);
    if (!docs.length) return;
    const names = docs.map(d => path.basename(d.fileName)).join(', ');
    const ok = await vscode.window.showWarningMessage(`Delete ${key} from this document?`,
        { modal: true, detail: `${detail}\nFiles: ${names}` }, 'Delete');
    if (ok !== 'Delete') return;
    const edit = new vscode.WorkspaceEdit();
    const range = (doc, from, to) => new vscode.Range(doc.positionAt(from), doc.positionAt(to));
    for (const { doc, text } of texts) edit.replace(doc.uri, range(doc, 0, doc.getText().length), text);
    for (const b of bibs) edit.delete(b.doc.uri, range(b.doc, ...b.range));
    if (!await vscode.workspace.applyEdit(edit)) return vscode.window.showErrorMessage('TeX Manager: nothing was deleted.');
    for (const doc of docs) {
        if (!await doc.save()) vscode.window.showErrorMessage(`TeX Manager: could not save ${doc.fileName}`);
    }
}

let anonymityProblems, linkProblems;

// problems: [{ path, line, message }] shown in Problems.
function report(collection, docs, problems) {
    collection.clear();
    for (const doc of docs) {
        collection.set(doc.uri, problems.filter(p => p.path === doc.uri.fsPath).map(p => {
            const d = new vscode.Diagnostic(doc.lineAt(p.line - 1).range, p.message, vscode.DiagnosticSeverity.Warning);
            d.source = 'TeX Manager';
            return d;
        }));
    }
    if (problems.length) return vscode.commands.executeCommand('workbench.actions.view.problems');
}

const asFiles = docs => docs.map(d => ({ path: d.uri.fsPath, text: d.getText() }));

async function checkAnonymity() {
    const docs = await documents(await project.current(), '**/*.tex');
    const problems = anonymity(asFiles(docs));
    vscode.window.showInformationMessage(problems.length ? `TeX Manager: ${problems.length} thing(s) may identify the authors (see Problems).`
        : 'TeX Manager: nothing identifying found in the text. Also look at your figures, PDF metadata and replication package.');
    await report(anonymityProblems, docs, problems);
}

async function checkLinks() {
    const root = await project.current();
    const docs = [...await documents(root, '**/*.tex'), ...await documents(root, '**/*.bib')];
    const found = links(asFiles(docs));
    const urls = [...new Set(found.map(l => l.url))];
    if (!urls.length) return vscode.window.showInformationMessage('TeX Manager: no links to check.');
    const results = new Map();
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Checking links', cancellable: true },
        async (progress, token) => {
            for (const url of urls) {
                if (token.isCancellationRequested) return;
                progress.report({ message: `${results.size + 1}/${urls.length}`, increment: 100 / urls.length });
                results.set(url, await checkLink(url, fetch));
            }
        });
    const problems = found.filter(l => results.get(l.url)).map(l => ({ ...l, message: results.get(l.url) }));
    const flagged = [...results.values()].filter(Boolean).length;
    vscode.window.showInformationMessage(`TeX Manager: ${results.size} of ${urls.length} links checked, ${flagged} to look at.`);
    await report(linkProblems, docs, problems);
}

// Takes a citation out of the whole document: every \cite of it and its .bib entry.
async function deleteCitation(node) {
    if (!node) return;
    const { key, file } = node.entry;
    const root = await project.current(file);
    const texts = await texDocuments(root, t => ({ text: removeCites(t, key) }));
    const bibs = (await documents(root, '**/*.bib')).map(doc => ({ doc, range: entryRange(doc.getText(), key) }))
        .filter(b => b.range);
    await confirmDelete(key, 'Removes its citations and its reference. Check the sentences that used it. Your Zotero library is not changed.', texts, bibs);
}

// Figures, tables, listings, algorithms, equations...: the block that defines the label and every \ref to it.
async function deleteLabel(node) {
    if (!node) return;
    const { key, file } = node.entry;
    const texts = await texDocuments(await project.current(file), t => removeLabel(t, key));
    const count = what => texts.reduce((n, t) => n + t[what], 0);
    const what = [
        count('blocks') && `${count('blocks')} whole block(s) that define it, with the text inside`,
        count('labels') && 'its \\label only (the text around it stays)',
        'every \\ref to it'
    ].filter(Boolean).join(', ');
    await confirmDelete(key, `Removes ${what}. Check the sentences that pointed to it. Image and code files are kept.`, texts);
}

// Where to open a reference: { pdf } if a local PDF exists, else { url }, else null.
async function target(node) {
    const { key, file } = node.entry;
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    const entry = splitEntries(doc.getText()).find(e => e.key === key);
    if (!entry) return null;
    const { pdfs, url } = resources(entry);
    for (const p of pdfs) {
        const pdf = path.resolve(path.dirname(file), p);
        if (await fs.stat(pdf).catch(() => null)) return { pdf };
    }
    return url ? { url } : null;
}

async function openReference(node) {
    if (!node) return;
    const t = await target(node);
    if (!t) return vscode.window.showInformationMessage(`TeX Manager: ${node.entry.key} has no PDF, DOI or URL.`);
    // A string for links: Uri.parse would re-encode them.
    await vscode.env.openExternal(t.pdf ? vscode.Uri.file(t.pdf) : t.url);
}

function register(context) {
    diagnostics = vscode.languages.createDiagnosticCollection('texManagerReferences');
    const command = (name, fn) => vscode.commands.registerCommand(`texManager.${name}`, fn);
    let timer;
    context.subscriptions.push(
        diagnostics,
        online = vscode.languages.createDiagnosticCollection('texManagerOnline'),
        anonymityProblems = vscode.languages.createDiagnosticCollection('texManagerAnonymity'),
        linkProblems = vscode.languages.createDiagnosticCollection('texManagerLinks'),
        command('checkAnonymity', checkAnonymity),
        command('checkLinks', checkLinks),
        command('verifyReferences', verifyOnline),
        command('exportCited', exportCitedReferences),
        // Once checked, keep the list current while the .bib is edited.
        vscode.workspace.onDidChangeTextDocument(e => {
            if (!e.document.fileName.endsWith('.bib') || !diagnostics.has(e.document.uri)) return;
            clearTimeout(timer);
            timer = setTimeout(check, 500);
        }),
        command('addById', addById),
        command('renameKey', rename),
        command('checkReferences', checkAndShow),
        command('openReference', openReference),
        command('deleteCitation', deleteCitation),
        command('deleteLabel', deleteLabel)
    );
}

module.exports = { register, addById, rename, check, target };
