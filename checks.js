// Before submitting: what gives the authors away, and which links no longer open.
// No vscode import; files are [{ path, text }] and fetch is passed in.
const path = require('path');
const { splitEntries, field } = require('./library');

const uncomment = text => text.replace(/(?<!\\)%.*/g, '');
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Names, surnames, institutions and e-mails declared in the .tex (usually info.tex).
function identities(files) {
    const found = new Set();
    for (const { text } of files) {
        for (const m of uncomment(text).matchAll(/\\(author|institution|email|advisor)\s*(?:\[[^\]]*\])?\{([^{}]+)\}/g)) {
            const value = m[2].trim();
            found.add(value);
            const surname = value.split(/\s+/).pop();
            if (m[1] !== 'email' && m[1] !== 'institution' && surname.length > 2) found.add(surname);
        }
    }
    return [...found];
}

const SIGNS = [
    [/\b(our|my)\s+(previous|prior|earlier|past)\s+(work|stud(y|ies)|paper|research|approach|results?)\b|\bwe\s+(have\s+)?previously\b/gi, () => 'Points to your own earlier work: write it in the third person'],
    [/(github|gitlab|bitbucket)\.(com|org|io)\/[^\s}]+/gi, m => `Personal repository link (${m}): use an anonymized copy`],
    [/\\(?:(?:sub)?section|chapter|paragraph)\*?\{\s*(Acknowledg|Agradecimento)[^}]*\}/gi, () => 'Acknowledgments can name funders and people: remove them, or use the acks environment'],
    [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, m => `E-mail address: ${m}`]
];

// [{ path, line, message }]. The declarations themselves are not flagged: the class hides them.
function anonymity(files) {
    const names = identities(files);
    const out = [];
    for (const { path: file, text } of files) {
        if (path.basename(file) === 'info.tex' || !file.endsWith('.tex')) continue;
        // Keys and labels are not printed; blank them, keeping positions.
        const code = uncomment(text).replace(/\\(author|institution|email|advisor|[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|label)\*?(\[[^\]]*\])*\{[^{}]*\}/g, c => ' '.repeat(c.length));
        const add = (index, message) => out.push({ path: file, line: lineOf(code, index), message });
        for (const name of names) {
            const m = new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, 'u').exec(code);
            // A surname inside a full name already reported on that line adds nothing.
            if (m && !out.some(p => p.path === file && p.line === lineOf(code, m.index) && p.message.includes(name))) add(m.index, `Names "${name}"`);
        }
        for (const [pattern, message] of SIGNS) {
            for (const m of code.matchAll(pattern)) add(m.index, message(m[0]));
        }
    }
    return out.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
}

// Every web address in the .tex and the .bib url fields: [{ path, line, url }]
function links(files) {
    const out = [];
    const clean = url => url.replace(/\\([_%&#])/g, '$1');
    for (const { path: file, text } of files) {
        if (file.endsWith('.bib')) {
            for (const e of splitEntries(text)) {
                const url = clean(field(e.raw, 'url'));
                const at = text.indexOf(e.raw) + Math.max(0, e.raw.search(/\burl\s*=/i));
                if (/^https?:\/\//i.test(url)) out.push({ path: file, line: lineOf(text, at), url });
            }
            continue;
        }
        const code = uncomment(text);
        for (const m of code.matchAll(/https?:\/\/(?:\\[_%&#~]|[^\s{}\\<>"])+/g)) {
            out.push({ path: file, line: lineOf(code, m.index), url: clean(m[0]).replace(/[.,;:)\]]+$/, '') });
        }
    }
    return out;
}

// null if the page opens; otherwise what is wrong. Only a clear "gone" is called broken.
async function checkLink(url, fetch) {
    try {
        let res;
        for (const method of ['HEAD', 'GET']) { // some servers refuse HEAD
            res = await fetch(url, { method, headers: { 'User-Agent': 'tex-manager' }, signal: AbortSignal.timeout(20000) });
            await res.body?.cancel();
            if (res.ok) return null;
        }
        return res.status === 404 || res.status === 410 ? `Broken link (${res.status}): ${url}` : `Could not check, open it yourself (${res.status}): ${url}`;
    } catch (e) {
        return e.cause?.code === 'ENOTFOUND' ? `Broken link (no such host): ${url}` : `Could not check, open it yourself (${e.cause?.code || e.message}): ${url}`;
    }
}

module.exports = { anonymity, links, checkLink };
