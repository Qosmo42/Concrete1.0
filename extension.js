const vscode = require('vscode');
const { parse, outline, status, LISTS } = require('./parse');
const manager = require('./manager');
const links = require('./links');
const refs = require('./refs');
const project = require('./project');
const inserter = require('./insert');
const diagrams = require('./diagrams');
const changes = require('./changes');
const overleaf = require('./overleaf');
const tableEditor = require('./tableEditor');
const path = require('path');
const { unreadKeys } = require('./library');

// Entries of these .bib files ([{ path, text }]) still to be read.
async function unreadIn(files) {
    const library = (await manager.readLibrary()).flatMap(f => f.entries.map(e => e.raw)).join('\n\n');
    return unreadKeys(files.filter(f => f.path.endsWith('.bib')).map(f => f.text).join('\n\n'), library);
}

async function scan(root) {
    if (!root) return [];
    const uris = [
        ...await project.files(root, '**/*.{tex,bib}'),
        ...await project.files(root, '**/*.{aux,bbl,toc,lof,lot,loa,lol}', '**/{node_modules,refs}/**') // usually in pdf/
    ];
    const files = await Promise.all(uris.map(async uri => {
        // An open document wins over the disk copy.
        const doc = await vscode.workspace.openTextDocument(uri);
        return { path: uri.fsPath, text: doc.getText() };
    }));
    const unread = await unreadIn(files);
    const items = parse(files.sort((a, b) => a.path.localeCompare(b.path)));
    for (const it of items) it.unread = it.group === 'Citations' && unread.has(it.key);
    return items;
}

function node(label, props, children) {
    const state = vscode.TreeItemCollapsibleState;
    const n = new vscode.TreeItem(label, children ? state.Collapsed : state.None);
    return Object.assign(n, props, { children });
}

const openCommand = loc => ({ command: 'texManager.open', title: 'Open', arguments: [loc] });

async function show(loc) {
    const pos = new vscode.Position(loc.line - 1, 0);
    await vscode.window.showTextDocument(vscode.Uri.file(loc.path), {
        viewColumn: vscode.ViewColumn.One,
        preview: false,
        selection: new vscode.Range(pos, pos)
    });
}

// Source in the left column as a permanent tab, PDF (LaTeX Workshop) follows on the right.
async function open(loc) {
    if (!loc.source) {
        await show(loc);
        if (loc.path.endsWith('.tex')) await vscode.commands.executeCommand('latex-workshop.synctex');
        return;
    }
    // Entry in a generated list (contents, figures, codes, references...).
    // LaTeX Workshop only syncs while a .tex editor is active, so show one first.
    const isTex = loc.source.path.endsWith('.tex');
    await show(isTex ? loc.source : { path: loc.tex, line: 1 });
    // synctexto adds 1 to the line it is given.
    await vscode.commands.executeCommand('latex-workshop.synctexto', loc.line - 1, loc.path);
    if (!isTex) await show(loc.source);
}

function locationNode(loc, kind) {
    const uri = vscode.Uri.file(loc.path);
    return node(`${vscode.workspace.asRelativePath(uri)}:${loc.line}`, {
        description: `${kind}  ${loc.text}`,
        iconPath: new vscode.ThemeIcon(kind === 'defined' ? 'symbol-key' : 'go-to-file'),
        command: openCommand(loc)
    });
}

const listName = loc => LISTS[loc.path.split('.').pop()];

// Jumps the PDF to an item's entry in a generated list.
function listNode(it, label) {
    // Citations: keep a citing file as the .tex editor and show the .bib entry afterwards.
    const tex = (it.group === 'Citations' ? it.uses[0] : it.defs[0]).path;
    return node(label, {
        iconPath: new vscode.ThemeIcon('list-ordered'),
        command: openCommand({ ...it.listed, source: it.defs[0], tex })
    });
}

const jumpable = it => it.listed && it.defs.length && (it.group !== 'Citations' || it.uses.length);

function tree(items) {
    const groups = new Map();
    for (const it of items) {
        const ok = it.defs.length === 1 && it.uses.length > 0 && !it.noLink && !it.noAlt && !it.unread;
        // Clicking the key jumps too: citations to their first use, labels to their definition.
        const target = it.group === 'Citations' ? it.uses[0] || it.defs[0] : it.defs[0] || it.uses[0];
        const removable = it.defs.length;
        const child = node(it.key, {
            ...(removable && { contextValue: it.group === 'Citations' ? 'citation' : 'label', entry: { key: it.key, file: it.defs[0].path }, cited: it.uses.length }),
            command: openCommand(target),
            id: `${it.group}/${it.key}`,
            description: status(it) + (it.noLink ? ' · no link' : '') + (it.noAlt ? ' · no description' : '') + (it.unread ? ' · not read' : '') + (it.title ? ` · ${it.title}` : ''),
            tooltip: it.title || it.key,
            iconPath: new vscode.ThemeIcon(ok ? 'pass' : 'warning')
        }, [
            ...(jumpable(it) ? [listNode(it, `In the ${listName(it.listed)} (PDF)`)] : []),
            ...it.defs.map(l => locationNode(l, 'defined')),
            ...it.uses.map(l => locationNode(l, 'used'))
        ]);
        if (!groups.has(it.group)) groups.set(it.group, []);
        groups.get(it.group).push(child);
    }
    const roots = [...groups].map(([name, children]) => node(name, { id: name, description: String(children.length) }, children));
    // Top entries: one per generated list, jumping to its first item.
    const tops = Object.keys(LISTS).flatMap(ext => {
        const first = items.filter(i => jumpable(i) && i.listed.path.endsWith(`.${ext}`))
            .sort((a, b) => a.listed.line - b.listed.line)[0];
        return first ? [listNode(first, LISTS[ext])] : [];
    });
    return [...tops, ...roots];
}

