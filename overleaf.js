// "Get from / Send to Overleaf". Each project has a private git directory in ~/overleaf whose
// work tree is the project folder, so Git itself merges Overleaf's changes into your files.
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const IGNORE = ['pdf/', '.vscode/', '*.bak', '*.aux', '*.log', '*.bbl', '*.blg', '*.fls', '*.fdb_latexmk', '*.synctex.gz', '*.drawio', '*.drawio.png', '*.drawio.svg', ''].join('\n'); // Draw.io sources stay local: only the exported PDFs go to Overleaf

// Accepts the address or the whole "git clone ..." line that Overleaf shows.
function parseUrl(text) {
    const m = String(text).trim().match(/^(?:git clone )?https:\/\/(?:git@)?git\.overleaf\.com\/([0-9a-z]+)(?:\s+\S+)?$/i);
    return m && `https://git.overleaf.com/${m[1]}`;
}

// The token goes to git in the environment: not on disk, not in the process list.
function environment(token) {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    if (!token) return env;
    return { ...env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://git.overleaf.com/.extraHeader',
        GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`git:${token}`).toString('base64')}` };
}

const exists = file => fs.access(file).then(() => true, () => false);

// push: send as well as get. keep: 'mine' | 'theirs', only asked for on the first link.
// Resolves to { pushed }, { conflicts: [...] } (markers are in the files) or { differ: [...] }.
async function sync({ root, gitDir, url, token, push, keep }) {
    const run = args => new Promise((resolve, reject) => execFile('git', [
        `--git-dir=${gitDir}`, `--work-tree=${root}`, '-c', 'user.name=TeX Manager', '-c', 'user.email=texmanager@localhost',
        '-c', 'core.quotePath=false', ...args
    ], { cwd: root, env: environment(token), maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
        error ? reject(new Error((stderr || stdout).trim())) : resolve(stdout)));
    const unmerged = async () => (await run(['diff', '--name-only', '--diff-filter=U'])).split('\n').filter(Boolean);

    // Everything in the folder becomes a commit (this also completes a resolved merge).
    const snapshot = async () => {
        const merging = await exists(path.join(gitDir, 'MERGE_HEAD'));
        if (merging) {
            const marked = [];
            for (const file of await unmerged()) {
                if (/^(<{7}|>{7}) /m.test(await fs.readFile(path.join(root, file), 'utf8').catch(() => ''))) marked.push(file);
            }
            if (marked.length) throw new Error(`Resolve the conflicts first in: ${marked.join(', ')}`);
        }
        await run(['add', '-A']);
        const changed = await run(['diff', '--cached', '--quiet']).then(() => false, () => true);
        if (merging || changed || !await run(['rev-parse', '-q', '--verify', 'HEAD']).catch(() => '')) {
            await run(['commit', '-q', '--allow-empty', '-m', 'Changes from TeX Manager']);
        }
    };

    const linked = await exists(path.join(gitDir, 'HEAD'));
    let done = linked;
    try {
        if (!linked) {
            await fs.mkdir(path.dirname(gitDir), { recursive: true });
            await run(['init', '-q']);
            await run(['remote', 'add', 'origin', url]);
        }
        await fs.writeFile(path.join(gitDir, 'info', 'exclude'), IGNORE); // every time, so projects linked before a new pattern pick it up
        await run(['fetch', '-q', 'origin']);
        await run(['remote', 'set-head', 'origin', '-a']);
        const branch = (await run(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).trim();
        await snapshot();
        const options = linked ? [] : ['--allow-unrelated-histories', ...(keep ? ['-X', keep === 'mine' ? 'ours' : 'theirs'] : [])];
        try {
            await run(['merge', '-q', '--no-edit', ...options, branch]);
        } catch (e) {
            const conflicts = await unmerged();
            if (!conflicts.length) throw e;
            if (!linked) {
                await run(['merge', '--abort']);
                return { differ: conflicts };
            }
            return { conflicts };
        }
        done = true;
        if (push) await run(['push', '-q', 'origin', `HEAD:${branch.replace(/^origin\//, '')}`]);
        return { pushed: Boolean(push) };
    } finally {
        if (!done) await fs.rm(gitDir, { recursive: true, force: true });
    }
}

// Overleaf's public "Open in Overleaf" upload (https://www.overleaf.com/devs): creates a new
// project from a zip, in whatever account the browser is signed into. No token or cookie.
async function uploadPage(root) {
    const skip = ['pdf/*', '.vscode/*', '.git/*', '.localleaf/*', '.leafignore', ...IGNORE.split('\n').filter(p => p.startsWith('*'))];
    const zip = await new Promise((resolve, reject) => execFile('zip', ['-qr', '-', '.', '-x', ...skip],
        { cwd: root, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }, (error, out) => error ? reject(error.code === 'ENOENT' ? new Error('the zip command was not found. Install it (Linux: sudo apt install zip; Windows: use WSL or Git Bash)') : error) : resolve(out)));
    const attr = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    return `<!doctype html><meta charset="utf-8"><title>Sending to Overleaf</title>
<form action="https://www.overleaf.com/docs" method="post">
<input type="hidden" name="snip_uri" value="data:application/zip;base64,${zip.toString('base64')}">
<input type="hidden" name="snip_name" value="${attr(path.basename(root))}">
<input type="hidden" name="main_document" value="main.tex">
<button type="submit">Create the project in Overleaf</button>
</form>
<script>document.forms[0].submit()</script>
`;
}

