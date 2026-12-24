// "Databases" view: academic search sites. {q} is the search text; no search = the site can't take it in the URL.
const vscode = require('vscode');

const GROUPS = {
    'Computer science': [
        ['ACM Digital Library', 'https://dl.acm.org/search/advanced', 'https://dl.acm.org/action/doSearch?AllField={q}'],
        ['IEEE Xplore', 'https://ieeexplore.ieee.org/search/advanced', 'https://ieeexplore.ieee.org/search/searchresult.jsp?queryText={q}'],
        ['DBLP', 'https://dblp.org/', 'https://dblp.org/search?q={q}'],
        ['SpringerLink', 'https://link.springer.com/', 'https://link.springer.com/search?query={q}'],
        ['SBC OpenLib (SOL)', 'https://sol.sbc.org.br/']
    ],
    'General': [
        ['Google Scholar', 'https://scholar.google.com/', 'https://scholar.google.com/scholar?q={q}'],
        ['Scopus', 'https://www.scopus.com/pages/home#basic'],
        ['Web of Science', 'https://www.webofscience.com/'],
        ['ScienceDirect', 'https://www.sciencedirect.com/search', 'https://www.sciencedirect.com/search?qs={q}'],
        ['PubMed', 'https://pubmed.ncbi.nlm.nih.gov/', 'https://pubmed.ncbi.nlm.nih.gov/?term={q}']
    ],
    'Free full text': [
        ['arXiv', 'https://arxiv.org/', 'https://arxiv.org/search/?searchtype=all&query={q}'],
        ['CAPES Periódicos', 'https://www.periodicos.capes.gov.br/'],
        ['Unpaywall', 'https://unpaywall.org/']
    ],
    // [name, url, search url or null, what it is for]
    'Discovery & citation mapping': [
        ['ResearchRabbit', 'https://www.researchrabbit.ai/', null, 'Citation graphs from seed papers, backward and forward snowballing'],
        ['Litmaps', 'https://www.litmaps.com/', null, 'Citation map over time from seed papers, with alerts'],
        ['Connected Papers', 'https://www.connectedpapers.com/', null, 'Graph of closely related papers from one paper'],
        ['Inciteful', 'https://inciteful.xyz/', null, 'Upload BibTeX to find missing and bridge papers'],
        ['Semantic Scholar', 'https://www.semanticscholar.org/', 'https://www.semanticscholar.org/search?q={q}', 'AI summaries and influential citations'],
        ['OpenAlex', 'https://openalex.org/', null, 'Open index for scriptable, reproducible queries']
    ],
    'Screening & SLR management': [
        ['Rayyan', 'https://www.rayyan.ai/', null, 'Blind title and abstract screening, deduplication'],
        ['Parsifal', 'https://parsif.al/', null, 'Software engineering SLRs (Kitchenham): protocol to extraction'],
        ['ASReview', 'https://asreview.nl/', null, 'Open-source, local screening with active learning'],
        ['Covidence', 'https://www.covidence.org/', null, 'PRISMA reviews; paid or institutional']
    ],
    'AI reading & data extraction': [
        ['Elicit', 'https://elicit.com/', null, 'Extract methods, datasets and metrics from PDFs into a table'],
        ['SciSpace', 'https://scispace.com/', null, 'Ask questions about tables, formulas and methods'],
        ['LeapSpace', 'https://www.elsevier.com/products/leapspace', null, "Elsevier's AI research workspace"]
    ]
};

// A string, not a Uri: Uri.parse would decode %26 and cut the search text in two.
const openUrl = url => vscode.env.openExternal(url);

async function search(node) {
    const q = await vscode.window.showInputBox({ prompt: `Search ${node.label}` });
    if (q) await openUrl(node.searchUrl.replace('{q}', encodeURIComponent(q)));
}

function register(context) {
    const state = vscode.TreeItemCollapsibleState;
    const roots = Object.entries(GROUPS).map(([group, sites], i) => Object.assign(new vscode.TreeItem(group, i < 3 ? state.Expanded : state.Collapsed), {
        children: sites.map(([name, url, searchUrl, note]) => Object.assign(new vscode.TreeItem(name), {
            iconPath: new vscode.ThemeIcon('link-external'),
            command: { command: 'texManager.openLink', title: 'Open', arguments: [url] },
            contextValue: searchUrl ? 'searchableSite' : 'site',
            searchUrl,
            description: note,
            tooltip: note ? `${name}: ${note}` : url
        }))
    }));
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider('texManager.databases', { getTreeItem: n => n, getChildren: n => n ? n.children : roots }),
        vscode.commands.registerCommand('texManager.openLink', openUrl),
        vscode.commands.registerCommand('texManager.searchSite', n => n && search(n))
    );
}

module.exports = { register };
