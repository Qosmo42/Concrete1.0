// Reference library logic (no vscode import, testable with plain node).

// Splits BibTeX text into entries by matching braces.
function splitEntries(text) {
    const out = [];
    const re = /^[ \t]*@(\w[\w-]*)\s*\{\s*([^,\s{}]+)\s*,/gm;
    let m;
    while ((m = re.exec(text)) !== null) {
        if (/^(comment|string|preamble|abnt-options)$/i.test(m[1])) continue;
        let depth = 0, i = text.indexOf('{', m.index);
        for (; i < text.length; i++) {
            if (text[i] === '{') depth++;
            else if (text[i] === '}' && --depth === 0) break;
        }
        const raw = text.slice(m.index, i + 1).trim();
        out.push({ type: m[1].toLowerCase(), key: m[2], raw, title: field(raw, 'title'), author: field(raw, 'author'), year: field(raw, 'year') || field(raw, 'date').slice(0, 4), doi: field(raw, 'doi') });
        re.lastIndex = i + 1;
    }
    return out;
}

// Value of a field: {braced} (nested), "quoted" or bare. Works on one-line entries too.
function field(entry, name) {
    const m = new RegExp(`[,\\s]${name}\\s*=\\s*`, 'i').exec(entry);
    if (!m) return '';
    let i = m.index + m[0].length, depth = 0;
    const quoted = entry[i] === '"', start = i;
    for (; i < entry.length; i++) {
        const c = entry[i];
        if (c === '{') depth++;
        else if (c === '}') { if (--depth < 0) break; }
        else if (depth === 0 && (quoted ? c === '"' && i > start : c === ',' || c === '\n')) break;
    }
    return entry.slice(start, i).replace(/[{}"]/g, '').replace(/\s+/g, ' ').trim();
}

// {\c{c}}, \'{e}, \c c -> the letter. Done before field() drops the braces, which would glue "\cc".
const unaccent = raw => raw.replace(/\{(\\[a-zA-Z]+)\}/g, '$1 ').replace(/\\(?:[cvuHkdbr](?![a-zA-Z])|[^a-zA-Z\s&%#_$])\s*\{?\\?([a-zA-Z])\}?/g, '$1');

// ---- Citation keys from titles: Attention_Is_All_You_Need ----
// Renames every entry; one without a title keeps its key, a repeated title gets a letter.
function titleKeys(bibText) {
    const taken = new Set(); // BibTeX ignores case in keys
    let out = bibText;
    for (const e of splitEntries(bibText)) {
        const words = field(unaccent(e.raw), 'title')
            .replace(/\\(ss|ae|oe|aa|[olij])(?![a-zA-Z])\s*/g, '$1').replace(/\\([a-zA-Z]+|.)/g, ' ')
            .normalize('NFD').replace(/\p{M}/gu, '')
            .match(/[A-Za-z0-9]+/g);
        const base = words ? words.join('_') : e.key;
        let key = base;
        for (let i = 0; taken.has(key.toLowerCase()); i++) key = base + String.fromCharCode(97 + i);
        taken.add(key.toLowerCase());
        const at = e.raw.indexOf(e.key, e.raw.indexOf('{'));
        out = out.replace(e.raw, () => e.raw.slice(0, at) + key + e.raw.slice(at + e.key.length));
    }
    return out;
}

// ---- Add by DOI or arXiv ID ----
function parseId(input) {
    const s = input.trim();
    const doi = s.match(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/\S+)$/i);
    if (doi) return { type: 'doi', id: doi[1] };
    const arxiv = s.match(/^(?:arxiv:\s*|https?:\/\/arxiv\.org\/(?:abs|pdf)\/)?(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)(?:\.pdf)?$/i);
    return arxiv ? { type: 'arxiv', id: arxiv[1] } : null;
}

// Text from the web made safe for LaTeX: no HTML entities or tags, & % # escaped. Links stay as they are.
function clean(part) {
    const text = part.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const month = text.match(/^month\s*=\s*\{?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\}?$/i);
    if (month) return `month=${month[1].toLowerCase()}`;
    if (/^(url|doi|eprint|file)\s*=/i.test(text)) return text;
    return text.replace(/<\/?[a-z][\w:-]*[^<>]*>/gi, '').replace(/(?<!\\)[&%#]/g, '\\$&');
}

// { head: "@type{", parts: [key, "name = value", ...] }
function splitFields(raw) {
    const open = raw.indexOf('{');
    const body = raw.slice(open + 1, raw.lastIndexOf('}'));
    const parts = [];
    let depth = 0, quoted = false, last = 0;
    for (let i = 0; i < body.length; i++) {
        if (body[i] === '{') depth++;
        else if (body[i] === '}') depth--;
        else if (body[i] === '"' && depth === 0) quoted = !quoted;
        else if (body[i] === ',' && depth === 0 && !quoted) { parts.push(body.slice(last, i)); last = i + 1; }
    }
    parts.push(body.slice(last));
    return { head: raw.slice(0, open + 1), parts: parts.map(p => p.trim()).filter(Boolean) };
}

// One field per line, plus any extra fields. The .bib views read line by line.
function formatEntry(raw, extra = {}) {
    const { head, parts: [key, ...fields] } = splitFields(raw);
    for (const [name, value] of Object.entries(extra)) {
        if (!field(raw, name)) fields.push(`${name}={${value}}`);
    }
    return `${head}${key},\n  ${fields.map(clean).join(',\n  ')}\n}`;
}

// ---- Tags and filters ----
// Tags are the keywords which is also where Zotero's BibTeX export puts them.
// ponytail: a tag with a comma in it shows as two; needs a different separator if that matters.
const tagsOf = raw => [...new Set(field(raw, 'keywords').split(/[,;]/).map(t => t.trim()).filter(Boolean))];

// The entry with these fields replaced; an empty value removes the field. Others are left as written.
function setFields(raw, values) {
    const { head, parts: [key, ...fields] } = splitFields(raw);
    const names = Object.keys(values).map(n => n.toLowerCase());
    const kept = fields.filter(f => !names.includes(f.split('=')[0].trim().toLowerCase()));
    for (const [name, value] of Object.entries(values)) {
        if (value) kept.push(`${name} = {${value.replace(/[{}]/g, '')}}`);
    }
    return `${head}${key},\n  ${kept.join(',\n  ')}\n}`;
}

// "Read" is the tag "read", so it is saved and filtered like any other tag.
const isRead = raw => tagsOf(raw).some(t => t.toLowerCase() === 'read');

// Keys of the project's entries not marked read. The library's copy decides; else the entry itself.
// ponytail: re-reads the library per entry, index it if a few thousand references get slow.
function unreadKeys(projectBib, libraryBib) {
    return new Set(splitEntries(projectBib).filter(e => !isRead((findSame(libraryBib, e) || e).raw)).map(e => e.key));
}

// filter = { text, from, to, tags }. Every word and every tag must match; years are inclusive.
// Also runs inside the library panel, so it must not use anything outside itself.
function matches(entry, filter) {
    const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const all = plain([entry.title, entry.author, entry.key, entry.year, ...entry.tags].join(' '));
    const year = parseInt(entry.year, 10);
    return plain(filter.text || '').split(/\s+/).every(word => all.includes(word))
        && (!filter.from || year >= Number(filter.from))
        && (!filter.to || year <= Number(filter.to))
        && (filter.tags || []).every(tag => entry.tags.includes(tag));
}

// ---- Rename a citation key ----
const validKey = key => /^[^\s,{}()\\%#~"'=]+$/.test(key);

// The \cite commands in texText, comments skipped. Each group runs from its [options] to its "}".
function citeCommands(texText) {
    const code = texText.replace(/(?<!\\)%.*/g, c => ' '.repeat(c.length));
    const found = [];
    const command = /\\[a-zA-Z]*[cC]ite[a-zA-Z]*\*?/g;
    let m;
    while ((m = command.exec(code)) !== null) {
        if (/style|setcite/i.test(m[0])) continue; // \citestyle{...} names a style, not a key
        // \cites{a}{b} takes several groups, the others one.
        const group = /(?:\s*\[[^\]]*\])*\s*\{([^}]*)\}/y;
        group.lastIndex = command.lastIndex;
        const groups = [];
        let g;
        while ((g = group.exec(code)) !== null) {
            const open = group.lastIndex - 1 - g[1].length;
            let at = open;
            const keys = [];
            for (const part of g[1].split(',')) {
                const key = part.trim();
                if (key) keys.push({ key, from: at + part.length - part.trimStart().length });
                at += part.length + 1;
            }
            groups.push({ start: g.index, open, end: group.lastIndex, keys });
            if (!/cites\*?$/i.test(m[0])) break;
        }
        if (groups.length) found.push({ start: m.index, end: groups.at(-1).end, groups });
    }
    return found;
}

// Every key named by a \cite command, with where it is.
const citations = texText => citeCommands(texText).flatMap(c => c.groups.flatMap(g => g.keys));

// What was removed is marked with GONE. A line left empty by that goes too: it would start a new paragraph.
const GONE = '\u0000';
const tidy = text => text.split('\n')
    .filter(line => !(line.includes(GONE) && !line.replace(/[\u0000~\s]/g, '')))
    .join('\n')
    .replace(/[ \t~]*\u0000/g, '');

// texText without this key: it leaves its lists, and a citation with no key left goes away.
function removeCites(texText, key) {
    let text = texText;
    for (const c of citeCommands(texText).reverse()) {
        if (!c.groups.some(g => g.keys.some(k => k.key === key))) continue;
        const kept = c.groups.map(g => ({ ...g, keys: g.keys.filter(k => k.key !== key) })).filter(g => g.keys.length);
        const groups = kept.map(g => {
            const source = c.groups.find(o => o.start === g.start);
            const list = source.keys.length === g.keys.length ? texText.slice(g.open, g.end - 1) : g.keys.map(k => k.key).join(',');
            return texText.slice(g.start, g.open) + list + '}';
        });
        const next = kept.length ? texText.slice(c.start, c.groups[0].start) + groups.join('') : GONE;
        text = text.slice(0, c.start) + next + text.slice(c.end);
    }
    return tidy(text);
}

// [from, to] of every place a \cite command in texText names this key.
const renameRanges = (texText, key) => citations(texText).filter(c => c.key === key).map(c => [c.from, c.from + key.length]);

// The keys a document cites; "*" is \nocite{*}. "#1" comes from macro definitions.
const citedKeys = texText => [...new Set(citations(texText).map(c => c.key).filter(k => !k.includes('#')))];

// ---- Delete a label with what it names ----
// Environments that hold one captioned or numbered thing. Sections are not here: their text stays.
const BLOCKS = /^(figure|table|subfigure|subtable|algorithm|listing|lstlisting|equation|align|gather|multline)\*?$/;

// { text, blocks, labels }: how many whole blocks, or else bare labels, defined the key and were removed.
function removeLabel(texText, key) {
    const code = texText.replace(/(?<!\\)%.*/g, c => ' '.repeat(c.length));
    const all = (re, fn) => [...code.matchAll(re)].map(fn);
    const span = (m, k) => ({ key: k.trim(), start: m.index, end: m.index + m[0].length });
    const labels = [
        ...all(/\\label\{([^}]*)\}/g, m => span(m, m[1])),
        // label=lst:x among listing options, with its comma
        ...all(/,\s*label\s*=\s*(\{[^}]*\}|[^,\]\s]+)|(?<=\[\s*)label\s*=\s*(\{[^}]*\}|[^,\]\s]+),?/g, m => span(m, (m[1] || m[2]).replace(/[{}]/g, '')))
    ];

    const envs = [], open = [];
    for (const m of code.matchAll(/\\(begin|end)\{([^}]*)\}/g)) {
        if (m[1] === 'begin') open.push({ name: m[2], start: m.index });
        else {
            const i = open.map(o => o.name).lastIndexOf(m[2]);
            if (i >= 0) envs.push({ ...open.splice(i)[0], end: m.index + m[0].length });
        }
    }
    const blocks = envs.filter(e => BLOCKS.test(e.name));
    // \lstinputlisting[options]{file}; options may hold braces with "]" inside.
    for (const m of code.matchAll(/\\lstinputlisting\s*\[(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|[^\]{}])*\]\s*\{[^}]*\}/g)) {
        blocks.push({ start: m.index, end: m.index + m[0].length });
    }
    const holder = l => blocks.filter(b => b.start <= l.start && l.end <= b.end).sort((a, b) => b.start - a.start)[0];

    const mine = labels.filter(l => l.key === key);
    const cuts = new Map(); // start -> end
    let removed = 0, bare = 0;
    for (const l of mine) {
        const block = holder(l);
        if (block && !labels.some(o => o.key !== key && holder(o) === block)) {
            if (!cuts.has(block.start)) removed++;
            cuts.set(block.start, block.end);
        } else {
            cuts.set(l.start, l.end);
            bare++;
        }
    }
    for (const m of code.matchAll(/\\(?:eq|auto|page|name|c|C|v)?ref\*?\{([^}]*)\}/g)) {
        if ([...cuts].some(([from, to]) => from <= m.index && m.index < to)) continue;
        const keys = m[1].split(',').map(k => k.trim());
        if (!keys.includes(key)) continue;
        const kept = keys.filter(k => k !== key);
        const end = m.index + m[0].length;
        if (kept.length) cuts.set(end - 1 - m[1].length, { to: end - 1, with: kept.join(',') });
        else cuts.set(m.index, end);
    }
    let text = texText;
    for (const [from, cut] of [...cuts].sort((a, b) => b[0] - a[0])) {
        text = text.slice(0, from) + (cut.with ?? GONE) + text.slice(cut.to ?? cut);
    }
    return { text: tidy(text), blocks: removed, labels: bare };
}

