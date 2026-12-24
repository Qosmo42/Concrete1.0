// Reference library, Zotero sync and project templates, all kept in the user's home folder.
const vscode = require('vscode');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { splitEntries, field, findSame, bibName, entryRange, planCite, resources, titleKeys, tagsOf, setFields, matches } = require('./library');
const project = require('./project');
const zotero = require('./zotero');
const libraryPanel = require('./libraryPanel');

const REFERENCES = path.join(os.homedir(), 'references');
const TEMPLATES = path.join(os.homedir(), 'tex', 'templates');
const ZOTERO = 'http://127.0.0.1:23119/api/users/0/items/top?format=json&include=bibtex,data&limit=100';

async function bibFiles(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const found = await Promise.all(entries.map(e => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? bibFiles(p) : p.endsWith('.bib') ? [p] : [];
    }));
    return found.flat().sort();
}

async function readLibrary() {
    return Promise.all((await bibFiles(REFERENCES)).map(async file => ({
        name: path.relative(REFERENCES, file),
        entries: splitEntries(await fs.readFile(file, 'utf8')).map(e => ({ ...e, file }))
    })));
}

async function projectBib() {
    const root = await project.current();
    if (!root) return null;
    for (const uri of await project.files(root, '*.tex')) {
        const text = (await vscode.workspace.openTextDocument(uri)).getText();
        const name = /\\documentclass/.test(text) && bibName(text);
        if (name) return vscode.Uri.file(path.join(root, name));
    }
    return null;
}

async function addToProject(entry) {
    const uri = await projectBib();
    if (!uri) return vscode.window.showErrorMessage('TeX Manager: no .tex with \\documentclass and \\bibliography in this folder.');
    await fs.appendFile(uri.fsPath, '', 'utf8'); // create it if missing
    const doc = await vscode.workspace.openTextDocument(uri);
    const same = findSame(doc.getText(), entry);
    const key = same ? same.key : entry.key;
    if (!same) {
        // Edit through the document, so unsaved changes are kept and undo works.
        const edit = new vscode.WorkspaceEdit();
        const end = doc.positionAt(doc.getText().length);
        edit.insert(uri, end, `${doc.getText().trim() ? '\n\n' : ''}${entry.raw}\n`);
        if (!await vscode.workspace.applyEdit(edit) || !await doc.save()) {
            return vscode.window.showErrorMessage(`TeX Manager: could not save ${uri.fsPath}`);
        }
    }
    await vscode.env.clipboard.writeText(`\\cite{${key}}`);
    vscode.window.showInformationMessage(`${same ? 'Already in the project' : 'Added to ' + path.basename(path.dirname(uri.fsPath))}: \\cite{${key}} copied.`);
}

// Better BibTeX's "cite as you write" picker.
const CAYW = 'http://127.0.0.1:23119/better-bibtex/cayw';

async function citeFromZotero() {
    const fail = message => vscode.window.showErrorMessage(`TeX Manager: ${message}`);
    const editor = vscode.window.activeTextEditor;
    if (!editor?.document.fileName.endsWith('.tex')) return fail('put the cursor in a .tex file first.');
    const uri = await projectBib();
    if (!uri) return fail('no .tex with \\documentclass and \\bibliography in this folder.');
    let picked;
    try {
        const probe = await fetch(`${CAYW}?probe=1`, { signal: AbortSignal.timeout(3000) });
        if (!probe.ok || (await probe.text()).trim() !== 'ready') throw new Error('not ready');
    } catch {
        return fail('could not reach Zotero\'s picker. Open Zotero with the Better BibTeX add-on installed.');
    }
    try {
        // BibTeX, not BibLaTeX: that is what the templates' styles read.
        const res = await fetch(`${CAYW}?format=translate&translator=bibtex`);
        if (!res.ok) throw new Error(`Zotero answered ${res.status}`);
        picked = await res.text();
    } catch (e) {
        return fail(`Zotero's picker failed (${e.message}).`);
    }
    await fs.appendFile(uri.fsPath, '', 'utf8'); // create it if missing
    const doc = await vscode.workspace.openTextDocument(uri);
    const { keys, append } = planCite(doc.getText(), picked);
    if (!keys.length) return; // picker closed without a choice
    const edit = new vscode.WorkspaceEdit();
    if (append) edit.insert(uri, doc.positionAt(doc.getText().length), `${doc.getText().trim() ? '\n\n' : ''}${append}\n`);
    edit.replace(editor.document.uri, editor.selection, `\\cite{${keys.join(',')}}`);
    if (!await vscode.workspace.applyEdit(edit) || (append && !await doc.save())) return fail('the citation was not inserted.');
}

