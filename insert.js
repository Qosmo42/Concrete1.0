// "Insert Figure, Table, Algorithm or Listing": writes the block at the cursor with its caption and label.
const vscode = require('vscode');
const fs = require('fs/promises');
const path = require('path');
const { labelFor, block } = require('./library');
const project = require('./project');
const { pdfFor } = require('./diagrams');

const KINDS = [
    { label: 'Figure', kind: 'fig', folder: 'figures', types: /\.(png|jpe?g|pdf|drawio)$/i },
    { label: 'Table', kind: 'tab' },
    { label: 'Algorithm', kind: 'alg' },
    { label: 'Code listing', kind: 'lst', folder: 'codes', types: /./ }
];

// Width / height of a PNG or PDF figure, or 0 when unknown. ponytail: reads the PDF's first MediaBox only; compressed page trees give 0 (one column).
async function aspectOf(file) {
    const buf = await fs.readFile(file).catch(() => null);
    if (!buf) return 0;
    if (/\.png$/i.test(file) && buf.length > 24) return buf.readUInt32BE(16) / buf.readUInt32BE(20);
    const box = /\.pdf$/i.test(file) && buf.toString('latin1').match(/\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)/);
    return box ? box[1] / box[2] : 0;
}

async function insert() {
    const editor = vscode.window.activeTextEditor;
    const warn = message => vscode.window.showWarningMessage(`TeX Manager: ${message}`);
    if (!editor?.document.fileName.endsWith('.tex')) return warn('put the cursor in a .tex file first.');
    const root = await project.current(editor.document.uri.fsPath);
    if (!root) return warn('no LaTeX project found.');

    const type = await vscode.window.showQuickPick(KINDS, { placeHolder: 'Insert at the cursor' });
    if (!type) return;
    let file;
    if (type.folder) {
        const all = await fs.readdir(path.join(root, type.folder)).catch(() => []);
        // A .drawio is listed instead of the PDF exported from it, and the Draw.io PNG/SVG copies are not listed at all.
        const names = all.filter(n => !n.startsWith('.') && type.types.test(n) && !/\.drawio\.(png|svg)$/i.test(n)
            && !(type.kind === 'fig' && /\.pdf$/i.test(n) && all.includes(n.replace(/\.pdf$/i, '.drawio')))).sort();
        if (!names.length) return warn(`put a file in ${type.folder}/ first.`);
        file = await vscode.window.showQuickPick(names, { placeHolder: `File from ${type.folder}/` });
        if (!file) return;
        if (type.kind === 'fig' && file.endsWith('.drawio')) {
            try { file = await pdfFor(root, file); } catch (err) { return warn(err.message); }
        }
    }
    const caption = await vscode.window.showInputBox({ prompt: 'Caption', validateInput: v => v.trim() ? null : 'Type a caption' });
    if (!caption?.trim()) return;

    let alt = '';
    if (type.kind === 'fig') {
        alt = await vscode.window.showInputBox({ ignoreFocusOut: true,
            prompt: 'Alt text, for readers who cannot see the figure: what it shows, its highest and lowest values, and the trend',
            placeHolder: 'e.g. Bar chart of energy by language: Python highest (80 J), C lowest (3 J); compiled languages use less' });
        if (alt === undefined) return; // cancelled
    }

    const texts = await Promise.all((await project.files(root, '**/*.tex')).map(async u => (await vscode.workspace.openTextDocument(u)).getText()));
    const label = labelFor(type.kind, caption, texts.join('\n'));
    const main = await Promise.all((await project.files(root, '*.tex')).map(async u => (await vscode.workspace.openTextDocument(u)).getText()));
    const acm = main.some(t => /^\s*\\documentclass[^\n]*\{acmart\}/m.test(t));
    const wide = acm && type.kind === 'fig' && await aspectOf(path.join(root, 'figures', file)) >= 1.8; // too wide for one column: figure*
    const text = block(type.kind, caption.trim(), label, file, acm, alt.trim(), wide);
    // On its own lines: here if the line is empty, otherwise below it.
    const line = editor.document.lineAt(editor.selection.active.line);
    const empty = !line.text.trim();
    const done = await editor.edit(edit => edit.insert(empty ? line.range.start : line.range.end, (empty ? '' : '\n\n') + text));
    if (!done) return warn('could not edit the file.');
    await vscode.env.clipboard.writeText(`\\Cref{${label}}`);
    vscode.window.showInformationMessage(`Inserted ${label}. \\Cref{${label}} copied.`);
}

const register = context => context.subscriptions.push(vscode.commands.registerCommand('texManager.insert', insert));

module.exports = { register };