// ---- Export only what is cited ----
// texts: .bib contents. Keeps @string and @preamble, and the parents named by crossref.
function exportCited(texts, keys) {
    const entries = new Map(); // BibTeX ignores case in keys; the first of a repeated key wins
    for (const e of texts.flatMap(splitEntries)) {
        if (!entries.has(e.key.toLowerCase())) entries.set(e.key.toLowerCase(), e);
    }
    const wanted = new Set(keys.includes('*') ? entries.keys() : keys.map(k => k.toLowerCase()));
    const missing = keys.filter(k => k !== '*' && !entries.has(k.toLowerCase()));
    const parents = new Set();
    for (const key of wanted) { // a Set also visits what is added while looping
        const parent = field(entries.get(key)?.raw || '', 'crossref').toLowerCase();
        if (parent) { wanted.add(parent); parents.add(parent); }
    }
    const chosen = [...entries].filter(([key]) => wanted.has(key));
    chosen.sort(([a], [b]) => parents.has(a) - parents.has(b)); // BibTeX wants parents last
    // ponytail: @string and @preamble are taken one per line start, up to the next closing line.
    const macros = texts.flatMap(t => t.match(/^[ \t]*@(?:string|preamble)\s*\{.*\}[ \t]*$/gmi) || []);
    return { text: [...macros, ...chosen.map(([, e]) => e.raw)].join('\n\n') + '\n', missing, count: chosen.length };
}

