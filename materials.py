"""本地材料预览、公开仓库摘取和 TechDigest 辅助检索。"""
import asyncio
import io
import json
import os
import re
import sqlite3
import zipfile
from pathlib import Path, PurePosixPath
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx

MAX_TEXT = 32000
MAX_FILE = 8 * 1024 * 1024
DIGEST = Path(os.getenv('WHEEL_DIGEST', ''))
CODE = {'.py', '.ts', '.tsx', '.js', '.jsx', '.go', '.rs', '.java', '.kt', '.c', '.cpp',
        '.cs', '.h', '.swift', '.vue', '.svelte', '.rb', '.scala', '.sql', '.lua', '.dart'}
DOC = {'.md', '.mdx', '.txt', '.rst', '.docx', '.pdf'}
MANIFESTS = {'pyproject.toml', 'package.json', 'requirements.txt', 'cargo.toml', 'go.mod'}
SKIP = {'node_modules', 'build', 'dist', 'vendor', '__pycache__', 'env', 'venv', 'target', 'coverage'}
SENSITIVE = re.compile(r'(?i)(^|[._-])(credentials?|secrets?|tokens?|passwords?|env|private[-_]?key)([._-]|$)')


def scrub(text):
    text = re.sub(r'(?s)-----BEGIN [^-\r\n]*PRIVATE KEY-----.*?(?:-----END [^-\r\n]*PRIVATE KEY-----|\Z)',
                  '[已隐藏私钥]', text.replace('\x00', ''))
    text = re.sub(r'(?im)^.*(?:api[-_]?key|access[-_]?token|password|authorization|secret|passwd)["\']?\s*[:=].*$',
                  '[已隐藏凭据行]', text)
    return re.sub(r'(?i)\b(?:sk-[\w-]{14,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|Bearer\s+[\w.\-]{16,})',
                  '[已隐藏密钥]', text)


def priority(path):
    parts = PurePosixPath(path.replace('\\', '/')).parts
    if not parts or any(p.startswith('.') or p.lower() in SKIP or SENSITIVE.search(p) for p in parts):
        return 100
    name = parts[-1].lower()
    suffix = PurePosixPath(name).suffix
    if name in MANIFESTS:
        return 1
    if suffix in DOC:
        return 0 if name.startswith('readme') else 3
    if suffix in CODE and '.min.' not in name and not name.endswith('.d.ts'):
        if 'test' in path.lower() or 'example' in path.lower():
            return 4
        return 2 if re.search(r'(main|app|core|runtime|index|engine|server)', name) else 5
    return 100


def public_url(url):
    if not isinstance(url, str) or len(url) > 2600 or any(c.isspace() or c == '\\' for c in url):
        return ''
    try:
        parts = urlsplit(url)
        host = parts.hostname or ''
        if (parts.scheme not in ('http', 'https') or parts.username is not None or parts.password is not None
                or not re.fullmatch(r'[\w.-]+\.[a-zA-Z]{2,}', host) or host.endswith(('.local', '.internal'))
                or parts.port not in (None, 443, 80)):
            return ''
        return url
    except ValueError:
        return ''


def canonical(url):
    u = urlsplit(url)
    host = u.hostname.lower().removeprefix('www.')
    path = u.path.rstrip('/')
    if host in ('arxiv.org', 'huggingface.co', 'export.arxiv.org'):
        paper = re.fullmatch(r'/(?:abs|pdf|html|papers)/(\d{4}\.\d+)(?:v\d+)?(?:\.pdf)?', path)
        if paper:
            return 'arxiv.org/abs/' + paper[1]
    if host == 'github.com' and path.count('/') == 2:
        path = path.lower().removesuffix('.git')
    query = [(k, v) for k, v in parse_qsl(u.query) if not k.lower().startswith(('utm_', 'gclid', 'fbclid'))]
    return urlunsplit(('', host, path, urlencode(sorted(query)), ''))


def text_of(filename, data):
    suffix = Path(filename).suffix.lower()
    if suffix == '.pdf':
        from pypdf import PdfReader
        with PdfReader(io.BytesIO(data)) as doc:
            if doc.is_encrypted and not doc.decrypt(''):
                raise ValueError('加密文档')
            pages = []
            for no in range(min(100, len(doc.pages))):
                text = (doc.pages[no].extract_text() or '').strip()
                if text:
                    pages.append(f'[第 {no+1} 页] {text}')
                if sum(map(len, pages)) > MAX_TEXT:
                    break
            if pages and no + 1 < len(doc.pages):
                pages.append('…（仅提取前面部分页面）')
            return '\n'.join(pages)
    if suffix == '.docx':
        from docx import Document
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if sum(f.file_size for f in z.infolist()) > 45_000_000:
                raise ValueError('文件过大')
        doc = Document(io.BytesIO(data))
        rows = [p.text for p in doc.paragraphs]
        for table in doc.tables:
            rows.extend(' | '.join(c.text for c in row.cells) for row in table.rows)
        return '\n'.join(rows)
    for enc in ('utf-8-sig', 'gb18030'):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise ValueError('无法识别文本')