const ICONS = { figure: 'file-media', table: 'table', algorithm: 'symbol-method', listing: 'code', references: 'references', reference: 'book' };

async function outlineOf(root) {
    if (!root) return [];
    const files = await Promise.all((await project.files(root, '**/*.{tex,bib}')).map(async uri =>
        ({ path: uri.fsPath, text: (await vscode.workspace.openTextDocument(uri)).getText() })));
    const main = files.find(f => path.dirname(f.path) === root && /^\s*\\documentclass/m.test(f.text));
    if (!main) return [];
    const entries = outline(files, main.path);
    const unread = await unreadIn(files);
    const lines = new Map(files.map(f => [f.path, f.text.split('\n')]));
    for (const ref of entries.filter(e => e.kind === 'references').flatMap(e => e.children)) {
        const key = ref.path.endsWith('.bib') && lines.get(ref.path)?.[ref.line - 1].match(/\{\s*([^,\s]+)\s*,/)?.[1];
        ref.unread = Boolean(key) && unread.has(key);
    }
    return entries;
}

// Headings can be ticked as written. Kept per workspace; renaming a heading clears its tick.
const HEADING = /^(chapter|(sub){0,2}section)$/;
const headingId = e => `${vscode.workspace.asRelativePath(e.path)}|${e.kind}|${e.label}`;
const headings = entries => entries.flatMap(e => [...(HEADING.test(e.kind) ? [e] : []), ...headings(e.children)]);

function outlineItem(entry, written) {
    const state = vscode.TreeItemCollapsibleState;
    const n = new vscode.TreeItem(entry.label, entry.children.length ? state.Expanded : state.None);
    return Object.assign(n, {
        iconPath: new vscode.ThemeIcon(ICONS[entry.kind] || 'symbol-string'),
        tooltip: `${entry.kind}: ${entry.label}`,
        command: openCommand(entry),
        entry,
        ...(entry.unread && { description: 'not read', iconPath: new vscode.ThemeIcon('warning') }),
        ...(HEADING.test(entry.kind) && {
            checkboxState: written[headingId(entry)] ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked,
            ...(written[headingId(entry)] && { iconPath: new vscode.ThemeIcon('pass-filled', new vscode.ThemeColor('charts.blue')), description: 'written' })
        })
    });
}

function activate(context) {
    manager.register(context);
    links.register(context);
    refs.register(context);
    inserter.register(context);
    diagrams.register(context);
    changes.register(context);
    overleaf.register(context);
    tableEditor.register(context);
    const changed = new vscode.EventEmitter();
    const provider = {
        onDidChangeTreeData: changed.event,
        getTreeItem: n => n,
        getChildren: async n => {
            if (n) return n.children;
            shown = await project.current();
            view.description = shown ? path.basename(shown) : '';
            return tree(await scan(shown));
        }
    };
    let shown = null;
    const outlineChanged = new vscode.EventEmitter();
    const written = () => context.workspaceState.get('texManager.written', {});
    // Manual: ticking a chapter must not tick its sections.
    const outlineView = vscode.window.createTreeView('texManager.outline', { showCollapseAll: true, manageCheckboxStateManually: true, treeDataProvider: {
        onDidChangeTreeData: outlineChanged.event,
        getTreeItem: entry => outlineItem(entry, written()),
        getChildren: async n => {
            if (n) return n.children;
            const root = await project.current();
            const entries = await outlineOf(root);
            const all = headings(entries), done = written();
            const progress = all.length ? ` · ${all.filter(e => done[headingId(e)]).length}/${all.length} written` : '';
            outlineView.description = root ? path.basename(root) + progress : '';
            return entries;
        }
    } });
    context.subscriptions.push(outlineView, outlineView.onDidChangeCheckboxState(async ({ items }) => {
        const done = { ...written() };
        for (const [entry, state] of items) {
            if (state === vscode.TreeItemCheckboxState.Checked) done[headingId(entry)] = true;
            else delete done[headingId(entry)];
        }
        await context.workspaceState.update('texManager.written', done);
        outlineChanged.fire();
    }));
    const view = vscode.window.createTreeView('texManager.tree', { treeDataProvider: provider });
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { changed.fire(); outlineChanged.fire(); }, 300); };
    const watcher = vscode.workspace.createFileSystemWatcher('**/*.{tex,bib,aux,bbl,toc,lof,lot,loa,lol}');
    // Marking a reference read changes the library, which is outside the workspace.
    const library = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(manager.REFERENCES), '**/*.bib'));
    context.subscriptions.push(
        library, library.onDidChange(refresh), library.onDidCreate(refresh), library.onDidDelete(refresh),
        vscode.commands.registerCommand('texManager.open', open),
        view,
        // Follow the file being edited into its project.
        vscode.window.onDidChangeActiveTextEditor(async e => e && await project.current() !== shown && refresh()),
        watcher,
        watcher.onDidChange(refresh),
        watcher.onDidCreate(refresh),
        watcher.onDidDelete(refresh),
        vscode.workspace.onDidChangeTextDocument(e => /\.(tex|bib)$/.test(e.document.fileName) && refresh())
    );
}

module.exports = { activate };