// ---- Cite from Zotero ----
// picked: the BibTeX of the chosen works. Which keys to cite, and what to add to the project's .bib.
function planCite(bibText, picked) {
    const keys = [], added = [];
    for (const entry of splitEntries(titleKeys(picked))) {
        const all = [...splitEntries(bibText), ...splitEntries(added.join('\n'))];
        const same = all.find(e => (entry.doi && norm(e.doi) === norm(entry.doi)) || (entry.title && norm(e.title) === norm(entry.title)));
        if (same) { keys.push(same.key); continue; }
        // The key may already name another work: never cite that one by accident.
        const taken = new Set(all.map(e => e.key.toLowerCase()));
        let key = entry.key;
        for (let i = 0; taken.has(key.toLowerCase()); i++) key = entry.key + String.fromCharCode(97 + i);
        const at = entry.raw.indexOf(entry.key, entry.raw.indexOf('{'));
        added.push(entry.raw.slice(0, at) + key + entry.raw.slice(at + entry.key.length));
        keys.push(key);
    }
    return { keys, append: added.join('\n\n') };
}

// ---- Check references ----
const VENUE = { article: ['journal', 'journaltitle'], inproceedings: ['booktitle'], conference: ['booktitle'] };

// files: [{ path, text }] (.bib) -> [{ path, line, key, message }]
function checkEntries(files) {
    const problems = [];
    const seen = { key: new Map(), DOI: new Map(), title: new Map() };
    for (const { path, text } of files) {
        for (const e of splitEntries(text)) {
            const line = text.slice(0, text.indexOf(e.raw)).split('\n').length;
            const add = message => problems.push({ path, line, key: e.key, message });
            const has = (...names) => names.some(n => field(e.raw, n));

            // BibTeX ignores case in keys.
            const ids = { key: e.key.toLowerCase(), DOI: norm(e.doi), title: norm(e.title) };
            for (const [kind, id] of Object.entries(ids)) {
                if (!id) continue;
                const first = seen[kind].get(id);
                if (first === undefined) seen[kind].set(id, e.key);
                else add(kind === 'key' ? `Duplicate key "${e.key}"` : `Same ${kind} as "${first}"`);
            }
            if (!has('author', 'editor')) add('Missing author');
            if (!has('title')) add('Missing title');
            if (!has('year', 'date')) add('Missing year');
            const venue = VENUE[e.type];
            if (venue && !has(...venue)) add(`Missing ${venue[0]}`);
            if (!resources(e).url) add('No link (DOI or URL)');
            if (has('url') && !has('urldate')) add('Has a URL but no access date (urldate)');
        }
    }
    return problems;
}

