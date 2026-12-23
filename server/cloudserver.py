"""最小自托管云数据面（sqlite3，无第三方依赖）。

协议对齐 Parse REST：
  POST /<app>/classes/<Class>          创建
  GET  /<app>/classes/<Class>          查询（where/order/limit/skip/keys/count/...）
  GET  /<app>/classes/<Class>/<id>     单条
  PUT  /<app>/classes/<Class>/<id>     更新
  DELETE /<app>/classes/<Class>/<id>   删除
  POST /<app>/classes/<Class>/<id>     更新（Parse 兼容）
  POST /<app>/users                    注册（可选）
  POST /<app>/login                    登录（可选）
  POST /llm/v1/...                     同源转发到上游 OpenAI 兼容网关（SERVE_LLM_UPSTREAM）

同时托管前端静态文件（dist/）与 /prod-api 前缀重写。

环境变量：
  SERVE_PORT           监听端口，默认 8092
  SERVE_DB             SQLite 文件，默认 server/data/recruit.db
  SERVE_DIST           静态文件目录，默认仓库根目录下的 dist/
  SERVE_LLM_UPSTREAM   大模型上游基址，默认 http://127.0.0.1:7992
  MAPP_APP_ID          兼容旧路径 /apps/<appId>/ 的 appId，默认 app

安全说明（仅适合内网/演示）：不校验 X-Parse-* 令牌，任何能访问端口的人都能读写数据。
对外部署前请在前面加鉴权层或反向代理。
"""
import base64
import json
import os
import re
import sqlite3
import sys
import threading
import time
import uuid
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(BASE, 'data')
DB = os.environ.get('SERVE_DB', os.path.join(ROOT, 'recruit.db'))
PORT = int(os.environ.get('SERVE_PORT', '8092'))
APP_ID = os.environ.get('MAPP_APP_ID', 'app')
DIST = os.environ.get('SERVE_DIST', os.path.join(BASE, '..', 'dist'))
LLM_UPSTREAM = os.environ.get('SERVE_LLM_UPSTREAM', 'http://127.0.0.1:7992')
LOCK = threading.RLock()

