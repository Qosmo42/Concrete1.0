// Draw.io diagrams (needs the "Draw.io Integration" extension, hediet.vscode-drawio) saved as figures/<name>.drawio.
// "Export Diagram as PDF" turns one into figures/<name>.pdf (vector): the Draw.io extension exports the SVG, Chrome prints it, and LaTeX includes the PDF.
// Templates are .drawio files in ~/tex/diagrams/.
const vscode = require('vscode');
const { execFile } = require('child_process');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const project = require('./project');

const DIAGRAMS = path.join(os.homedir(), 'tex', 'diagrams');
const EXT = '.drawio';
const BLANK = { label: 'Blank diagram' };
const BLANK_XML = '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';
const validName = v => /^[\w -]+$/.test(v.trim()) ? null : 'Letters, numbers, spaces and - only';

const list = async dir => (await fs.readdir(dir).catch(() => [])).filter(n => n.endsWith(EXT)).sort();
const exists = p => fs.stat(p).then(() => true, () => false);

async function newDiagram() {
    const root = await project.current();
    if (!root) return vscode.window.showErrorMessage('TeX Manager: open a LaTeX project first.');
    const templates = (await list(DIAGRAMS)).map(n => ({ label: n.slice(0, -EXT.length), file: path.join(DIAGRAMS, n) }));
    const template = templates.length ? await vscode.window.showQuickPick([BLANK, ...templates], { placeHolder: 'Template' }) : BLANK;
    if (!template) return;
    const name = (await vscode.window.showInputBox({ prompt: 'Diagram name', validateInput: validName }))?.trim();
    if (!name) return;
    const target = path.join(root, 'figures', name + EXT);
    if (await exists(target)) return vscode.window.showErrorMessage(`TeX Manager: figures/${name}${EXT} already exists.`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await (template.file ? fs.copyFile(template.file, target) : fs.writeFile(target, BLANK_XML));
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(target));
    if (!vscode.extensions.getExtension('hediet.vscode-drawio')) {
        vscode.window.showWarningMessage('TeX Manager: install the "Draw.io Integration" extension (hediet.vscode-drawio) to edit the diagram. It is saved in figures/ already. Export it to PDF with "Export Diagram as PDF" to include it in LaTeX.');
    }
}

async function saveDiagramTemplate() {
    const root = await project.current();
    const dir = root && path.join(root, 'figures');
    const found = root ? await list(dir) : [];
    if (!found.length) return vscode.window.showErrorMessage(`TeX Manager: no ${EXT} diagram in this project's figures/ folder.`);
    const picked = await vscode.window.showQuickPick(found, { placeHolder: 'Diagram to save as a template' });
    if (!picked) return;
    const name = (await vscode.window.showInputBox({ prompt: 'Template name', value: picked.slice(0, -EXT.length), validateInput: validName }))?.trim();
    if (!name) return;
    const target = path.join(DIAGRAMS, name + EXT);
    if (await exists(target)) return vscode.window.showErrorMessage(`TeX Manager: the diagram template "${name}" already exists.`);
    await fs.mkdir(DIAGRAMS, { recursive: true });
    await fs.copyFile(path.join(dir, picked), target);
    vscode.window.showInformationMessage(`Diagram template saved in ${target}. It is a full copy: remove personal text before reusing it.`);
}

const run = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { timeout: 60000 }, err => err ? reject(err) : resolve()));

// CHROME_BIN wins; then Chrome, Chromium or Edge (all print the same way) under the usual names on Linux, macOS and Windows.
async function printPdf(html, out) {
    const win = ['ProgramFiles', 'ProgramFiles(x86)', 'LocalAppData'].map(v => process.env[v]).filter(Boolean);
    const candidates = [process.env.CHROME_BIN, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'microsoft-edge',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ...win.flatMap(d => [path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')])].filter(Boolean);
    for (const chrome of candidates) {
        try { return await run(chrome, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${out}`, vscode.Uri.file(html).toString()]); }
        catch (err) { if (err.code !== 'ENOENT') throw err; }
    }
    throw new Error('Chrome, Chromium or Edge not found (set the CHROME_BIN environment variable to its path)');
}

// Draw.io Integration exports the SVG, Chrome prints it. Throws when either step fails.
async function toPdf(source, out) {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'tex-manager-'));
    try {
        const svgFile = path.join(tmp, 'diagram.svg');
        await vscode.commands.executeCommand('hediet.vscode-drawio.export', { source, destination: svgFile, format: 'svg', overwrite: true });
        const svg = (await fs.readFile(svgFile, 'utf8')).replace(/^<\?xml[^>]*>\s*/, '');
        const [, w, h] = svg.match(/<svg[^>]*?width="([\d.]+)px"[^>]*?height="([\d.]+)px"/) || [];
        if (!w) throw new Error('could not read the size of the exported SVG');
        const html = path.join(tmp, 'diagram.html');
        await fs.writeFile(html, `<!DOCTYPE html><meta charset="utf-8"><style>@page{size:${w}px ${h}px;margin:0}html,body{margin:0}svg{display:block}</style>${svg}`);
        await printPdf(html, out);
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
}

const NEEDS = 'It needs the Draw.io Integration extension (hediet.vscode-drawio) and Chrome, Chromium or Edge.';

// The PDF of figures/<name>.drawio: made when missing or older than the diagram, otherwise the existing one is used. Returns its file name.
async function pdfFor(root, drawio) {
    const dir = path.join(root, 'figures');
    const out = path.join(dir, drawio.slice(0, -EXT.length) + '.pdf');
    const [src, pdf] = await Promise.all([fs.stat(path.join(dir, drawio)), fs.stat(out).catch(() => null)]);
    if (!pdf || pdf.mtimeMs < src.mtimeMs) {
        try { await toPdf(path.join(dir, drawio), out); }
        catch (err) { throw new Error(`could not export ${drawio} to PDF: ${err.message}. ${NEEDS}`); }
    }
    return path.basename(out);
}

async function exportDiagram() {
    const root = await project.current();
    const dir = root && path.join(root, 'figures');
    const found = root ? await list(dir) : [];
    if (!found.length) return vscode.window.showErrorMessage(`TeX Manager: no ${EXT} diagram in this project's figures/ folder.`);
    const picked = found.length === 1 ? found[0] : await vscode.window.showQuickPick(found, { placeHolder: 'Diagram to export as PDF' });
    if (!picked) return;
    const out = path.join(dir, picked.slice(0, -EXT.length) + '.pdf');
    try {
        await toPdf(path.join(dir, picked), out);
        vscode.window.showInformationMessage(`TeX Manager: exported figures/${path.basename(out)}.`);
    } catch (err) {
        vscode.window.showErrorMessage(`TeX Manager: export failed: ${err.message}. ${NEEDS}`);
    }
}

const register = context => context.subscriptions.push(
    vscode.commands.registerCommand('texManager.newDiagram', newDiagram),
    vscode.commands.registerCommand('texManager.exportDiagram', exportDiagram),
    vscode.commands.registerCommand('texManager.saveDiagramTemplate', saveDiagramTemplate)
);

module.exports = { register, pdfFor };
