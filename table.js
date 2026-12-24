// The model and LaTeX of the table editor. No vscode import; the grid functions also run inside
// the webview (their source is copied there), so they only use each other.
// model: { rows: [[cell | null]], align: ['l'|'c'|'r'], header: rows above \midrule }
// cell: { text, colspan, rowspan }; null is covered by a merged cell.

const cell = (text = '') => ({ text, colspan: 1, rowspan: 1 });
const blank = (rows, columns) => ({ rows: Array.from({ length: rows }, () => Array.from({ length: columns }, () => cell())), align: Array(columns).fill('l'), header: 1 });

// Excel and Sheets paste tabs; CSV uses "," or ";" and may quote.
function parseDelimited(text) {
    const source = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    const first = source.split('\n')[0];
    const separator = source.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
    const rows = [[]];
    let value = '', quoted = false;
    for (let i = 0; i < source.length; i++) {
        const c = source[i];
        if (quoted) {
            if (c !== '"') value += c;
            else if (source[i + 1] === '"') { value += '"'; i++; }
            else quoted = false;
        } else if (c === '"' && value === '') quoted = true;
        else if (c === separator) { rows[rows.length - 1].push(value); value = ''; }
        else if (c === '\n') { rows[rows.length - 1].push(value); rows.push([]); value = ''; }
        else value += c;
    }
    rows[rows.length - 1].push(value);
    return rows;
}

// The top-left [row, column] of the cell that covers (r, c).
function anchor(model, r, c) {
    for (let i = r; i >= 0; i--) {
        for (let j = c; j >= 0; j--) {
            const x = model.rows[i][j];
            if (x && i + x.rowspan > r && j + x.colspan > c) return [i, j];
        }
    }
    return [r, c];
}

function unmerge(model, r, c) {
    const [i, j] = anchor(model, r, c);
    const x = model.rows[i][j];
    for (let a = i; a < i + x.rowspan; a++) {
        for (let b = j; b < j + x.colspan; b++) if (a !== i || b !== j) model.rows[a][b] = cell();
    }
    x.rowspan = x.colspan = 1;
    return model;
}

function merge(model, r1, c1, r2, c2) {
    let top = Math.min(r1, r2), bottom = Math.max(r1, r2), left = Math.min(c1, c2), right = Math.max(c1, c2);
    // Grow until no merged cell crosses the edge.
    for (let grown = true; grown;) {
        grown = false;
        for (let r = top; r <= bottom; r++) {
            for (let c = left; c <= right; c++) {
                const [i, j] = anchor(model, r, c);
                const x = model.rows[i][j];
                const next = [Math.min(top, i), Math.max(bottom, i + x.rowspan - 1), Math.min(left, j), Math.max(right, j + x.colspan - 1)];
                if (next[0] !== top || next[1] !== bottom || next[2] !== left || next[3] !== right) {
                    [top, bottom, left, right] = next;
                    grown = true;
                }
            }
        }
    }
    const texts = [];
    for (let r = top; r <= bottom; r++) {
        for (let c = left; c <= right; c++) {
            if (model.rows[r][c] && model.rows[r][c].text) texts.push(model.rows[r][c].text);
            model.rows[r][c] = null;
        }
    }
    model.rows[top][left] = { text: texts.join(' '), rowspan: bottom - top + 1, colspan: right - left + 1 };
    return model;
}

function addRow(model, at) {
    // Merged cells crossing the new row are split first.
    for (let c = 0; c < model.align.length && at < model.rows.length; c++) {
        if (anchor(model, at, c)[0] < at) unmerge(model, at, c);
    }
    model.rows.splice(at, 0, model.align.map(() => cell()));
    return model;
}

function addColumn(model, at) {
    for (let r = 0; r < model.rows.length && at < model.align.length; r++) {
        if (anchor(model, r, at)[1] < at) unmerge(model, r, at);
    }
    for (const row of model.rows) row.splice(at, 0, cell());
    model.align.splice(at, 0, 'l');
    return model;
}

function removeRow(model, at) {
    if (model.rows.length < 2) return model;
    for (let c = 0; c < model.align.length; c++) unmerge(model, at, c);
    model.rows.splice(at, 1);
    model.header = Math.min(model.header, model.rows.length);
    return model;
}

function removeColumn(model, at) {
    if (model.align.length < 2) return model;
    for (let r = 0; r < model.rows.length; r++) unmerge(model, r, at);
    for (const row of model.rows) row.splice(at, 1);
    model.align.splice(at, 1);
    return model;
}

// Writes a block of pasted values from (r, c), adding rows and columns as needed.
function setCells(model, r, c, values) {
    const height = r + values.length, width = c + Math.max(...values.map(v => v.length));
    while (model.rows.length < height) addRow(model, model.rows.length);
    while (model.align.length < width) addColumn(model, model.align.length);
    values.forEach((row, i) => row.forEach((value, j) => {
        unmerge(model, r + i, c + j);
        model.rows[r + i][c + j].text = value;
    }));
    return model;
}