_conn = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS _classes (
  name TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS _objects (
  id TEXT NOT NULL,
  class TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (class, id)
);
CREATE INDEX IF NOT EXISTS _objects_class_created ON _objects(class, created_at);
CREATE INDEX IF NOT EXISTS _objects_class_updated ON _objects(class, updated_at);
"""


def conn():
    global _conn
    if _conn is None:
        os.makedirs(ROOT, exist_ok=True)
        _conn = sqlite3.connect(DB, check_same_thread=False)
        _conn.executescript(SCHEMA)
        _conn.commit()
    return _conn


def now_ms():
    return int(time.time() * 1000)


def dt(ms):
    s = ms / 1000.0
    t = time.localtime(ms / 1000.0)
    pre = time.strftime('%Y-%m-%dT%H:%M:%S', t)
    ms3 = ms % 1000
    z = time.strftime('%z', t)
    z = z[:3] + ':' + z[3:] if z else '+00:00'
    return '%s.%03d%s' % (pre, ms3, z)


def ensure_class(cls):
    with LOCK:
        c = conn()
        c.execute('INSERT OR IGNORE INTO _classes(name, created_at) VALUES (?,?)', (cls, now_ms()))
        c.commit()


def row_of(cls, r):
    d = json.loads(r[0])
    d['objectId'] = r[1]
    d['createdAt'] = dt(r[2])
    d['updatedAt'] = dt(r[3])
    # Parse SDK 的 currentUser 存的是 toJSON()： _User 行里至少要有 username 与
    # sessionToken，否则 logInWith 之后 User.current() 拿到 null（真实服务端是
    # 在 signup/login 响应体里下发 sessionToken 的，这里统一在读取时补上）
    if cls == '_User':
        d.setdefault('username', 'self-' + str(r[1]))
        d.setdefault('sessionToken', 'self-token-' + str(r[1]))
    return d


class ApiError(Exception):
    def __init__(self, code, msg):
        self.code = code
        self.msg = msg


# ---------- where 求值（Parse 兼容子集） ----------
def _eq(a, b):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    return a == b


def match(val, cond):
    if isinstance(cond, dict) and any(k.startswith('$') for k in cond):
        for op, arg in cond.items():
            if op == '$exists':
                ex = val is not None
                if bool(arg) != ex:
                    return False
            elif op == '$ne':
                if _eq(val, arg):
                    return False
            elif op == '$gt':
                if not (val is not None and val > arg):
                    return False
            elif op == '$gte':
                if not (val is not None and val >= arg):
                    return False
            elif op == '$lt':
                if not (val is not None and val < arg):
                    return False
            elif op == '$lte':
                if not (val is not None and val <= arg):
                    return False
            elif op == '$in':
                if not isinstance(arg, list) or val not in arg:
                    return False
            elif op == '$nin':
                if isinstance(arg, list) and val in arg:
                    return False
            elif op == '$regex':
                flags = 0
                if isinstance(arg, dict):
                    if 'i' in str(arg.get('options', '')):
                        flags |= re.I
                    arg = arg.get('$regex', '')
                if val is None or re.search(str(arg), str(val), flags) is None:
                    return False
            elif op == '$options':
                continue
            elif op == '$or':
                if not any(match(val, x) for x in arg):
                    return False
            elif op == '$and':
                if not all(match(val, x) for x in arg):
                    return False
            else:
                return False
        return True
    if cond is None:
        return val is None
    if isinstance(cond, bool) or isinstance(cond, (int, float)) or isinstance(cond, str):
        return _eq(val, cond)
    if isinstance(cond, dict):
        if isinstance(val, dict):
            return all(match(val.get(k), v) for k, v in cond.items())
        return False
    if isinstance(cond, list):
        return val == cond
    return _eq(val, cond)


def match_row(data, where):
    if not where:
        return True
    for k, v in where.items():
        if k == '$or':
            if not any(match_row(data, x) for x in v):
                return False
        elif k == '$and':
            if not all(match_row(data, x) for x in v):
                return False
        elif k == '$nor':
            if any(match_row(data, x) for x in v):
                return False
        elif k.startswith('$'):
            return False
        else:
            if not match(data.get(k), v):
                return False
    return True


def sort_key(val):
    if val is None:
        return (0, 0)
    if isinstance(val, bool):
        return (1, 1 if val else 0)
    if isinstance(val, (int, float)):
        return (2, val)
    return (3, str(val))


def cmp_objs(a, b, order):
    for k, d in order:
        av, bv = a.get(k), b.get(k)
        if av == bv:
            continue
        ka, kb = sort_key(av), sort_key(bv)
        return (1 if ka > kb else -1) * d
    return 0


def filter_keys(obj, keys):
    out = dict(obj)
    if keys is None:
        return out
    keep = set(keys.split(',')) if isinstance(keys, str) else set(keys)
    keep |= {'objectId', 'createdAt', 'updatedAt'}
    return {k: v for k, v in out.items() if k in keep}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        try:
            with open('/tmp/cloudserver_req.log', 'a') as f:
                f.write('%s %s\n' % (self.command, self.path))
        except Exception:
            pass

    # ---------- 基础 ----------
    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS')
        self.end_headers()
        try:
            self.wfile.write(body)
        except Exception:
            pass

    def read_json(self):
        n = int(self.headers.get('Content-Length') or 0)
        if not n:
            return {}
        raw = self.rfile.read(n)
        try:
            v = json.loads(raw.decode('utf-8'))
            return v if isinstance(v, dict) else {}
        except Exception:
            raise ApiError(1, 'Invalid JSON in request body')

    def do_OPTIONS(self):
        self.send_json(200, {})

    # ---------- 路由 ----------
    def do_GET(self):
        self.route('GET')

    def do_POST(self):
        self.route('POST')

    def do_PUT(self):
        self.route('PUT')

    def do_DELETE(self):
        self.route('DELETE')

    def route(self, method):
        try:
            u = urlparse(self.path)
            path = u.path
            qs = parse_qs(u.query, keep_blank_values=True)
            # 去掉可选前缀 /prod-api, /api
            p = path
            for prefix in ('/prod-api', '/api'):
                if p.startswith(prefix):
                    p = p[len(prefix):]
                    break
            if p == '/' or p == '':
                return self.serve_static('/')
            if p.endswith('/cloudbase/v1') or p.endswith('/cloudbase/v1/'):
                return self.route_parse(method, '', qs)
            if '/cloudbase/v1/' in p:
                rest = p.split('/cloudbase/v1/', 1)[1]
                return self.route_parse(method, rest, qs)
            if p == '/health':
                return self.send_json(200, {'ok': True, 'ts': now_ms()})
            if p.startswith('/llm/'):
                return self.proxy_llm(method, p, u.query)
            if p.startswith('/apps/'):
                return self.serve_static(p)
            if method == 'GET' and not p.startswith('/'):
                return self.send_json(404, {'code': 404, 'msg': 'not found'})
            return self.serve_static(p if p.startswith('/') else '/' + p)
        except ApiError as e:
            return self.send_json(e.code if 400 <= e.code < 600 else 400,
                                  {'code': e.code, 'error': e.msg, 'msg': e.msg})
        except Exception as e:
            return self.send_json(500, {'code': 1, 'error': repr(e), 'msg': repr(e)})

    # ---------- 院内大模型同源代理（避免浏览器公网->内网被 PNA/LNA 拦截） ----------
    def proxy_llm(self, method, path, query):
        if method != 'POST':
            return self.send_json(405, {'code': 405, 'msg': 'method not allowed'})
        try:
            n = int(self.headers.get('Content-Length') or '0')
        except Exception:
            n = 0
        body = self.rfile.read(n) if n > 0 else b''
        target = LLM_UPSTREAM.rstrip('/') + path[len('/llm'):]
        if query:
            target += '?' + query
        headers = {'Content-Type': self.headers.get('Content-Type', 'application/json')}
        auth = self.headers.get('Authorization')
        if auth:
            headers['Authorization'] = auth
        req = urllib.request.Request(target, data=body, headers=headers, method='POST')
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            resp = opener.open(req, timeout=300)
        except urllib.error.HTTPError as e:
            data = e.read()
            self.send_response(e.code)
            self.send_header('Content-Type', e.headers.get('Content-Type', 'application/json'))
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            try:
                self.wfile.write(data)
            except Exception:
                pass
            return
        self.send_response(resp.status)
        self.send_header('Content-Type', resp.headers.get('Content-Type', 'text/event-stream; charset=utf-8'))
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Transfer-Encoding', 'chunked')
        self.end_headers()
        try:
            while True:
                chunk = resp.read(1024)
                if not chunk:
                    break
                self.wfile.write(('%x\r\n' % len(chunk)).encode() + chunk + b'\r\n')
                self.wfile.flush()
            self.wfile.write(b'0\r\n\r\n')
            self.wfile.flush()
        except Exception:
            pass
        finally:
            try:
                resp.close()
            except Exception:
                pass

    # ---------- Parse 路由 ----------
    def route_parse(self, method, rest, qs):
        parts = [x for x in rest.split('/') if x]
        if not parts:
            return self.send_json(200, {'ok': True})
        if parts[0] == 'health':
            return self.send_json(200, {'ok': True, 'ts': now_ms()})
        if parts[0] == 'classes' and len(parts) >= 2:
            cls = parts[1]
            oid = parts[2] if len(parts) >= 3 else None
            if method == 'GET' and oid is None:
                return self.query(cls, qs)
            if method == 'GET' and oid:
                return self.get_one(cls, oid, qs)
            if method == 'POST' and oid is None:
                # Parse SDK 5.3 的 request()：POST 会把参数全放 JSON body；非 POST 则把参数放
                # body 并塞 `_method: GET`。所以「body 里带 _method」= 查询，否则才是新建。
                body = self.read_json()
                if isinstance(body, dict) and str(body.get('_method') or '').upper() == 'GET':
                    return self.query_body(cls, body, qs)
                return self.create(cls, body)
            if method in ('POST', 'PUT') and oid:
                return self.update(cls, oid, self.read_json())
            if method == 'DELETE' and oid:
                return self.remove(cls, oid)
            raise ApiError(405, 'method not allowed')
        if parts[0] == 'users':
            if method == 'POST':
                return self.create_user(self.read_json())
            if method == 'GET' and len(parts) >= 2:
                return self.get_user(parts[1])
            if method == 'PUT' and len(parts) >= 2:
                return self.update_user(parts[1], self.read_json())
        if parts[0] == 'login' and method == 'POST':
            return self.login(self.read_json())
        raise ApiError(404, 'not found')

    # ---------- 数据操作 ----------
    def _load(self, cls, oid=None):
        c = conn()
        if oid:
            r = c.execute('SELECT data, id, created_at, updated_at FROM _objects WHERE class=? AND id=?',
                          (cls, oid)).fetchone()
            return row_of(cls, r) if r else None
        rows = c.execute('SELECT data, id, created_at, updated_at FROM _objects WHERE class=?', (cls,)).fetchall()
        return [row_of(cls, r) for r in rows]

    def query(self, cls, qs):
        where = {}
        if qs.get('where'):
            try:
                where = json.loads(qs['where'][0])
            except Exception:
                where = {}
        limit = int((qs.get('limit') or ['100'])[0] or 100)
        skip = int((qs.get('skip') or ['0'])[0] or 0)
        keys = (qs.get('keys') or [None])[0]
        order = []
        if qs.get('order'):
            for i, part in enumerate(qs['order'][0].split(',')):
                part = part.strip()
                if not part:
                    continue
                d = 1
                if part.startswith('-'):
                    d, part = -1, part[1:]
                order.append((part, d))
        if not order:
            order = [('createdAt', 1)]
        if limit > 1000:
            limit = 1000
        want_count = str((qs.get('count') or ['0'])[0]).lower() in ('1', 'true')

        with LOCK:
            if qs.get('_method'):
                pass
            rows = self._load(cls)
            rows = [r for r in rows if match_row(r, where)]
            # order 里的字段若是 ISO 时间串但实际存数字（或反），统一转一下不可行——照原值比较
            import functools
            rows = [dict(r, objectId=r.get('objectId', '')) for r in rows]
            rows.sort(key=functools.cmp_to_key(lambda a, b: cmp_objs(a, b, order)))
            total = len(rows)
            page = rows[skip: skip + limit] if limit >= 0 else rows[skip:]
        if want_count and not page:
            return self.send_json(200, {'results': [], 'count': total})
        if want_count:
            return self.send_json(200, {'results': [filter_keys(r, keys) for r in page], 'count': total})
        return self.send_json(200, {'results': [filter_keys(r, keys) for r in page]})

    def query_body(self, cls, body, qs):
        """Parse SDK 的 find() / count() 会以 POST + `_method: GET` 提交整份参数 JSON：
        {where, limit, skip, order, keys, count, include, ...}。这里把 body 转成与 query
        相同的形态后复用。"""
        q = {}
        for k in ('where', 'limit', 'skip', 'order', 'keys', 'count'):
            if k in body and body[k] is not None:
                v = body[k]
                q[k] = [v if isinstance(v, str) else (json.dumps(v) if isinstance(v, (dict, list)) else str(v))]
        # 若 qs 里也有，qs 优先（少量客户端会混用）
        for k, v in qs.items():
            q.setdefault(k, v)
        return self.query(cls, q)

    def get_one(self, cls, oid, qs):
        keys = (qs.get('keys') or [None])[0]
        with LOCK:
            r = self._load(cls, oid)
        if not r:
            raise ApiError(101, 'Object not found.')
        return self.send_json(200, filter_keys(r, keys))

    def create(self, cls, body):
        ensure_class(cls)
        body = dict(body or {})
        for k in ('objectId', 'createdAt', 'updatedAt', 'className'):
            body.pop(k, None)
        oid = uuid.uuid4().hex
        t = now_ms()
        with LOCK:
            conn().execute('INSERT INTO _objects(id, class, data, created_at, updated_at) VALUES (?,?,?,?,?)',
                           (oid, cls, json.dumps(body, ensure_ascii=False), t, t))
            conn().commit()
        return self.send_json(201, {'objectId': oid, 'createdAt': dt(t)})

    def update(self, cls, oid, body):
        body = dict(body or {})
        for k in ('objectId', 'createdAt', 'updatedAt', 'className'):
            body.pop(k, None)
        with LOCK:
            r = conn().execute('SELECT data FROM _objects WHERE class=? AND id=?', (cls, oid)).fetchone()
            if not r:
                raise ApiError(101, 'Object not found.')
            cur = json.loads(r[0])
            cur.update(body)
            t = now_ms()
            conn().execute('UPDATE _objects SET data=?, updated_at=? WHERE class=? AND id=?',
                           (json.dumps(cur, ensure_ascii=False), t, cls, oid))
            conn().commit()
        return self.send_json(200, {'updatedAt': dt(t)})

    def remove(self, cls, oid):
        with LOCK:
            cur = conn().execute('DELETE FROM _objects WHERE class=? AND id=?', (cls, oid))
            conn().commit()
        return self.send_json(200, {'deleted': cur.rowcount or 0})

    # ---------- 用户（可选） ----------
    def create_user(self, body):
        body = dict(body or {})
        oid = uuid.uuid4().hex
        t = now_ms()
        ensure_class('_User')
        with LOCK:
            conn().execute('INSERT INTO _objects(id, class, data, created_at, updated_at) VALUES (?,?,?,?,?)',
                           (oid, '_User', json.dumps(body, ensure_ascii=False), t, t))
            conn().commit()
        # Parse SDK 要求 signup/logInWith 的响应是 {objectId, createdAt, sessionToken, ...}
        return self.send_json(201, {'objectId': oid, 'username': body.get('username') or 'self',
                                    'createdAt': dt(t), 'sessionToken': 'self-token-' + oid})

    def get_user(self, oid):
        with LOCK:
            r = conn().execute('SELECT data, id, created_at, updated_at FROM _objects WHERE class=? AND id=?',
                               ('_User', oid)).fetchone()
        if not r:
            raise ApiError(101, 'Object not found.')
        d = row_of('_User', r)
        d.pop('password', None)
        return self.send_json(200, d)

    def update_user(self, oid, body):
        body = dict(body or {})
        with LOCK:
            r = conn().execute('SELECT data FROM _objects WHERE class=? AND id=?', ('_User', oid)).fetchone()
            if not r:
                raise ApiError(101, 'Object not found.')
            cur = json.loads(r[0])
            cur.update(body)
            conn().execute('UPDATE _objects SET data=?, updated_at=? WHERE class=? AND id=?',
                           (json.dumps(cur, ensure_ascii=False), now_ms(), '_User', oid))
            conn().commit()
        return self.send_json(200, {})

    def login(self, body):
        u = (body or {}).get('username')
        p = (body or {}).get('password')
        with LOCK:
            for r in conn().execute('SELECT data, id FROM _objects WHERE class=?', ('_User',)).fetchall():
                d = json.loads(r[0])
                if d.get('username') == u and d.get('password') == p:
                    d.pop('password', None)
                    return self.send_json(200, {
                        'objectId': r[1], 'username': u, 'createdAt': dt(now_ms()),
                        'sessionToken': 'st-' + uuid.uuid4().hex, 'data': d})
        raise ApiError(101, 'Invalid username/password.')

    # ---------- 静态文件 ----------
    def serve_static(self, path):
        p = path.split('?')[0]
        for prefix in ('/prod-api',):
            if p.startswith(prefix):
                p = p[len(prefix):]
                break
        if p.startswith('/cloudbase/v1/'):
            p = p[len('/cloudbase/v1'):]
        rel = p
        if rel.startswith('/apps/'):
            parts = rel.split('/', 3)
            rel = '/' + parts[3] if len(parts) > 3 else '/'
        if rel.startswith('/prod-api/'):
            rel = rel[len('/prod-api'):]
        rel = rel.lstrip('/') or 'index.html'
        if '..' in rel or rel.startswith('/'):
            raise ApiError(403, 'forbidden')
        fpath = os.path.join(DIST, rel)
        if not os.path.isfile(fpath):
            fpath = os.path.join(DIST, 'index.html')
            if not os.path.isfile(fpath):
                return self.send_json(404, {'code': 404, 'msg': 'dist not found'})
        ext = os.path.splitext(fpath)[1].lower()
        ctype = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
                 '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
                 '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon'}.get(ext, 'application/octet-stream')
        with open(fpath, 'rb') as f:
            data = f.read()
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        try:
            self.wfile.write(data)
        except Exception:
            pass


def main():
    import socket
    socket.getfqdn = lambda name='': 'localhost'
    srv = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    sys.stderr.write('cloudserver listening 0.0.0.0:%d db=%s dist=%s\n' % (PORT, DB, DIST))
    sys.stderr.flush()
    srv.serve_forever()


if __name__ == '__main__':
    main()