def pack(files, total):
    """优先保留说明、入口、实现和测试的不同证据，正文总长始终可预览。"""
    chunks = []
    missing = []
    for path, data in files:
        try:
            if len(data) > MAX_FILE:
                raise ValueError('文件过大')
            s = scrub(text_of(path, data)).strip()
            if s:
                chunks.append((path, s))
            else:
                missing.append(path)
        except Exception:
            missing.append(path)
    if not chunks:
        raise ValueError('没有读到可用文本。请选择 README、源码或带文字层的文档。')
    chunks.sort(key=lambda pair: (priority(pair[0]), len(pair[0])))
    headers = [f'--- {path[:160]} ---\n' for path, _ in chunks]
    quota = MAX_TEXT - sum(len(s) + 6 for s in headers)
    weights = [2 if priority(path) in (0, 2) else 1 for path, _ in chunks]
    sizes = [0] * len(chunks)
    while quota > 0 and sum(weights):
        step = max(1, quota // sum(weights))
        for i, (_, s) in enumerate(chunks):
            add = min(quota, step * weights[i], len(s) - sizes[i])
            sizes[i] += add
            quota -= add
            if sizes[i] == len(s):
                weights[i] = 0
    preview = []
    for header, (_, s), size in zip(headers, chunks, sizes):
        preview.append(header + s[:size] + ('\n…' if len(s) > size else ''))
    return {'body': '\n\n'.join(preview), 'included': len(chunks), 'total': total,
            'clipped': sum(len(c[1]) > n for c, n in zip(chunks, sizes)), 'skipped': missing[:4]}


async def github_materials(url):
    match = re.fullmatch(r'(?:https://github\.com/)?([\w.-]+)/([\w.-]+?)(?:\.git)?/?', url.strip(), re.ASCII)
    if not match or any(p.startswith('.') for p in match.groups()):
        raise ValueError('请填写公开仓库首页，如 https://github.com/pallets/markupsafe')
    owner, repo = match.groups()
    root = f'https://api.github.com/repos/{owner}/{repo}'
    async with httpx.AsyncClient(timeout=18, follow_redirects=False) as client:
        meta = await client.get(root)
        meta.raise_for_status()
        branch = meta.json()['default_branch']
        tree = await client.get(f'{root}/git/trees/{branch}', params={'recursive': '1'})
        tree.raise_for_status()
        payload = tree.json()
        paths = [f['path'] for f in payload['tree'] if f['type'] == 'blob' and f.get('mode') != '120000'
                 and f.get('size', 0) < 480000 and priority(f['path']) < 100
                 and PurePosixPath(f['path']).suffix.lower() not in ('.pdf', '.docx')]
        paths.sort(key=lambda path: (priority(path), path.count('/'), len(path)))
        sem = asyncio.Semaphore(4)

        async def download(path):
            from urllib.parse import quote
            link = f'https://raw.githubusercontent.com/{owner}/{repo}/{quote(branch)}/{quote(path)}'
            async with sem:
                try:
                    res = await client.get(link)
                    if res.status_code == 200:
                        return path, res.content
                except httpx.HTTPError:
                    pass
                return path, b''

        files = await asyncio.gather(*(download(path) for path in paths[:16]))
        return {**pack(files, len(paths)), 'name': repo, 'partial_tree': payload.get('truncated', False)}


def digest(terms=None):
    """仅读 TechDigest 的公开资料索引，避免用其 AI 总结作为原文。"""
    if not DIGEST.is_file():
        return {'total': 0, 'hits': []}
    try:
        # A checkpointed WAL database on a read-only drive cannot create -shm files.
        query = '?mode=ro' if Path(str(DIGEST) + '-wal').exists() else '?mode=ro&immutable=1'
        conn = sqlite3.connect(DIGEST.resolve().as_uri() + query, uri=True, timeout=2)
        try:
            total, last = conn.execute('SELECT count(distinct key),max(stamp) FROM entries').fetchone()
            info = {'total': total, 'last': (last or '')[:10], 'hits': []}
            if not terms:
                return info
            words = list(dict.fromkeys(s.strip().casefold() for s in terms if 2 <= len(s.strip()) <= 85))[:16]
            if not words:
                return info
            matches = {}
            for key, payload, stamp in conn.execute('SELECT key,payload,stamp FROM entries ORDER BY stamp DESC'):
                if key in matches:
                    continue
                p = json.loads(payload)
                title = p.get('title', '')
                desc = p.get('description') or ''
                if not public_url(p.get('url')):
                    continue
                original = (title + ' ' + desc).casefold()
                tags = [w for w in words if w in original]
                if not tags:
                    continue
                score = sum(1 + 2 * (w in title.casefold()) for w in tags)
                matches[key] = dict(title=title, url=p['url'], date=p.get('published_date') or stamp[:10],
                                    tags=tags, snippet=desc[:430], score=score, source=p['source'])
            info['hits'] = sorted(matches.values(), key=lambda h: (h['score'], h['date']), reverse=True)[:14]
            return info
        finally:
            conn.close()
    except (sqlite3.Error, OSError, ValueError):
        return {'total': 0, 'hits': [], 'warning': '读取本地索引失败，请检查 TechDigest 数据库。'}
