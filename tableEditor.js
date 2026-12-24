// "Edit Table": a spreadsheet-like grid that writes a booktabs tabular.
const vscode = require('vscode');
const crypto = require('crypto');
const path = require('path');
const T = require('./table');
const { labelFor } = require('./library');
const project = require('./project');

// The page. The grid functions of table.js are copied into it, so the rules live in one place.
function page(nonce, state) {
    const shared = [T.cell, T.parseDelimited, T.anchor, T.unmerge, T.merge, T.addRow, T.addColumn, T.removeRow, T.removeColumn, T.setCells]
        .map(f => `${f.name === 'cell' ? 'const cell = ' : ''}${f}`).join(';\n');
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family, sans-serif); color: var(--vscode-foreground); padding: 8px; }
table { border-collapse: collapse; margin: 8px 0; }
td { border: 1px solid var(--vscode-panel-border, #888); padding: 0; vertical-align: top; }
td input { width: 100%; box-sizing: border-box; min-width: 8em; border: 0; padding: 4px 6px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); }
td.selected input { background: var(--vscode-editor-selectionBackground, #cde); }
tr.header input { font-weight: bold; }
button, select { margin: 2px; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border: 1px solid var(--vscode-panel-border, #888); padding: 3px 8px; }
#save { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
label input { margin-right: 12px; }
</style></head><body>
<p>Paste from Excel, Sheets or a CSV file into any cell. Shift+click a second cell to select a block. Cells are LaTeX.</p>
<div>
<button id="rowAdd">Add row</button><button id="rowRemove">Delete row</button>
<button id="colAdd">Add column</button><button id="colRemove">Delete column</button>
<button id="merge">Merge cells</button><button id="unmerge">Unmerge</button>
<label>Column alignment <select id="align"><option value="l">left</option><option value="c">center</option><option value="r">right</option></select></label>
<label>Header rows <input id="header" type="number" min="0" style="width:4em"></label>
</div>
<table id="grid"></table>
<div id="meta"><label>Caption <input id="caption" size="50"></label></div>
<button id="save"></button>
<script nonce="${nonce}">
${shared};
const vscode = acquireVsCodeApi();
const state = ${JSON.stringify(state).replace(/</g, '\\u003c')};
const model = state.model;
const $ = id => document.getElementById(id);
let at = [0, 0], to = [0, 0];

function draw(focus) {
    const grid = $('grid');
    grid.textContent = '';
    const low = [Math.min(at[0], to[0]), Math.min(at[1], to[1])], high = [Math.max(at[0], to[0]), Math.max(at[1], to[1])];
    model.rows.forEach((row, r) => {
        const tr = grid.insertRow();
        if (r < model.header) tr.className = 'header';
        row.forEach((x, c) => {
            if (!x) return;
            const td = tr.insertCell();
            td.colSpan = x.colspan;
            td.rowSpan = x.rowspan;
            const input = document.createElement('input');
            input.value = x.text;
            input.style.textAlign = { l: 'left', c: 'center', r: 'right' }[model.align[c]];
            input.dataset.r = r;
            input.dataset.c = c;
            input.setAttribute('aria-label', 'Row ' + (r + 1) + ', column ' + (c + 1));
            td.className = r >= low[0] && r <= high[0] && c >= low[1] && c <= high[1] && (low[0] !== high[0] || low[1] !== high[1]) ? 'selected' : '';
            input.addEventListener('input', () => x.text = input.value);
            input.addEventListener('focus', () => { at = to = [r, c]; $('align').value = model.align[c]; });
            input.addEventListener('mousedown', e => { if (e.shiftKey) { e.preventDefault(); to = [r, c]; draw(); } });
            input.addEventListener('paste', e => {
                const text = e.clipboardData.getData('text/plain');
                if (!/[\\t\\n]/.test(text.replace(/\\r?\\n$/, ''))) return; // one value: paste as usual
                e.preventDefault();
                setCells(model, r, c, parseDelimited(text));
                draw([r, c]);
            });
            td.appendChild(input);
        });
    });
    $('header').value = model.header;
    $('header').max = model.rows.length;
    if (focus) {
        const input = grid.querySelector('input[data-r="' + focus[0] + '"][data-c="' + focus[1] + '"]');
        if (input) input.focus();
    }
}

const act = (id, fn) => $(id).addEventListener('click', () => {
    fn();
    at = to = [Math.min(at[0], model.rows.length - 1), Math.min(at[1], model.align.length - 1)];
    draw();
});
act('rowAdd', () => addRow(model, at[0] + 1));
act('rowRemove', () => removeRow(model, at[0]));
act('colAdd', () => addColumn(model, at[1] + 1));
act('colRemove', () => removeColumn(model, at[1]));
act('merge', () => merge(model, at[0], at[1], to[0], to[1]));
act('unmerge', () => unmerge(model, at[0], at[1]));
$('align').addEventListener('change', e => {
    for (let c = Math.min(at[1], to[1]); c <= Math.max(at[1], to[1]); c++) model.align[c] = e.target.value;
    draw();
});
$('header').addEventListener('change', e => { model.header = Math.max(0, Math.min(model.rows.length, Number(e.target.value) || 0)); draw(); });
$('save').textContent = state.existing ? 'Update table' : 'Insert table';
$('meta').hidden = state.existing;
$('save').addEventListener('click', () => vscode.postMessage({ model, caption: $('caption').value }));
draw([0, 0]);
</script></body></html>`;
}

const textOf = async uris => Promise.all(uris.map(async u => (await vscode.workspace.openTextDocument(u)).getText()));

// \usepackage lines the table needs and the paper lacks, as an edit to the main file.
async function addPackages(edit, root, model) {
    const need = ['booktabs', ...(model.rows.some(r => r.some(x => x && x.rowspan > 1)) ? ['multirow'] : [])];
    for (const uri of await project.files(root, '*.tex')) {
        const doc = await vscode.workspace.openTextDocument(uri);
        const text = doc.getText();
        const begin = text.search(/^[ \t]*\\begin\{document\}/m);
        if (!/^\s*\\documentclass/m.test(text) || begin < 0) continue;
        const code = text.replace(/(?<!\\)%.*/g, '');
        // acmart loads booktabs itself.
        const missing = need.filter(p => !new RegExp(`\\\\usepackage(\\[[^\\]]*\\])?\\{[^}]*\\b${p}\\b`).test(code)
            && !(p === 'booktabs' && /\\documentclass[^\n]*\{acmart\}/.test(code)));
        if (missing.length) edit.insert(uri, doc.positionAt(begin), missing.map(p => `\\usepackage{${p}}\n`).join(''));
        return;
    }
}

async function open() {
    const editor = vscode.window.activeTextEditor;
    const warn = message => vscode.window.showWarningMessage(`TeX Manager: ${message}`);
    if (!editor?.document.fileName.endsWith('.tex')) return warn('put the cursor in a .tex file first.');
    const document = editor.document;
    const root = await project.current(document.uri.fsPath);
    if (!root) return warn('no LaTeX project found.');
    const found = T.tabularAt(document.getText(), document.offsetAt(editor.selection.active));
    const model = found ? found.text && T.fromLatex(found.text) : T.blank(3, 3);
    if (!model) return warn('this table uses something the grid cannot keep (only simple booktabs tables with l, c, r columns). Edit it as text; nothing was changed.');
    const line = editor.selection.active.line;

    const panel = vscode.window.createWebviewPanel('texManager.table', `Table: ${path.basename(document.fileName)}`, vscode.ViewColumn.Beside,
        { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    panel.webview.html = page(crypto.randomBytes(16).toString('hex'), { model, existing: Boolean(found) });
    panel.webview.onDidReceiveMessage(async message => {
        if (!found && !message.caption.trim()) return warn('type a caption for the table.');
        const latex = T.toLatex(message.model);
        const doc = await vscode.workspace.openTextDocument(document.uri);
        const text = doc.getText();
        const edit = new vscode.WorkspaceEdit();
        let label;
        if (found) {
            // The file may have changed while the grid was open: find the same table again.
            const index = text.indexOf(found.text);
            if (index < 0) return warn('the table changed in the file since you opened it. Open the grid again.');
            edit.replace(doc.uri, new vscode.Range(doc.positionAt(index), doc.positionAt(index + found.text.length)), latex);
        } else {
            label = labelFor('tab', message.caption, (await textOf(await project.files(root, '**/*.tex'))).join('\n'));
            const caption = message.caption.trim().replace(/(?<!\\)[%&#]/g, '\\$&');
            const block = `\\begin{table}[!htbp]\n\\caption{${caption}}\n\\label{${label}}\n\\centering\n${latex}\n\\end{table}\n`;
            const at = doc.lineAt(Math.min(line, doc.lineCount - 1));
            const empty = !at.text.trim();
            edit.insert(doc.uri, empty ? at.range.start : at.range.end, (empty ? '' : '\n\n') + block);
        }
        await addPackages(edit, root, message.model);
        if (!await vscode.workspace.applyEdit(edit)) return warn('the table was not written.');
        panel.dispose();
        if (label) {
            await vscode.env.clipboard.writeText(`\\Cref{${label}}`);
            vscode.window.showInformationMessage(`Inserted ${label}. \\Cref{${label}} copied.`);
        }
    });
}

const register = context => context.subscriptions.push(vscode.commands.registerCommand('texManager.tableEditor', open));

module.exports = { register, page };
