// Pure parser (no vscode import) so it can be tested with plain node.
const GROUPS = ['Citations', 'Figures', 'Tables', 'Algorithms', 'Codes', 'Chapters & sections', 'Equations', 'Other labels'];
const PREFIX = { fig: 'Figures', tab: 'Tables', alg: 'Algorithms', lst: 'Codes', cha: 'Chapters & sections', sec: 'Chapters & sections', eq: 'Equations' };

const { splitEntries, resources, citedKeys } = require('./library');

// Lists LaTeX generates, by file extension.
const LISTS = { toc: 'Table of contents', lof: 'List of figures', lot: 'List of tables', loa: 'List of algorithms', lol: 'List of codes', bbl: 'Reference list (Bibliography)' };

// files: [{ path, text }] -> [{ group, key, title, defs: [loc], uses: [loc] }], loc = { path, line, text }
function parse(files) {
    const items = new Map();
    const item = (group, key) => {
        const id = `${group}\0${key}`;
        if (!items.has(id)) items.set(id, { group, key, title: '', defs: [], uses: [] });
        return items.get(id);
    };
    const label = key => item(PREFIX[key.split(':')[0]] || 'Other labels', key);

    const listed = []; // citation key -> entry in the generated .bbl
    const anchors = new Map(); // label -> hyperref anchor (.aux)
    const entries = new Map(); // hyperref anchor -> line in .toc/.lof/.lot/.loa/.lol

    for (const { path, text } of files) {
        const lines = text.split('\n');
        const at = (src, index) => {
            const line = src.slice(0, index).split('\n').length;
            return { path, line, text: lines[line - 1].trim() };
        };

        if (path.endsWith('.aux')) {
            // \newlabel{key}{{number}{page}{title}{anchor}{}}
            for (const m of text.matchAll(/^\\newlabel\{([^}]+)\}.*\{([^{}]+)\}\{[^{}]*\}\}\r?$/gm)) anchors.set(m[1], m[2]);
            continue;
        }

        if (/\.(toc|lof|lot|loa|lol)$/.test(path)) {
            for (const m of text.matchAll(/^\\contentsline .*\{([^{}]+)\}%?\r?$/gm)) entries.set(m[1], at(text, m.index));
            continue;
        }

        if (path.endsWith('.bbl')) {
            for (const m of text.matchAll(/\\bibitem(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
                const loc = at(text, m.index + m[0].length);
                loc.line += 2; // the entry's printed text, which SyncTeX can locate
                listed.push([m[1], loc]);
            }
            continue;
        }

        if (path.endsWith('.bib')) {
            for (const e of splitEntries(text)) item('Citations', e.key).noLink = !resources(e).url;
            for (const m of text.matchAll(/@(\w+)\s*\{\s*([^,\s}]+)\s*,/g)) {
                if (/^(comment|string|preamble|abnt-options)$/i.test(m[1])) continue;
                const it = item('Citations', m[2]);
                it.defs.push(at(text, m.index));
                const entry = text.slice(m.index).split(/\n@/)[0];
                const title = entry.match(/\btitle\s*=\s*[{"](.*)[}"]\s*,?\s*$/im);
                it.title = title ? title[1].replace(/[{}]/g, '') : '';
            }
            continue;
        }

        // Drop comments but keep line breaks, so line numbers stay right.
        const code = text.replace(/(?<!\\)%.*/g, '');
        const each = (re, fn) => {
            for (const m of code.matchAll(re)) {
                const loc = at(code, m.index);
                for (const key of m[1].split(',').map(k => k.trim())) {
                    if (key && key !== '*' && !key.includes('#')) fn(key, loc);
                }
            }
        };
        // A figure needs words for readers who cannot see it: \Description (ACM) or the image's alt key.
        for (const m of code.matchAll(/\\begin\{figure(\*?)\}[\s\S]*?\\end\{figure\1\}/g)) {
            if (/\\Description\s*(\[[^\]]*\])?\{(?!\s*\})|[[,]\s*alt\s*=\s*(?!\{\s*\})[^\s,\]]/.test(m[0])) continue;
            for (const l of m[0].matchAll(/\\label\{([^}]*)\}/g)) label(l[1]).noAlt = true;
        }
        each(/\\[a-zA-Z]*[cC]ite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{([^}]*)\}/g, (k, loc) => item('Citations', k).uses.push(loc));
        each(/\\(?:eq|auto|page|name|c|C|v)?ref\*?\{([^}]*)\}/g, (k, loc) => label(k).uses.push(loc));
        each(/\\label\{([^}]*)\}/g, (k, loc) => label(k).defs.push(loc));
        // label=lst:x inside listing options
        each(/[[,]\s*label\s*=\s*\{?([A-Za-z][\w:.-]*)/g, (k, loc) => label(k).defs.push(loc));
    }

    for (const [key, loc] of listed) {
        const it = items.get(`Citations\0${key}`);
        if (it) it.listed = loc;
    }

    for (const it of items.values()) {
        const entry = it.group !== 'Citations' && entries.get(anchors.get(it.key));
        if (entry) it.listed = entry;
    }

    return [...items.values()].sort((a, b) =>
        GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.key.localeCompare(b.key));
}