// ---- Open the PDF or link ----
function resources(entry) {
    // Zotero writes "Name:/path.pdf:application/pdf;..."; other tools just the path. ":" and ";" are escaped.
    const pdfs = field(entry.raw, 'file').split(/(?<!\\);/)
        .map(part => part.split(/(?<!\\):/).find(piece => /\.pdf$/i.test(piece.trim())))
        .filter(Boolean)
        .map(p => p.trim().replace(/\\([:;_&])/g, '$1'));
    const link = field(entry.raw, 'url').replace(/\\([_&%#])/g, '$1');
    const url = entry.doi ? `https://doi.org/${entry.doi.replace(/\\_/g, '_')}` : /^https?:\/\//i.test(link) ? link : null;
    return { pdfs, url };
}

const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// The entry already in bibText that is the same work (key, DOI or title), if any.
function findSame(bibText, entry) {
    return splitEntries(bibText).find(e => e.key === entry.key
        || (entry.doi && norm(e.doi) === norm(entry.doi))
        || (entry.title && norm(e.title) === norm(entry.title)));
}

// Where an entry sits in bibText (with the blank lines after it), or null.
function entryRange(bibText, key) {
    const entry = splitEntries(bibText).find(e => e.key === key);
    if (!entry) return null;
    const start = bibText.indexOf(entry.raw);
    let end = start + entry.raw.length;
    while (/\s/.test(bibText[end] || '')) end++;
    return [start, end];
}

// The deepest of the project folders that contains this file, or null.
function projectRootOf(file, roots) {
    return roots.filter(r => file.startsWith(r + '/') || file.startsWith(r + '\\')).sort((a, b) => b.length - a.length)[0] || null;
}

// ---- Insert a figure, table, algorithm or listing ----
// A label made from the caption, unused in texts (all the project's .tex joined).
function labelFor(prefix, caption, texts) {
    const slug = caption.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
    const used = new Set([...texts.matchAll(/(?:\\label\{|\blabel\s*=\s*\{?)([^}\],]+)/g)].map(m => m[1].trim()));
    let label = `${prefix}:${slug}`;
    for (let n = 2; used.has(label); n++) label = `${prefix}:${slug}-${n}`;
    return label;
}

const LANGUAGES = { r: 'R', py: 'Python', java: 'Java', c: 'C', h: 'C', cpp: 'C++', sql: 'SQL', sh: 'bash', m: 'Matlab' };

// kind: fig | tab | alg | lst. file: a name inside figures/ (fig) or codes/ (lst).
// acm: ACM's class wants a \Description on every figure, and its \textwidth is the whole page, so a figure that fits one column uses \linewidth
// and a wide one (wide) spans both columns with figure*.
function block(kind, caption, label, file, acm, alt = '', wide = false) {
    const escape = s => s.replace(/(?<!\\)[%&#]/g, '\\$&'); // a bare % would comment out the rest
    const text = escape(caption);
    if (kind === 'fig') {
        const env = acm && wide ? 'figure*' : 'figure';
        const width = !acm ? '0.8\\textwidth' : wide ? '\\textwidth' : '\\linewidth';
        return `\\begin{${env}}[!htbp]\n    \\centering\n    \\includegraphics[width=${width}${alt && !acm ? `,alt={${escape(alt)}}` : ''}]{figures/${file}}\n    \\caption{${text}}\n${acm ? `    \\Description{${alt ? escape(alt) : text}}\n` : ''}    \\label{${label}}\n\\end{${env}}\n`;
    }
    if (kind === 'tab') return `\\begin{table}[!htbp]\n    \\caption{${text}}\n    \\label{${label}}\n    \\centering\n    \\begin{tabular}{lcc}\n        \\toprule\n        Item & A & B \\\\\n        \\midrule\n        1 & 0 & 0 \\\\\n        \\bottomrule\n    \\end{tabular}\n\\end{table}\n`;
    if (kind === 'alg') return `\\begin{algorithm}\n    \\caption{${text}}\\label{${label}}\n    \\KwIn{input}\n    \\KwOut{output}\n    first step\\;\n\\end{algorithm}\n`;
    const language = LANGUAGES[file.split('.').pop().toLowerCase()];
    return `\\lstinputlisting[caption={${text}},label=${label}${language ? `,language=${language}` : ''}]{codes/${file}}\n`;
}

// Which .bib the project uses: last \bibliography{a,b} name that is not an abnt option file.
function bibName(texText) {
    const m = texText.replace(/(?<!\\)%.*/g, '').match(/\\(?:bibliography|addbibresource)\{([^}]*)\}/);
    if (!m) return null;
    const name = m[1].split(',').map(s => s.trim().replace(/\.bib$/, '')).filter(n => n && !n.startsWith('abnt')).pop();
    return name ? `${name}.bib` : null;
}

module.exports = { field, tagsOf, isRead, unreadKeys, setFields, matches, removeLabel, unaccent, titleKeys, removeCites, citedKeys, exportCited, planCite, splitEntries, findSame, bibName, entryRange, parseId, formatEntry, validKey, renameRanges, checkEntries, resources, projectRootOf, labelFor, block };
