// "PDF of Changes Since a Commit": latexdiff between a commit and the files on disk.
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { splitEntries } = require('./library');

const run = (cmd, args, cwd) => new Promise((resolve, reject) =>
    execFile(cmd, args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
        error ? reject(Object.assign(new Error(stderr.trim() || error.message), { code: error.code })) : resolve(stdout)));
const exists = file => fs.access(file).then(() => true, () => false);
const git = (dir, ...args) => run('git', ['-C', dir, ...args]);
const repoTop = async dir => (await git(dir, 'rev-parse', '--show-toplevel')).trim();

async function commits(root) {
    const out = await git(root, 'log', '-n', '50', '--format=%H%x09%h  %s  (%ar)');
    return out.split('\n').filter(Boolean).map(line => { const [hash, label] = line.split('\t'); return { hash, label }; });
}

// Where main.tex was in that commit: folders may have been renamed since.
async function oldMain(top, file, commit) {
    const names = [path.relative(top, file).split(path.sep).join('/')];
    const moved = (await git(top, 'diff', 'HEAD', '-M', '--name-status', '-z')).split('\0');
    for (let i = 0; i < moved.length; i++) {
        if (moved[i][0] === 'R' && moved[i + 2] === names[0]) names.push(moved[i + 1]);
        if (/^[RC]/.test(moved[i])) i += 2;
    }
    for (const name of [...names]) names.push(...(await git(top, 'log', '--follow', '--name-only', '--format=', '--', name)).split('\n').filter(Boolean));
    for (const name of names) {
        if (await git(top, 'cat-file', '-e', `${commit}:${name}`).then(() => true, () => false)) return name;
    }
    throw new Error('This project is not in that commit.');
}

// Writes <root>/pdf/changes-since-<commit>.pdf. Works on copies; the project is not touched.
async function buildChanges(root, commit, latexdiff = process.env.LATEXDIFF || 'latexdiff') {
    const top = await repoTop(root);
    const main = await oldMain(top, path.join(await fs.realpath(root), 'main.tex'), commit);
    const work = await fs.mkdtemp(path.join(os.tmpdir(), 'texmanager-changes-'));
    try {
        const before = path.join(work, 'before'), now = path.join(work, 'now');
        const dir = path.posix.dirname(main);
        await fs.mkdir(before);
        await git(top, 'archive', '-o', path.join(work, 'old.tar'), commit, '--', dir);
        await run('tar', ['-xf', path.join(work, 'old.tar'), '-C', before]);
        await fs.cp(root, now, { recursive: true, filter: p => path.relative(root, p) !== 'pdf' });

        const diff = await run(latexdiff, ['--flatten', '--math-markup=whole',
            '--config=PICTUREENV=(?:picture|DIFnomarkup|algorithm|lstlisting)[\\w\\d*@]*',
            path.join(before, main), path.join(now, 'main.tex')], now).catch(e => {
            throw e.code === 'ENOENT' ? new Error('latexdiff is not installed: sudo apt install latexdiff') : e;
        });
        await fs.writeFile(path.join(now, 'changes.tex'), diff);

        // Deleted text may cite references that were deleted too: bring those back in the copy.
        for (const name of await fs.readdir(now)) {
            const old = path.join(before, dir, name);
            if (!name.endsWith('.bib') || !await exists(old)) continue;
            const keys = new Set(splitEntries(await fs.readFile(path.join(now, name), 'utf8')).map(e => e.key));
            const gone = splitEntries(await fs.readFile(old, 'utf8')).filter(e => !keys.has(e.key));
            await fs.appendFile(path.join(now, name), gone.map(e => `\n${e.raw}\n`).join(''));
        }

        // -f: a marked-up document may have small errors and still give a usable PDF.
        const errors = await run('latexmk', ['-pdf', '-f', '-interaction=nonstopmode', 'changes.tex'], now).then(() => false, () => true);
        if (!await exists(path.join(now, 'changes.pdf'))) throw new Error('LaTeX could not build the marked-up document.');
        const pdf = path.join(root, 'pdf', `changes-since-${commit.slice(0, 7)}.pdf`);
        await fs.mkdir(path.dirname(pdf), { recursive: true });
        await fs.copyFile(path.join(now, 'changes.pdf'), pdf);
        return { pdf, errors };
    } finally {
        await fs.rm(work, { recursive: true, force: true });
    }
}

function register(context) {
    const vscode = require('vscode');
    const project = require('./project');
    context.subscriptions.push(vscode.commands.registerCommand('texManager.changes', async () => {
        const fail = message => vscode.window.showErrorMessage(`TeX Manager: ${message}`);
        try {
            const root = await project.current();
            if (!root) return fail('open a LaTeX project first.');
            const pick = await vscode.window.showQuickPick(await commits(root), { placeHolder: 'Mark what changed since which commit?' });
            if (!pick) return;
            await vscode.workspace.saveAll(false);
            const { pdf, errors } = await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Building the PDF of changes…' },
                () => buildChanges(root, pick.hash));
            if (errors) vscode.window.showWarningMessage('The PDF of changes was built with LaTeX errors: check it before sending.');
            await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(pdf));
        } catch (e) {
            fail(e.message);
        }
    }));
}

module.exports = { commits, buildChanges, register };