// The text of the {...} that starts at open, one level of command and braces stripped.
function braced(text, open) {
    let depth = 0, i = open;
    for (; i < text.length; i++) {
        if (text[i] === '{') depth++;
        else if (text[i] === '}' && --depth === 0) break;
    }
    return text.slice(open + 1, i).replace(/\\texorpdfstring\{((?:[^{}]|\{[^{}]*\})*)\}\{[^{}]*\}/g, '$1')
        .replace(/\\label\{[^}]*\}/g, '').replace(/\\([%&#_$])/g, '$1').replace(/\\[a-zA-Z]+\*?|[{}]/g, '').replace(/~|\s+/g, ' ').trim();
}

const LEVELS = ['chapter', 'section', 'subsection', 'subsubsection'];
const FLOATS = { figure: 'figure', table: 'table', algorithm: 'algorithm', lstlisting: 'listing', lstinputlisting: 'listing' };

// The document as it reads, following \input from the main file.
// -> [{ label, kind, path, line, children }]: headings hold their subheadings, figures and tables.
function outline(files, main) {
    const byPath = new Map(files.map(f => [f.path.replace(/\\/g, '/'), f.text]));
    const start = main.replace(/\\/g, '/');
    const root = start.slice(0, start.lastIndexOf('/') + 1);
    const top = [], cites = [], open = []; // open: the headings we are inside
    const add = node => (open.length ? open[open.length - 1].children : top).push(node);
    const walk = (file, seen) => {
        const code = byPath.get(file).replace(/(?<!\\)%.*/g, '');
        const token = /\\(chapter|(?:sub){0,2}section)\*?\s*(?:\[[^\]]*\])?\s*(?=\{)|\\(?:input|include)\{([^}]+)\}|\\begin\{(figure|table|algorithm|lstlisting)(\*?)\}|\\(lstinputlisting)\b|\\(bibliography|printbibliography)\b|\\[a-zA-Z]*[cC]ite[a-zA-Z]*\*?(?:\s*\[[^\]]*\])*\s*\{[^}]*\}/g;
        let m;
        while ((m = token.exec(code)) !== null) {
            const [all, heading, input, env, star, listing, bibliography] = m;
            const at = { path: file, line: code.slice(0, m.index).split('\n').length, children: [] };
            if (bibliography) {
                open.length = 0;
                top.push({ label: 'References', kind: 'references', ...at, children: references(cites) });
                continue;
            }
            if (!heading && !input && !env && !listing) { // a \cite
                for (const key of citedKeys(all)) if (!cites.some(c => c.key === key)) cites.push({ key, at });
                continue;
            }
            if (input) {
                const next = root + input.trim().replace(/(\.tex)?$/, '.tex');
                if (byPath.has(next) && !seen.includes(next)) walk(next, [...seen, next]);
                continue;
            }
            if (heading) {
                const level = LEVELS.indexOf(heading);
                while (open.length && LEVELS.indexOf(open[open.length - 1].kind) >= level) open.pop();
                const node = { label: braced(code, m.index + all.length), kind: heading, ...at };
                add(node);
                open.push(node);
                continue;
            }
            // A float: its caption, else its label, is what names it.
            const close = env ? code.indexOf(`\\end{${env}${star}}`, m.index) : code.indexOf('\n', m.index);
            const body = code.slice(m.index, close < 0 ? code.length : close);
            const caption = body.match(/\\caption\*?\s*(?:\[[^\]]*\])?\s*(?=\{)|\bcaption\s*=\s*(?=\{)/);
            const label = body.match(/\\label\{([^}]*)\}|\blabel\s*=\s*\{?([\w:.-]+)/);
            const kind = FLOATS[env || listing];
            add({ label: (caption && braced(body, caption.index + caption[0].length)) || (label && (label[1] || label[2])) || kind, kind, ...at });
            if (env === 'lstlisting') token.lastIndex = m.index + body.length; // code, not LaTeX
        }
    };
    // What the list will hold: the cited works, each leading to its .bib entry.
    const references = cites => {
        const entries = new Map();
        for (const f of files.filter(f => f.path.endsWith('.bib'))) {
            for (const e of splitEntries(f.text)) {
                const line = f.text.slice(0, f.text.indexOf(e.raw)).split('\n').length;
                entries.set(e.key, { label: e.title || e.key, kind: 'reference', path: f.path, line, children: [] });
            }
        }
        const keys = cites.some(c => c.key === '*') ? [...entries.keys()].map(key => ({ key })) : cites;
        return keys.map(c => entries.get(c.key) || { label: `${c.key} (not in the .bib)`, kind: 'reference', ...c.at });
    };
    if (byPath.has(start)) walk(start, [start]);
    return top;
}

function status(it) {
    if (!it.defs.length) return it.group === 'Citations' ? 'missing from .bib' : 'label not defined';
    if (it.defs.length > 1) return 'defined more than once';
    return it.uses.length ? `${it.uses.length} use(s)` : 'unused';
}

module.exports = { outline, parse, status, LISTS };