// Cells are LaTeX. The characters that data often holds are escaped; "_" only in plain text.
function escapeCell(text) {
    const out = text.replace(/\n/g, ' ').replace(/(?<!\\)[&%#]/g, '\\$&');
    return /[\\$]/.test(text) ? out : out.replace(/_/g, '\\_');
}

function toLatex(model) {
    const lines = model.rows.map((row, r) => {
        const out = [];
        for (let c = 0; c < model.align.length;) {
            const [i, j] = anchor(model, r, c);
            const x = model.rows[i][j];
            let text = i === r ? escapeCell(x.text) : '';
            if (x.rowspan > 1 && i === r) text = `\\multirow{${x.rowspan}}{*}{${text}}`;
            out.push(x.colspan > 1 ? `\\multicolumn{${x.colspan}}{${model.align[j]}}{${text}}` : text);
            c = j + x.colspan;
        }
        return `${out.join(' & ')} \\\\`;
    });
    if (model.header > 0 && model.header < lines.length) lines.splice(model.header, 0, '\\midrule');
    return `\\begin{tabular}{${model.align.join('')}}\n\\toprule\n${lines.join('\n')}\n\\bottomrule\n\\end{tabular}`;
}

// Splits at a separator that is outside braces and not escaped.
function split(text, separator) {
    const parts = [];
    let depth = 0, last = 0;
    for (let i = 0; i < text.length; i++) {
        if (depth === 0 && text.startsWith(separator, i)) {
            parts.push(text.slice(last, i));
            i += separator.length - 1;
            last = i + 1;
        } else if (text[i] === '\\') i++;
        else if (text[i] === '{') depth++;
        else if (text[i] === '}') depth--;
    }
    parts.push(text.slice(last));
    return parts;
}

// A simple booktabs table back into the model; null if rewriting it would lose something.
function fromLatex(tabular) {
    const m = tabular.match(/^\\begin\{tabular\}\s*\{([lcr|\s]+)\}([\s\S]*)\\end\{tabular\}$/);
    if (!m || /(?<!\\)%|\\(cmidrule|cline|addlinespace|begin|rowcolor|cellcolor)|\\\\\s*[[*]/.test(m[2]) || m[1].includes('|')) return null;
    const align = m[1].replace(/\s/g, '').split('');
    let body = m[2].trim().replace(/^\\(toprule|hline)/, '').replace(/\\(bottomrule|hline)\s*$/, '');
    let header = 0;
    const rows = [], covered = new Set();
    const lines = split(body, '\\\\');
    if (!lines[lines.length - 1].trim()) lines.pop();
    for (let r = 0; r < lines.length; r++) {
        let line = lines[r].trim();
        const rule = line.match(/^\\(midrule|hline)\s*/);
        if (rule) {
            if (header || !r) return null;
            header = r;
            line = line.slice(rule[0].length);
        }
        if (/\\(toprule|midrule|bottomrule|hline)(?![a-zA-Z])/.test(line)) return null;
        const row = [];
        for (const part of split(line, '&')) {
            let text = part.trim(), colspan = 1, rowspan = 1;
            const across = text.match(/^\\multicolumn\{(\d+)\}\{[lcr]\}\{([\s\S]*)\}$/);
            if (across) { colspan = Number(across[1]); text = across[2]; }
            const down = text.match(/^\\multirow\{(\d+)\}\{\*\}\{([\s\S]*)\}$/);
            if (down) { rowspan = Number(down[1]); text = down[2]; }
            const column = row.length;
            if (covered.has(`${r},${column}`)) {
                if (text) return null;
                row.push(null);
                continue;
            }
            row.push({ text: text.replace(/\\([&%#_])/g, (all, c) => c), colspan, rowspan });
            for (let k = 1; k < colspan; k++) row.push(null);
            for (let a = r; a < r + rowspan; a++) {
                for (let b = column; b < column + colspan; b++) if (a !== r || b !== column) covered.add(`${a},${b}`);
            }
        }
        if (row.length !== align.length) return null;
        rows.push(row);
    }
    if (!rows.length || [...covered].some(k => Number(k.split(',')[0]) >= rows.length)) return null;
    const model = { rows, align, header };
    // Escapes that would not come back the same (e.g. "\_" inside math) mean: leave it alone.
    const squash = s => s.replace(/\s|\\hline|\\(top|mid|bottom)rule/g, '');
    return squash(toLatex(model)) === squash(tabular) ? model : null;
}

// The table at this offset: { start, end, text }, { unsupported } or null.
function tabularAt(source, offset) {
    const code = source.replace(/(?<!\\)%.*/g, c => ' '.repeat(c.length));
    const spans = re => [...code.matchAll(re)].map(m => ({ start: m.index, end: m.index + m[0].length, text: source.slice(m.index, m.index + m[0].length) }));
    const inside = s => s.start <= offset && offset <= s.end;
    const tabulars = spans(/\\begin\{tabular\}[\s\S]*?\\end\{tabular\}/g);
    let found = tabulars.find(inside);
    if (!found) {
        const table = spans(/\\begin\{table(\*?)\}[\s\S]*?\\end\{table\1\}/g).find(inside);
        if (!table) return null;
        const own = tabulars.filter(t => t.start >= table.start && t.end <= table.end);
        if (own.length !== 1) return { unsupported: true };
        found = own[0];
    }
    return found;
}

module.exports = { blank, cell, parseDelimited, anchor, unmerge, merge, addRow, addColumn, removeRow, removeColumn, setCells, escapeCell, toLatex, fromLatex, tabularAt };
