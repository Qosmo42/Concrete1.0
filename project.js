// Which LaTeX project the views and commands work on. A workspace can hold several (projects/<name>/).
const vscode = require('vscode');
const path = require('path');
const { projectRootOf } = require('./library');

const EXCLUDE = '**/{node_modules,pdf,refs,styles}/**';
let remembered = null;

// Folders holding a main document (a .tex with \documentclass).
async function roots() {
    const found = new Set();
    for (const uri of await vscode.workspace.findFiles('**/*.tex', EXCLUDE)) {
        const text = (await vscode.workspace.openTextDocument(uri)).getText();
        if (/^\s*\\documentclass/m.test(text)) found.add(path.dirname(uri.fsPath));
    }
    return [...found].sort();
}

// The project of the active file; else the one used last (e.g. while the PDF tab has focus); else the first.
async function current(file = vscode.window.activeTextEditor?.document.uri.fsPath) {
    const all = await roots();
    remembered = (file && projectRootOf(file, all)) || (all.includes(remembered) ? remembered : all[0]) || null;
    return remembered;
}

const files = (root, glob, exclude = EXCLUDE) => vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(root), glob), exclude);

module.exports = { roots, current, files };
