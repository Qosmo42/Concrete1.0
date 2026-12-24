// The Reference library view: search, year range, tag filters and tagging.
const vscode = require('vscode');
const crypto = require('crypto');

// read() -> entries; matches(entry, filter); tag(entry, name, adding)
module.exports = ({ read, matches, tag }) => {
    let view, entries = [];
    const id = e => `${e.file}\n${e.key}`;

    async function refresh() {
        if (!view) return;
        entries = await read();
        view.webview.postMessage(entries.map(e => ({ id: id(e), key: e.key, title: e.title, author: e.author, year: e.year, tags: e.tags, link: e.link, source: e.source, raw: e.raw })));
    }

    async function receive(message) {
        if (message.type === 'ready') return refresh();
        if (message.type === 'sync') return vscode.commands.executeCommand('texManager.syncZotero');
        // Only entries we listed ourselves: the view never names a file.
        const entry = entries.find(e => id(e) === message.id);
        if (!entry) return;
        const command = { add: 'addReference', open: 'openReference', remove: 'removeReference' }[message.type];
        if (command) return vscode.commands.executeCommand(`texManager.${command}`, { entry });
        const name = String(message.tag || '').trim();
        if (message.type === 'tag' && /[,;{}\\]/.test(name)) return vscode.window.showErrorMessage('TeX Manager: a tag cannot contain , ; { } or \\');
        if (!name) return;
        try {
            // Zotero's permission window can open behind VS Code, and the change waits for it.
            await vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: 'TeX Manager: saving tag. If Zotero asks for permission, switch to it and choose Always Allow.'
            }, () => tag(entry, name, message.type === 'tag'));
        } catch (e) {
            vscode.window.showErrorMessage(`TeX Manager: tag not saved, ${e.message}.`);
        }
        await refresh(); // also puts a checkbox back if saving failed
    }

    return {
        refresh,
        resolveWebviewView(webviewView) {
            view = webviewView;
            view.webview.options = { enableScripts: true };
            view.webview.onDidReceiveMessage(receive);
            view.webview.html = page(matches, crypto.randomBytes(16).toString('base64'));
        }
    };
};

const page = (matches, nonce) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body { padding: 0 8px 8px; color: var(--vscode-foreground); font-family: var(--vscode-font-family); }
input { background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, transparent); padding: 3px 6px; }
button { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border: 0; padding: 2px 8px; cursor: pointer; }
button[aria-pressed="true"] { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
.bar { position: sticky; top: 0; background: var(--vscode-panel-background); padding: 6px 0; }
.row { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-top: 4px; }
#text { width: 100%; box-sizing: border-box; }
.year { width: 6em; }
input[type="checkbox"] { accent-color: #1677ff; }
.card { padding: 6px 0; border-top: 1px solid var(--vscode-panel-border); }
.muted { opacity: .7; font-size: .9em; }
</style></head><body>
<div class="bar">
  <input id="text" type="search" placeholder="Search title, author, key, tag" aria-label="Search references">
  <div class="row">Year <input id="from" class="year" type="number" placeholder="from" aria-label="From year">
    – <input id="to" class="year" type="number" placeholder="to" aria-label="To year">
    <button id="clear">Clear filters</button> <span id="count" class="muted" role="status"></span></div>
  <div id="tags" class="row" aria-label="Filter by tag"></div>
</div>
<datalist id="known"></datalist>
<div id="list"></div>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
${matches}
const byId = id => document.getElementById(id);
const filter = Object.assign({ text: '', from: '', to: '', tags: [] }, vscode.getState());
let entries = [];
for (const name of ['text', 'from', 'to']) {
    byId(name).value = filter[name];
    byId(name).addEventListener('input', e => { filter[name] = e.target.value; show(); });
}
byId('clear').addEventListener('click', () => {
    Object.assign(filter, { text: '', from: '', to: '', tags: [] });
    for (const name of ['text', 'from', 'to']) byId(name).value = '';
    show();
});

// Text goes in as text nodes only: titles and tags come from outside.
function el(tag, props, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
}
const button = (label, title, onclick) => el('button', { textContent: label, title, onclick, ariaLabel: title });

function card(e) {
    const send = (type, tag) => vscode.postMessage({ type, id: e.id, tag });
    const input = el('input', { placeholder: '+ tag', ariaLabel: 'Add a tag to ' + e.key, size: 10 });
    input.setAttribute('list', 'known');
    input.addEventListener('keydown', k => { if (k.key === 'Enter' && input.value.trim()) { send('tag', input.value); input.value = ''; } });
    const readTag = e.tags.find(t => t.toLowerCase() === 'read');
    const read = el('input', { type: 'checkbox', checked: Boolean(readTag) });
    read.addEventListener('change', () => send(read.checked ? 'tag' : 'untag', readTag || 'read'));
    return el('div', { className: 'card' },
        el('div', { textContent: e.title || e.key, title: e.raw }),
        el('div', { className: 'muted', textContent: [e.author.split(' and ')[0], e.year, e.source, e.link ? '' : '⚠ no link'].filter(Boolean).join(' · ') }),
        el('div', { className: 'row' },
            el('label', {}, read, ' Read'),
            button('Add', 'Add to Project', () => send('add')),
            button('Open', 'Open PDF or Link', () => send('open')),
            button('Remove', 'Remove Reference', () => send('remove')),
            ...e.tags.filter(t => t !== readTag).map(t => button(t + ' ×', 'Remove tag ' + t, () => send('untag', t))),
            input));
}

function show() {
    vscode.setState(filter);
    const known = [...new Set(entries.flatMap(e => e.tags))].sort((a, b) => a.localeCompare(b));
    filter.tags = filter.tags.filter(t => known.includes(t)); // a tag nobody has any more cannot stay selected
    byId('known').replaceChildren(...known.map(t => el('option', { value: t })));
    byId('tags').replaceChildren(...known.map(t => {
        const on = filter.tags.includes(t);
        const chip = button(t, 'Filter by ' + t, () => { filter.tags = on ? filter.tags.filter(x => x !== t) : [...filter.tags, t]; show(); });
        chip.setAttribute('aria-pressed', on);
        return chip;
    }));
    const shown = entries.filter(e => matches(e, filter));
    byId('count').textContent = shown.length + ' of ' + entries.length;
    byId('list').replaceChildren(...shown.map(card));
    if (!entries.length) byId('list').append(el('p', { textContent: 'Put .bib files in ~/references, or ' }, button('Sync from Zotero', 'Sync from Zotero', () => vscode.postMessage({ type: 'sync' }))));
}

addEventListener('message', m => { entries = m.data; show(); });
vscode.postMessage({ type: 'ready' });
</script></body></html>`;
