// Changes tags in the running Zotero app. Writing through its local API needs Zotero 10 or later.
const API = 'http://127.0.0.1:23119/api';
const SECRET = 'texManager.zoteroKey';

async function changeTags(secrets, itemKey, change) {
    const hello = await fetch(`${API}/`).catch(() => { throw new Error('could not reach Zotero. Open it and try again'); });
    const server = hello.headers.get('Zotero-Server-ID');
    if (!server) throw new Error('Zotero did not offer to save changes. Tags need Zotero 10 or later, with Settings → Advanced → "Allow other applications on this computer to communicate with Zotero" ticked');
    const headers = { 'Zotero-API-Version': '3', 'Zotero-Server-ID': server, 'Zotero-Allowed-Request': '1', 'Content-Type': 'application/json' };
    const url = `${API}/users/0/items/${itemKey}`;

    // "Always Allow" gives a key worth keeping; "Allow" gives one that works for a single write.
    const authorize = async () => {
        const res = await fetch(`${API}/local/authorize`, { method: 'POST', headers, body: JSON.stringify({ appName: 'TeX Manager' }) });
        if (!res.ok) throw new Error(res.status === 403 ? 'Zotero did not allow the change' : `Zotero answered ${res.status} to the permission request`);
        const { key, remember } = await res.json();
        if (remember) await secrets.store(SECRET, key);
        return key;
    };

    let apiKey = await secrets.get(SECRET) || await authorize();
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(res.status === 404 ? 'this reference is no longer in Zotero; sync again' : `Zotero answered ${res.status}`);
    const item = await res.json();
    const tags = change(item.data.tags.map(t => t.tag));
    // Zotero replaces the whole list, so existing tags keep their type (1 = automatic).
    const body = JSON.stringify({ tags: tags.map(tag => item.data.tags.find(t => t.tag === tag) || { tag }) });
    const patch = () => fetch(url, { method: 'PATCH', headers: { ...headers, 'Zotero-API-Key': apiKey, 'If-Unmodified-Since-Version': String(item.version) }, body });
    let saved = await patch();
    if (saved.status === 401) { // the kept key was revoked
        await secrets.delete(SECRET);
        apiKey = await authorize();
        saved = await patch();
    }
    if (!saved.ok) throw new Error(saved.status === 412 ? 'the reference changed in Zotero meanwhile; try again' : `Zotero answered ${saved.status} and did not save the tag`);
    return tags;
}

module.exports = { changeTags };
