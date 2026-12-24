// Is each .bib entry a real work, with the right details? Asks Crossref, DataCite and OpenAlex.
// No vscode import; fetch is passed in. Only the DOI, arXiv ID or title of an entry is sent.
const { field, parseId, unaccent } = require('./library');

const LETTERS = { ø: 'o', ł: 'l', ß: 'ss', æ: 'ae', œ: 'oe', đ: 'd', ı: 'i' };
// Comparable text: no LaTeX, HTML, accents, case or punctuation.
const plain = s => String(s)
    .replace(/<[^>]*>/g, '').replace(/&amp;|\\&|&/g, ' and ')
    .replace(/\\(ss|ae|oe|aa|[olij])(?![a-zA-Z])\s*/g, '$1')
    .replace(/\\([a-zA-Z]+\s*|.)/g, '')
    .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[øłßæœđı]/g, c => LETTERS[c])
    .replace(/[^\p{L}\p{N}]/gu, '');

// A title may leave out the subtitle.
const sameTitle = (a, b) => {
    const [short, long] = [plain(a), plain(b)].sort((x, y) => x.length - y.length);
    return short === long || (short.length >= 25 && long.startsWith(short));
};

// Records, in one shape: { title, families: [], years: [], doi }
// Notices that Crossref (with Retraction Watch) attaches to the original work.
const NOTICES = [[/retraction|withdrawal|removal/, 'RETRACTED: do not cite it as valid work'], [/concern/, 'Has an expression of concern: read it before citing']];
const fromCrossref = w => ({
    notices: NOTICES.filter(([type]) => (w['updated-by'] || []).some(u => type.test(u.type))).map(n => n[1]),
    title: [w.title?.[0]?.replace(/^(retracted|withdrawn)( article)?:\s*/i, ''), w.subtitle?.[0]].filter(Boolean).join(': '),
    families: (w.author || []).map(a => a.family || a.name),
    years: ['published-print', 'published-online', 'issued'].map(k => w[k]?.['date-parts']?.[0]?.[0]).filter(Boolean),
    doi: w.DOI
});
const fromDataCite = a => ({
    title: a.titles?.[0]?.title,
    families: (a.creators || []).map(c => c.familyName || c.name),
    years: [a.publicationYear].filter(Boolean),
    doi: a.doi
});
const fromOpenAlex = w => ({
    title: w.title,
    // Only full names are given: take the last word as the family name.
    families: (w.authorships || []).map(a => a.author.display_name.split(' ').pop()),
    years: [w.publication_year].filter(Boolean),
    doi: w.doi?.replace('https://doi.org/', '')
});

// The JSON answer, null if the service does not have it; throws if it could not be asked.
async function get(fetch, url) {
    const res = await fetch(url, { headers: { 'User-Agent': 'tex-manager' }, signal: AbortSignal.timeout(20000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
    return res.json();
}

async function byDoi(fetch, doi) {
    const id = encodeURIComponent(doi);
    const found = await get(fetch, `https://api.crossref.org/works/${id}`);
    if (found) return fromCrossref(found.message);
    const data = await get(fetch, `https://api.datacite.org/dois/${id}`);
    return data && fromDataCite(data.data.attributes);
}

async function byTitle(fetch, title) {
    const q = encodeURIComponent(title.replace(/\\[a-zA-Z]+|[\\{}]/g, ''));
    const match = records => records.find(r => r.title && sameTitle(r.title, title));
    const crossref = await get(fetch, `https://api.crossref.org/works?query.bibliographic=${q}&rows=5`);
    return match((crossref?.message.items || []).map(fromCrossref))
        // OpenAlex covers conferences without DOIs. Its filter syntax does not take punctuation.
        || match(((await get(fetch, `https://api.openalex.org/works?per-page=5&filter=title.search:${encodeURIComponent(title.replace(/\\[a-zA-Z]+|[^\p{L}\p{N}]+/gu, ' ').trim())}`))?.results || []).map(fromOpenAlex));
}

function compare(entry, record) {
    const out = [...(record.notices || [])];
    const raw = unaccent(entry.raw);
    const title = field(raw, 'title');
    if (title && record.title && !sameTitle(title, record.title)) out.push(`Title differs; the record says "${record.title}"`);
    // ponytail: splits on " and " even inside a braced organisation name.
    const listed = field(raw, 'author').split(/\s+and\s+/).filter(Boolean);
    const others = listed.at(-1) === 'others';
    if (others) listed.pop();
    const families = record.families.filter(Boolean);
    if (listed.length && families.length) {
        const known = listed.every(name => families.some(f => plain(name).includes(plain(f))));
        if (!known || (!others && listed.length !== families.length)) out.push(`Authors differ; the record has ${families.join(', ')}`);
    }
    const year = Number(entry.year);
    if (year && record.years.length && !record.years.includes(year)) out.push(`Year is ${year}; the record says ${record.years[0]}`);
    return out;
}

// Resolves to the problems found; none means the entry matches a record.
async function verifyEntry(entry, fetch) {
    let doi = entry.doi.replace(/\\_/g, '_').replace(/^(doi:\s*|https?:\/\/(dx\.)?doi\.org\/)/i, '');
    if (!doi) {
        const arxiv = parseId(field(entry.raw, 'eprint'));
        if (arxiv?.type === 'arxiv') doi = `10.48550/arXiv.${arxiv.id.replace(/v\d+$/, '')}`;
    }
    try {
        if (doi) {
            const record = await byDoi(fetch, doi);
            return record ? compare(entry, record) : [`DOI not found in Crossref or DataCite: ${doi}`];
        }
        const title = field(unaccent(entry.raw), 'title');
        if (!title) return ['Cannot be checked: no DOI and no title'];
        const record = await byTitle(fetch, title);
        if (!record) return ['Not found in Crossref or OpenAlex: confirm by hand that it exists'];
        return [...compare(entry, record), ...(record.doi ? [`No DOI here; the matching record has ${record.doi}`] : [])];
    } catch (e) {
        return [`Could not check (${e.message})`];
    }
}

module.exports = { verifyEntry };