// node.entry = { key, file }; node.cited = number of \cite uses in this document.
async function removeReference(node) {
    if (!node) return;
    const { key, file } = node.entry;
    const inLibrary = file.startsWith(REFERENCES + path.sep);
    if (inLibrary || node.cited) {
        const detail = inLibrary
            ? `Removes it from your library (${path.basename(file)}), not from projects.${path.basename(file) === 'zotero.bib' ? ' It returns at the next sync unless you also delete it in Zotero.' : ''}`
            : `It is cited ${node.cited} time(s). Those citations will show as undefined until you delete them.`;
        const ok = await vscode.window.showWarningMessage(`Remove ${key}?`, { modal: true, detail }, 'Remove');
        if (ok !== 'Remove') return;
    }
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    const range = entryRange(doc.getText(), key);
    if (!range) return vscode.window.showErrorMessage(`TeX Manager: ${key} is no longer in ${path.basename(file)}.`);
    const edit = new vscode.WorkspaceEdit();
    edit.delete(doc.uri, new vscode.Range(doc.positionAt(range[0]), doc.positionAt(range[1])));
    if (!await vscode.workspace.applyEdit(edit) || !await doc.save()) {
        return vscode.window.showErrorMessage(`TeX Manager: could not save ${file}`);
    }
}

async function search() {
    const items = (await readLibrary()).flatMap(f => f.entries.map(entry => ({
        label: entry.title || entry.key, description: `${entry.author.split(' and ')[0]} ${entry.year}`, detail: `${entry.key} · ${f.name}`, entry
    })));
    const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Add a reference to this project', matchOnDescription: true, matchOnDetail: true });
    if (pick) await addToProject(pick.entry);
}

// Writes ~/references/zotero.bib from the running Zotero app and returns its text.
// Other .bib files are never touched, and an empty answer never wipes the old file.
async function pullZotero() {
    const entries = [];
    let total = 1;
    for (let start = 0; start < total; start += 100) {
        const res = await fetch(`${ZOTERO}&start=${start}`, { headers: { 'Zotero-API-Version': '3' } });
        if (!res.ok) throw new Error(`Zotero answered ${res.status}`);
        total = Number(res.headers.get('Total-Results')) || 0;
        for (const item of await res.json()) {
            // Zotero's own tag list and item key replace whatever the export wrote.
            for (const e of splitEntries(item.bibtex || '')) {
                entries.push(setFields(e.raw, { keywords: item.data.tags.map(t => t.tag).join(', '), zoterokey: item.key }));
            }
        }
    }
    const text = titleKeys(entries.join('\n\n') + '\n');
    if (splitEntries(text).length) {
        await fs.mkdir(REFERENCES, { recursive: true });
        await fs.writeFile(path.join(REFERENCES, 'zotero.bib'), text);
    }
    return text;
}