function register(context) {
    const vscode = require('vscode');
    const project = require('./project');

    async function command(push) {
        const fail = message => vscode.window.showErrorMessage(`TeX Manager: ${message}`);
        const root = await project.current();
        if (!root) return fail('open a LaTeX project first.');
        const id = crypto.createHash('sha1').update(root).digest('hex').slice(0, 8);
        const gitDir = path.join(os.homedir(), 'overleaf', `${path.basename(root)}-${id}.git`);

        let url;
        if (!await exists(gitDir)) {
            url = parseUrl(await vscode.window.showInputBox({ ignoreFocusOut: true,
                prompt: `Overleaf Git address for "${path.basename(root)}" (in Overleaf: Integrations → Git)`,
                validateInput: v => parseUrl(v) ? null : 'Looks like https://git.overleaf.com/0123456789abcdef' }) || '');
            if (!url) return;
        }
        let token = await context.secrets.get('overleafToken');
        if (!token) {
            token = (await vscode.window.showInputBox({ password: true, ignoreFocusOut: true,
                prompt: 'Overleaf Git authentication token (Account Settings → Git integration). Kept in VS Code\'s secret storage.' }) || '').trim();
            if (!token) return;
        }

        await vscode.workspace.saveAll(false);
        const attempt = keep => vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: `${push ? 'Sending to' : 'Getting from'} Overleaf…` },
            () => sync({ root, gitDir, url, token, push, keep }));
        try {
            let result = await attempt();
            if (result.differ) {
                const choice = await vscode.window.showWarningMessage('Overleaf and this folder have different files.',
                    { modal: true, detail: `${result.differ.join('\n')}\n\nWhich version should be kept for these? (Overleaf keeps its history.)` },
                    'Keep this folder\'s', 'Keep Overleaf\'s');
                if (!choice) return;
                result = await attempt(choice === 'Keep Overleaf\'s' ? 'theirs' : 'mine');
            }
            await context.secrets.store('overleafToken', token);
            if (result.conflicts) {
                await vscode.window.showTextDocument(vscode.Uri.file(path.join(root, result.conflicts[0]))).then(undefined, () => {});
                return vscode.window.showWarningMessage(`Both sides changed the same lines in: ${result.conflicts.join(', ')}. Choose what to keep, save, then Send to Overleaf.`);
            }
            vscode.window.showInformationMessage(result.pushed ? 'Sent to Overleaf.' : 'Got the changes from Overleaf.');
        } catch (e) {
            if (/authentication|401|403/i.test(e.message)) await context.secrets.delete('overleafToken');
            fail(e.message);
        }
    }

    // Pick a project: a linked one is synced by LocalLeaf, any other is created in Overleaf.
    async function upload() {
        const roots = await project.roots();
        const pick = await vscode.window.showQuickPick(await Promise.all(roots.map(async root => ({
            label: path.basename(root), root,
            linked: await exists(path.join(root, '.localleaf')),
        }))).then(items => items.map(i => ({ ...i, description: i.linked ? 'linked: update' : 'create in Overleaf' }))),
            { placeHolder: 'Which project goes to Overleaf?' });
        if (!pick) return;
        await vscode.workspace.saveAll(false);
        if (pick.linked) {
            // LocalLeaf only syncs folders open in the window, so add this one if it is not.
            const folders = vscode.workspace.workspaceFolders || [];
            if (folders.some(f => f.uri.fsPath === pick.root)) return vscode.commands.executeCommand('localleaf.syncNow');
            return vscode.workspace.updateWorkspaceFolders(folders.length, 0, { uri: vscode.Uri.file(pick.root) });
        }
        const sent = context.globalState.get(`overleafUpload:${pick.root}`);
        if (sent) {
            const again = await vscode.window.showWarningMessage(`${pick.label} was already sent on ${sent}.`,
                { modal: true, detail: 'Sending again creates a second project. To update the first one, link this folder with "LocalLeaf: Link Folder to Overleaf Project".' }, 'Create another');
            if (!again) return;
        }
        try {
            const page = path.join(os.homedir(), 'overleaf', 'upload.html');
            await fs.mkdir(path.dirname(page), { recursive: true });
            await fs.writeFile(page, await uploadPage(pick.root), { mode: 0o600 });
            await vscode.env.openExternal(vscode.Uri.file(page));
            // The page holds a copy of the project: remove it once the browser has read it.
            setTimeout(() => fs.rm(page, { force: true }), 60000);
            await context.globalState.update(`overleafUpload:${pick.root}`, new Date().toLocaleDateString());
        } catch (e) {
            vscode.window.showErrorMessage(`TeX Manager: ${e.message}`);
        }
    }

    context.subscriptions.push(
        vscode.commands.registerCommand('texManager.overleafUpload', upload),
        vscode.commands.registerCommand('texManager.overleafGet', () => command(false)),
        vscode.commands.registerCommand('texManager.overleafSend', () => command(true)));
}

module.exports = { sync, parseUrl, uploadPage, register };
