"""单机、单进程。运行 python server.py 打开轮迹。"""
import asyncio
import json
import os
import secrets
import sqlite3
import threading
import webbrowser
from contextlib import asynccontextmanager, closing, suppress
from datetime import datetime, timedelta
from pathlib import Path

import httpx
import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / '.env', interpolate=False)
from materials import MAX_FILE, MAX_TEXT, canonical, digest, github_materials, pack, priority, public_url, scrub
from research import API, STAGE_ROLES, Research, ResearchError, default_routes, evidence_key, model_info

DB = ROOT / '.local' / 'wheel.sqlite3'
PORT = int(os.getenv('WHEEL_PORT', '8741'))
examples = json.loads((ROOT / 'examples.json').read_text(encoding='utf-8'))


def now():
    return datetime.now().isoformat(timespec='seconds')


def connect():
    db = sqlite3.connect(DB, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    return db


def index_discoveries(db, report, result):
    """Index public search results only. A page counts once per report."""
    if not isinstance(result, dict) or result.get('demo'):
        return

    def pages(field):
        rows = result.get(field) or []
        return {canonical(row['url']): row for row in rows
                if isinstance(row, dict) and public_url(row.get('url'))}

    findings = pages('findings')
    candidates = pages('candidates')
    entries = []
    for source, page in (findings | candidates).items():
        finding = findings.get(source, {})
        entries.append((report, source, page['url'], page.get('title') or page['url'],
                        page.get('snippet') or finding.get('quote', ''), page.get('date', ''),
                        page.get('channel', ''), source in findings))
    db.executemany('''INSERT INTO discoveries(report,source,url,title,snippet,date,channel,verified)
                      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(report,source) DO NOTHING''', entries)


def init_db():
    DB.parent.mkdir(exist_ok=True, parents=True)
    with closing(connect()) as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS projects(
            id TEXT PRIMARY KEY, name TEXT, body TEXT, focus TEXT, width INTEGER,
            local INTEGER, watch INTEGER DEFAULT 0, last_attempt TEXT, last_success TEXT DEFAULT '',
            error TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS reports(
            id INTEGER PRIMARY KEY, project TEXT REFERENCES projects(id) ON DELETE CASCADE,
            stamp TEXT, payload TEXT, unread INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS seen(
            project TEXT REFERENCES projects(id) ON DELETE CASCADE, fingerprint TEXT,
            PRIMARY KEY(project, fingerprint));
        CREATE TABLE IF NOT EXISTS discoveries(
            report INTEGER REFERENCES reports(id) ON DELETE CASCADE, source TEXT,
            url TEXT, title TEXT, snippet TEXT, date TEXT, channel TEXT, verified INTEGER,
            PRIMARY KEY(report, source));
        CREATE INDEX IF NOT EXISTS discovery_sources ON discoveries(source, report, verified);
        ''')
        columns = {c['name'] for c in db.execute('PRAGMA table_info(projects)')}
        if 'depth' not in columns:
            db.execute('ALTER TABLE projects ADD COLUMN depth INTEGER NOT NULL DEFAULT 10')
        db.execute("UPDATE projects SET error='上次检查中断，可重新开始。' WHERE error='进行中'")
        if db.execute('PRAGMA user_version').fetchone()[0] < 1:
            for row in db.execute('SELECT id,payload FROM reports'):
                try:
                    result = json.loads(row['payload'])
                except (TypeError, json.JSONDecodeError):
                    continue
                index_discoveries(db, row['id'], result)
            db.execute('PRAGMA user_version=1')
        db.commit()


def save_report(pid, result, automatic):
    with closing(connect()) as db, db:
        new = 0
        for finding in result['findings']:
            added = db.execute('INSERT OR IGNORE INTO seen VALUES (?,?)', (pid, evidence_key(finding)))
            finding['new'] = bool(added.rowcount)
            new += added.rowcount
        result['automatic'] = automatic
        result['new_count'] = new
        last = '' if result.get('partial') else result['stamp']
        db.execute('''UPDATE projects SET last_success=coalesce(nullif(?,''),last_success),
            error=? WHERE id=?''',
                   (last, '上轮覆盖不全，查看检索记录' if not last else '', pid))
        cursor = db.execute('INSERT INTO reports(project,stamp,payload,unread) VALUES (?,?,?,?)',
                            (pid, result['stamp'], json.dumps(result, ensure_ascii=False), new if automatic else 0))
        index_discoveries(db, cursor.lastrowid, result)
        return cursor.lastrowid


def project(pid):
    with closing(connect()) as db:
        row = db.execute('SELECT * FROM projects WHERE id=?', (pid,)).fetchone()
        if not row:
            raise HTTPException(404, '该项目已移除。')
        return dict(row)


class Draft(BaseModel):
    name: str = Field(default='', max_length=96)
    body: str = Field(min_length=8, max_length=MAX_TEXT)
    focus: str = Field(default='', max_length=420)
    width: int = Field(default=8, ge=4, le=64)
    depth: int = Field(default=10, ge=1, le=60)
    local: bool = False
    id: str = Field(default='', max_length=45)


class Repo(BaseModel):
    url: str = Field(min_length=3, max_length=300)


class TempKey(BaseModel):
    key: str = Field(max_length=800)


class ModelChoice(BaseModel):
    model: str = Field(min_length=1, max_length=160)
    custom: bool = False


class ModelSettings(BaseModel):
    stages: dict[str, ModelChoice]
    base: str = Field(default='', max_length=512)
    key: str = Field(default='', max_length=800)
    custom_key: str = Field(default='', max_length=800)


class Toggle(BaseModel):
    enabled: bool


key_override = ''
route_override = None
custom_override = None
active = None
progress = {'state': 'idle'}


def api_key():
    return key_override or os.environ.get('DEEPSEEK_API_KEY', '').strip()


def custom_base():
    if custom_override is not None:
        return custom_override[0]
    base = model_info()['base']
    return '' if base == API else base


def custom_key():
    if custom_override is not None:
        return custom_override[1]
    return os.environ.get('WHEEL_PRO_KEY', '').strip() if custom_base() else ''


def routes():
    return route_override or default_routes()


def model_settings():
    selected = routes()
    needs_custom = any(choice['base'] != API for choice in selected.values())
    return {
        'ready': bool(api_key() and (not needs_custom or custom_key())),
        'temporary': bool(key_override), 'has_key': bool(api_key()),
        'custom_ready': bool(custom_key()), 'overridden': route_override is not None,
        'custom_base': custom_base(), 'routes': selected, 'defaults': default_routes(),
        'models': {'pro': selected['plan']['model'], 'fast': selected['query']['model'],
                   'host': httpx.URL(selected['plan']['base']).host},
    }


def busy():
    return active is not None and not active.done()


def check_config():
    if not api_key():
        raise HTTPException(400, '请先在模型设置填写 DeepSeek API Key。')
    if any(r['base'] != API for r in routes().values()) and not custom_key():
        raise HTTPException(400, '请为自定义接口填写独立密钥。')


async def execute(data, automatic):
    pid = data['id']

    def notify(message, percent, **detail):
        progress.update(message=message, percent=percent, **detail)

    engine = Research(api_key(), notify, routes=routes(), custom_key=custom_key())
    progress['calls'] = engine.calls
    try:
        limit = 1800 if data['width'] > 12 or data['depth'] > 10 else 750
        result = await asyncio.wait_for(engine.run(data), timeout=limit)
        report_id = save_report(pid, result, automatic)
        progress.update(state='done', report=report_id, new_count=result['new_count'], percent=100)
        return
    except asyncio.CancelledError:
        message = '检查已停止。已发出的请求可能仍按服务商规则计费。'
    except ResearchError as err:
        message = str(err)
    except asyncio.TimeoutError:
        message = f'本次检查超过 {limit / 60:g} 分钟，已停止。'
    except Exception as err:
        message = f'本次检查未完成（{type(err).__name__}），请检查模型配置和可用磁盘空间。'
    progress.update(state='failed', message=message)
    with closing(connect()) as db, db:
        db.execute('UPDATE projects SET error=? WHERE id=?', (message, pid))


def start(data, automatic=False):
    global active, progress
    pid = data['id']
    with closing(connect()) as db, db:
        db.execute("UPDATE projects SET last_attempt=?,error='进行中' WHERE id=?", (now(), pid))
    progress = dict(state='running', project=pid, name=data['name'], automatic=automatic,
                    percent=3, message='准备项目资料', run=secrets.token_hex(8))
    active = asyncio.create_task(execute(data, automatic))
    return progress


def check_due():
    if busy() or not model_settings()['ready']:
        return
    due = (datetime.now() - timedelta(hours=24)).isoformat()
    with closing(connect()) as db:
        row = db.execute('''SELECT * FROM projects WHERE watch=1 AND last_attempt<=?
                            ORDER BY last_attempt LIMIT 1''', (due,)).fetchone()
    if row:
        start(dict(row), True)


async def daily():
    while True:
        await asyncio.sleep(30)
        check_due()


@asynccontextmanager
async def lifespan(app):
    init_db()
    timer = asyncio.create_task(daily())
    try:
        yield
    finally:
        timer.cancel()
        with suppress(asyncio.CancelledError):
            await timer
        if busy():
            active.cancel()
            with suppress(asyncio.CancelledError):
                await active


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=['localhost', '127.0.0.1'])


@app.middleware('http')
async def local_only(request: Request, call_next):
    headers = request.headers
    origin = headers.get('origin')
    if (origin and origin != 'http://' + headers.get('host', '')) or (
            request.method != 'GET' and headers.get('x-wheel') != 'local'):
        return JSONResponse({'detail': '只允许本机页面访问。'}, 403)
    if int(headers.get('content-length', 0)) > 26_000_000:
        return JSONResponse({'detail': '单次导入请控制在 24 MB 以内。'}, 413)
    response = await call_next(request)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['Content-Security-Policy'] = ("default-src 'self'; img-src 'self' data:; "
        "style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
    return response


@app.get('/')
async def index():
    return FileResponse(ROOT / 'web/index.html')


@app.get('/api/config')
def config():
    return {**model_settings(), 'digest': digest(), 'examples': examples}


def validate_key(value):
    key = value.strip()
    if key and (not key.isascii() or not key.isprintable() or ' ' in key):
        raise HTTPException(400, '密钥格式异常，请检查是否有多余字符。')
    return key


@app.post('/api/key')
async def set_key(data: TempKey):
    global key_override
    if busy():
        raise HTTPException(409, '检查期间请保留当前密钥。')
    key_override = validate_key(data.key)
    return model_settings()


@app.post('/api/settings')
async def configure(data: ModelSettings):
    global key_override, route_override, custom_override
    if busy():
        raise HTTPException(409, '请等待当前检查完成后再切换模型。')
    if data.stages.keys() != STAGE_ROLES.keys():
        raise HTTPException(400, '请为四个步骤各选一个模型。')
    base = data.base.strip().rstrip('/')
    if base:
        try:
            parsed = httpx.URL(base)
        except httpx.InvalidURL as err:
            raise HTTPException(400, '请检查自定义接口地址。') from err
        local = parsed.scheme == 'http' and parsed.host in ('localhost', '127.0.0.1', '::1')
        if (not parsed.host or parsed.userinfo or parsed.query or parsed.fragment
                or (parsed.scheme != 'https' and not local) or base == API):
            raise HTTPException(400, '请填写独立的 HTTPS 或本机接口地址，去掉凭据和查询参数。')
    selected = {}
    for stage, choice in data.stages.items():
        name = choice.model.strip()
        if not name or not name.isprintable() or scrub(name) != name:
            raise HTTPException(400, '请填写有效的模型名称。')
        if choice.custom and not base:
            raise HTTPException(400, '请填写自定义接口地址。')
        selected[stage] = {'model': name, 'base': base if choice.custom else API}

    # A change of host or path must never transfer a previous provider's key.
    independent = validate_key(data.custom_key)
    if not independent and base and base == custom_base():
        independent = custom_key()
    if any(choice.custom for choice in data.stages.values()) and not independent:
        raise HTTPException(400, '使用新接口时，请输入该接口的独立密钥。')
    key_override = validate_key(data.key) or key_override
    route_override = selected
    custom_override = (base, independent if base else '')
    return model_settings()


@app.delete('/api/settings')
async def reset_settings():
    global key_override, route_override, custom_override
    if busy():
        raise HTTPException(409, '请等待当前检查完成后再重置。')
    key_override = ''
    route_override = custom_override = None
    return model_settings()


@app.post('/api/import')
async def import_files(files: list[UploadFile] = File(...)):
    if len(files) > 20:
        raise HTTPException(400, '每次最多 20 份材料。')
    inputs = []
    for file in files:
        path = file.filename or ''
        if priority(path) < 100:
            inputs.append((path.replace('\\', '/'), await file.read(MAX_FILE + 1)))
    try:
        return await asyncio.to_thread(pack, inputs, len(files))
    except ValueError as err:
        raise HTTPException(400, str(err)) from err


@app.post('/api/github')
async def github(data: Repo):
    try:
        return await github_materials(data.url)
    except httpx.HTTPStatusError as err:
        raise HTTPException(400, f'GitHub 返回 {err.response.status_code}，请检查公开仓库地址或改用本地目录。') from err
    except httpx.HTTPError as err:
        raise HTTPException(502, '连接 GitHub 失败，可下载后导入本地目录。') from err
    except (KeyError, ValueError) as err:
        raise HTTPException(400, '请输入可访问的公开仓库首页，或改用本地目录。') from err


@app.post('/api/start')
async def begin(draft: Draft):
    if busy():
        raise HTTPException(409, '已有检查进行中，稍后再试。')
    check_config()
    data = draft.model_dump()
    for field in ('body', 'name', 'focus'):
        data[field] = scrub(data[field]).strip()
    if len(data['body']) < 8:
        raise HTTPException(400, '请提供更具体的项目描述。')
    data['name'] = data['name'] or data['body'].splitlines()[0].lstrip('# -')[:38] or '未命名项目'
    if draft.id:
        stored = project(draft.id)
        if any(data[name] != stored[name] for name in ('body', 'focus', 'name')):
            data['id'] = ''  # Edited evidence starts a separate history.
    if not data['id']:
        data['id'] = secrets.token_hex(10)
    with closing(connect()) as db, db:
        db.execute('''INSERT INTO projects(id,name,body,focus,width,depth,local)
                      VALUES (:id,:name,:body,:focus,:width,:depth,:local)
                      ON CONFLICT(id) DO UPDATE SET width=excluded.width,depth=excluded.depth,local=excluded.local''', data)
    return start(project(data['id']))


@app.get('/api/progress')
async def current():
    return progress


@app.post('/api/stop')
async def stop():
    if busy():
        active.cancel()
        with suppress(asyncio.CancelledError):
            await active
    return progress


@app.get('/api/discoveries')
def discoveries(q: str = Query('', max_length=300), verified: bool = False,
                offset: int = Query(0, ge=0, le=2_147_483_647), limit: int = Query(20, ge=1, le=100)):
    # Reports are append-only. Show current metadata but open the most recent
    # verified report even when later searches found the page only as a lead.
    sql = '''
        WITH grouped AS (
            SELECT source, min(report) AS first_id, max(report) AS last_id, count(*) AS hits,
                   max(CASE WHEN verified THEN report END) AS verified_id
            FROM discoveries GROUP BY source
        ), matched AS (
            SELECT g.*, d.url, d.title, d.snippet, d.date, d.channel
            FROM grouped g JOIN discoveries d ON d.report=g.last_id AND d.source=g.source
            WHERE (:verified=0 OR g.verified_id IS NOT NULL)
              AND (:q='' OR instr(lower(d.title), :q) OR instr(lower(d.url), :q) OR instr(lower(d.snippet), :q))
        ), page AS (
            SELECT * FROM matched ORDER BY last_id DESC, source LIMIT :limit OFFSET :offset
        )
        SELECT tally.total, m.url, m.title, m.snippet, m.date, m.channel, m.hits,
               first.stamp AS first_seen, last.stamp AS last_seen, m.verified_id IS NOT NULL AS verified,
               target.id AS report, target.project, p.name
        FROM (SELECT count(*) AS total FROM matched) tally
        LEFT JOIN page m ON true
        LEFT JOIN reports first ON first.id=m.first_id
        LEFT JOIN reports last ON last.id=m.last_id
        LEFT JOIN reports target ON target.id=coalesce(m.verified_id, m.last_id)
        LEFT JOIN projects p ON p.id=target.project
        ORDER BY m.last_id DESC, m.source'''
    with closing(connect()) as db:
        params = {'q': q.strip().lower(), 'verified': verified, 'offset': offset, 'limit': limit}
        rows = db.execute(sql, params).fetchall()
    items = [dict(row) for row in rows if row['report'] is not None]
    for item in items:
        del item['total']
        item['verified'] = bool(item['verified'])
    return {'total': rows[0]['total'], 'items': items}


@app.get('/api/projects')
async def projects():
    with closing(connect()) as db:
        return [dict(r) for r in db.execute('''SELECT id,name,watch,error,last_attempt,last_success,
            (SELECT coalesce(sum(unread),0) FROM reports WHERE project=projects.id) AS unread,
            (SELECT COUNT(*) FROM reports WHERE project=projects.id) AS total
            FROM projects ORDER BY last_attempt DESC''')]


@app.get('/api/projects/{pid}')
async def history(pid: str, report: int = 0):
    item = project(pid)
    with closing(connect()) as db:
        versions = [dict(r) for r in db.execute('SELECT id,stamp,unread FROM reports WHERE project=? ORDER BY id DESC', (pid,))]
        entry = None
        if versions:
            report = report or next((v['id'] for v in versions if v['unread']), versions[0]['id'])
            record = db.execute('SELECT payload FROM reports WHERE id=? AND project=?', (report, pid)).fetchone()
            if not record:
                raise HTTPException(404, '找不到该报告。')
            entry = json.loads(record[0])
    return {'project': item, 'versions': versions, 'report': entry, 'current': report}


@app.post('/api/projects/{pid}/seen')
async def mark_read(pid: str, report: int):
    with closing(connect()) as db, db:
        db.execute('UPDATE reports SET unread=0 WHERE id=? AND project=?', (report, pid))
    return {'ok': True}


@app.post('/api/projects/{pid}/watch')
async def watch(pid: str, data: Toggle):
    item = project(pid)
    if data.enabled:
        check_config()
        with closing(connect()) as db:
            reviewed = db.execute('SELECT 1 FROM reports WHERE project=? LIMIT 1', (pid,)).fetchone()
        if not reviewed:
            raise HTTPException(400, '先生成一份联网报告再追踪。')
    with closing(connect()) as db, db:
        db.execute('UPDATE projects SET watch=? WHERE id=?', (data.enabled, pid))
    return {'watch': data.enabled}


@app.delete('/api/projects/{pid}')
async def remove(pid: str):
    if busy() and progress['project'] == pid:
        raise HTTPException(409, '请先停止该项目的检查。')
    with closing(connect()) as db, db:
        db.execute('DELETE FROM projects WHERE id=?', (pid,))
    if progress.get('project') == pid:
        progress.clear()
        progress['state'] = 'idle'
    return {'ok': True}


app.mount('/web', StaticFiles(directory=ROOT / 'web'), name='web')

if __name__ == '__main__':
    if not os.getenv('WHEEL_NO_BROWSER'):
        threading.Timer(1.1, webbrowser.open, args=(f'http://127.0.0.1:{PORT}',)).start()
    uvicorn.run(app, host='127.0.0.1', port=PORT, access_log=False)