// The local API is read-only; the connector server takes BibTeX and saves it
// in the collection currently selected in Zotero.
async function importToZotero(bibtex) {
    const res = await fetch(`http://127.0.0.1:23119/connector/import?session=texmanager-${Date.now()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-bibtex', 'Zotero-Allowed-Request': '1' },
        body: bibtex
    });
    if (res.status !== 201) throw new Error(`Zotero answered ${res.status} to the import`);
}

async function syncZotero() {
    try {
        const count = splitEntries(await pullZotero()).length;
        if (!count) throw new Error('Zotero returned no references; the old file was kept');
        vscode.window.showInformationMessage(`${count} references synced from Zotero.`);
    } catch (e) {
        vscode.window.showErrorMessage(`Zotero sync failed (${e.message}). Open Zotero and enable Settings → Advanced → "Allow other applications on this computer to communicate with Zotero".`);
    }
}

async function newProject() {
    const names = (await fs.readdir(TEMPLATES, { withFileTypes: true }).catch(() => [])).filter(e => e.isDirectory()).map(e => e.name);
    if (!names.length) return vscode.window.showErrorMessage(`No templates in ${TEMPLATES}.`);
    const template = await vscode.window.showQuickPick(names, { placeHolder: 'Template' });
    if (!template) return;
    // A workspace with a projects/ folder gets the new project next to the others.
    let parent = null;
    for (const folder of vscode.workspace.workspaceFolders || []) {
        const dir = path.join(folder.uri.fsPath, 'projects');
        if (await fs.stat(dir).catch(() => null)) { parent = dir; break; }
    }
    const inWorkspace = Boolean(parent);
    if (!parent) {
        const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Create project in this folder' });
        if (!picked) return;
        parent = picked[0].fsPath;
    }
    const name = await vscode.window.showInputBox({ prompt: 'Project name', value: template === 'puc-rio' ? "Master's Dissertation" : '', validateInput: v => /^[^/\\:?*"<>|$%#{}~]+$/.test(v) && v !== '..' && v !== '.' ? null : 'Enter a folder name without / \\ : ? * " < > | $ % # { } ~ (LaTeX cannot build in it)' });
    if (!name) return;
    const target = path.join(parent, name);
    if (await fs.stat(target).catch(() => null)) return vscode.window.showErrorMessage(`${target} already exists.`);
    const source = path.join(TEMPLATES, template);
    // The workspace already has editor settings; a stand-alone folder needs the template's.
    await fs.cp(source, target, { recursive: true, filter: p => !inWorkspace || !['.vscode', '.gitignore'].includes(path.basename(p)) });
    if (!inWorkspace) return vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target), { forceNewWindow: true });
    await vscode.window.showTextDocument(vscode.Uri.file(path.join(target, 'main.tex')), { preview: false })
        .then(undefined, () => vscode.window.showInformationMessage(`Project created in ${target}.`));
}

async function saveTemplate() {
    const folder = await project.current();
    if (!folder) return vscode.window.showErrorMessage('Open a LaTeX project first.');
    const name = await vscode.window.showInputBox({ prompt: 'Template name', validateInput: v => /^[\w -]+$/.test(v) ? null : 'Letters, numbers, spaces and - only' });
    if (!name) return;
    const target = path.join(TEMPLATES, name);
    if (await fs.stat(target).catch(() => null)) return vscode.window.showErrorMessage(`Template "${name}" already exists.`);
    const skip = new Set(['.git', 'node_modules', 'pdf', 'refs']);
    await fs.cp(folder, target, {
        recursive: true,
        filter: src => !skip.has(path.basename(src)) && !/\.(aux|log|bbl|blg|fls|fdb_latexmk|synctex\.gz|bak)$/.test(src)
    });
    vscode.window.showInformationMessage(`Template saved in ${target}. It is a full copy: remove personal text before reusing it.`);
}

// Adds or removes one tag. Entries synced from Zotero are changed there; others in their .bib file.
async function changeTag(secrets, entry, tag, adding) {
    const zoteroKey = field(entry.raw, 'zoterokey');
    const synced = entry.file === path.join(REFERENCES, 'zotero.bib');
    if (synced && !zoteroKey) throw new Error('run "Sync from Zotero" once, then tag this reference');
    const change = tags => adding ? [...new Set([...tags, tag])] : tags.filter(t => t !== tag);
    const inZotero = synced ? await zotero.changeTags(secrets, zoteroKey, change) : null;
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(entry.file));
    const range = entryRange(doc.getText(), entry.key);
    if (!range) throw new Error(`${entry.key} is no longer in ${path.basename(entry.file)}`);
    const raw = doc.getText().slice(...range).trim();
    const keywords = (inZotero || change(tagsOf(raw))).join(', ');
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, new vscode.Range(doc.positionAt(range[0]), doc.positionAt(range[1])), `${setFields(raw, { keywords })}\n`);
    if (!await vscode.workspace.applyEdit(edit) || !await doc.save()) throw new Error(`could not save ${entry.file}`);
}

function register(context) {
    const panel = libraryPanel({
        read: async () => (await readLibrary()).flatMap(f => f.entries.map(e => ({
            ...e, source: f.name, tags: tagsOf(e.raw), link: Boolean(resources(e).url)
        }))),
        matches,
        tag: (entry, tag, adding) => changeTag(context.secrets, entry, tag, adding)
    });
    fs.mkdir(REFERENCES, { recursive: true });
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(REFERENCES), '**/*.bib'));
    const refresh = () => panel.refresh();
    const command = (name, fn) => vscode.commands.registerCommand(`texManager.${name}`, fn);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('texManager.library', panel),
        watcher, watcher.onDidChange(refresh), watcher.onDidCreate(refresh), watcher.onDidDelete(refresh),
        command('addReference', n => n && addToProject(n.entry)),
        command('searchReference', search),
        command('citeZotero', citeFromZotero),
        command('removeReference', async n => { await removeReference(n); refresh(); }),
        command('syncZotero', async () => { await syncZotero(); refresh(); }),
        command('openReferences', () => vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(REFERENCES))),
        command('newProject', newProject),
        command('saveTemplate', saveTemplate)
    );
}

module.exports = { register, pullZotero, importToZotero, readLibrary, REFERENCES };
