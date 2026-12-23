#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""resume-mailbox: 收件箱简历附件读取服务（供招聘面试官微应用调用）

接口（REST 直连，两种模式共用同一份业务逻辑）：
  GET  /                     健康页
  GET  /health               健康检查（与 / 同一份 JSON）
  POST /api/mailbox/test     {user, authcode}                 连接测试
  POST /api/mailbox/list     {user, authcode, limit, unseenOnly}  读取含简历附件的邮件（只回元数据）
  POST /api/mailbox/fetch    {user, authcode, uid, filename, part, offset, maxChars}
                             取单份附件内容：part=text（缺省）回正文，part=base64 回原件
                             都是分块，续取看 nextOffset（0 表示到末尾）

接口（c/r 单路由桥接，平台托管只需注册这一个 URL）：
  POST /bridge               请求 {"c": "<JSON 字符串>"}，c 内层
                             {"method":"POST","path":"/api/mailbox/list","body":{...}}
                             响应 HTTP 恒 200，{"r": "<JSON 字符串>"}，r 内层
                             {"status": <内层真实状态码>, "data": <内层响应体>}

为什么 list 只回元数据：调用方是平台托管数据接口，网关会把整个响应体写进调用日志表，
响应一大整条就失败（Data too long for column 'resp_body'）。因此本服务所有响应都压在
RESP_BUDGET（48KB）以内，正文改为按 /fetch 分块取。

环境变量：
  MAILBOX_TOKEN  可选，设置后 POST 请求（含 /bridge 外层）需带 X-Token 头
  PORT           监听端口，默认 8081
"""
import base64
import collections
import email
import email.header
import email.mime.text
import email.utils
import imaplib
import io
import json
import os
import re
import smtplib
import socketserver
import sys
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# 单个响应体的字节预算：平台托管接口会把响应整体写进调用日志表，超列长直接 500，
# 故任何响应都压到 48KB 以内（正文改为 /fetch 分块取）。
RESP_BUDGET = 48 * 1024
LIST_PREVIEW = 80            # list 里每份附件回传的正文预览字符数
FETCH_CHARS = 6000           # /fetch?part=text 单次返回的正文字符数（缺省）
FETCH_CHARS_MAX = 8000       # 同上上限
B64_CHARS = 36000            # /fetch?part=base64 单次返回的 base64 字符数（缺省，≈27KB 原文）
B64_CHARS_MAX = 40000        # 同上上限
KEEP_TEXT = 60000            # 内存缓存的单份附件正文上限
KEEP_PAYLOAD = 8 * 1024 * 1024       # 内存缓存的单份附件原件上限（超出只留正文）
CACHE_BYTES_MAX = 64 * 1024 * 1024   # 缓存里原件字节总量上限
CACHE_TTL = 900              # 缓存存活秒数
CACHE_MAX = 80               # 缓存条目上限
DOC_EXT = ('.pdf', '.docx', '.doc', '.txt', '.md')
TOKEN = os.environ.get('MAILBOX_TOKEN', '').strip()

PROVIDERS = {
    '126.com': 'imap.126.com',
    '163.com': 'imap.163.com',
    'yeah.net': 'imap.yeah.net',
    'qq.com': 'imap.qq.com',
    'foxmail.com': 'imap.qq.com',
    'gmail.com': 'imap.gmail.com',
    'outlook.com': 'outlook.office365.com',
    'hotmail.com': 'outlook.office365.com',
    'sina.com': 'imap.sina.com',
    'aliyun.com': 'imap.aliyun.com',
}


def imap_host(user):
    dom = user.split('@')[-1].lower().strip()
    return PROVIDERS.get(dom, 'imap.' + dom)


# 发信服务商（与收信同一批邮箱，126 的授权码同时支持 IMAP 与 SMTP）
SMTP_PROVIDERS = {
    '126.com': 'smtp.126.com',
    '163.com': 'smtp.163.com',
    'yeah.net': 'smtp.yeah.net',
    'qq.com': 'smtp.qq.com',
    'foxmail.com': 'smtp.qq.com',
    'gmail.com': 'smtp.gmail.com',
    'outlook.com': 'smtp.office365.com',
    'hotmail.com': 'smtp.office365.com',
    'sina.com': 'smtp.sina.com',
    'aliyun.com': 'smtp.aliyun.com',
}
SMTP_PORT_SSL = 465
SMTP_PORT_STARTTLS = 587
SEND_TEXT_MAX = 100000       # 通知书正文上限（字符），远超实际用量，只防误传大文本


def smtp_host(user):
    dom = user.split('@')[-1].lower().strip()
    return SMTP_PROVIDERS.get(dom, 'smtp.' + dom)


def _addr_list(raw):
    """收件人：支持数组或分号/逗号分隔的字符串"""
    if isinstance(raw, (list, tuple)):
        items = [str(x) for x in raw]
    else:
        items = re.split(r'[;,，；\s]+', str(raw or ''))
    out = []
    for it in items:
        it = it.strip()
        if not it:
            continue
        if '@' not in it:
            raise ValueError('收件人邮箱格式不对：%s' % it)
        out.append(it)
    return out


def dec_header(v):
    if not v:
        return ''
    out = []
    for part, enc in email.header.decode_header(v):
        if isinstance(part, bytes):
            try:
                out.append(part.decode(enc or 'utf-8', 'replace'))
            except Exception:
                out.append(part.decode('utf-8', 'replace'))
        else:
            out.append(part)
    return ''.join(out)


def pdf_text(data):
    try:
        import fitz  # PyMuPDF
        doc = fitz.open(stream=data, filetype='pdf')
        return '\n'.join(p.get_text() for p in doc)
    except Exception:
        pass
    try:
        from pdfminer.high_level import extract_text
        return extract_text(io.BytesIO(data))
    except Exception:
        return ''


def docx_text(data):
    try:
        import docx
        d = docx.Document(io.BytesIO(data))
        parts = [p.text for p in d.paragraphs]
        for t in d.tables:
            for row in t.rows:
                parts.append(' '.join(c.text.strip() for c in row.cells))
        return '\n'.join(x for x in parts if x.strip())
    except Exception:
        return ''


def extract_text(fname, data):
    low = fname.lower()
    if low.endswith('.pdf'):
        return pdf_text(data)
    if low.endswith('.docx'):
        return docx_text(data)
    if low.endswith(('.txt', '.md')):
        for enc in ('utf-8', 'gb18030', 'utf-16'):
            try:
                return data.decode(enc)
            except Exception:
                continue
    return ''


def connect(user, authcode):
    host = imap_host(user)
    M = imaplib.IMAP4_SSL(host, 993, timeout=25)
    try:
        imaplib.Commands.setdefault('ID', ('NONAUTH', 'AUTH', 'SELECTED'))
        M._simple_command('ID', '("name" "resume-mailbox" "version" "1.0.0" "vendor" "python-imap")')
        M._untagged_response('OK', [None], 'ID')
    except Exception:
        pass
    M.login(user, authcode)
    return M


def decode_uid(m):
    # 兼容不同服务端返回格式
    s = m.decode() if isinstance(m, bytes) else str(m)
    return s.strip().strip('"').split()[0] if s.strip() else ''


# ---------------- 附件缓存：list 已把正文与原件读好，fetch 直接取，避免重拉 IMAP ----------------
_TEXT_CACHE = collections.OrderedDict()   # (user, uid, filename) -> [ts, text, payload, size, b64]
_CACHE_BYTES = [0]                        # 缓存里 payload 字节总量


def _drop(key):
    item = _TEXT_CACHE.pop(key, None)
    if item:
        _CACHE_BYTES[0] -= len(item[2] or b'')


def _cache_put(key, text, payload, size):
    """payload 是原始字节；超过 KEEP_PAYLOAD 的不缓存（原件只能靠重读邮件再取）"""
    _drop(key)
    keep = payload if payload is not None and len(payload) <= KEEP_PAYLOAD else None
    _TEXT_CACHE[key] = [time.time(), text, keep, size, None]
    _CACHE_BYTES[0] += len(keep or b'')
    while len(_TEXT_CACHE) > CACHE_MAX or (_CACHE_BYTES[0] > CACHE_BYTES_MAX and len(_TEXT_CACHE) > 1):
        _drop(next(iter(_TEXT_CACHE)))


def _cache_get(key):
    item = _TEXT_CACHE.get(key)
    if not item:
        return None
    if time.time() - item[0] > CACHE_TTL:
        _drop(key)
        return None
    _TEXT_CACHE.move_to_end(key)
    return item


def _json_bytes(obj):
    return len(json.dumps(obj, ensure_ascii=False).encode('utf-8'))


def _squeeze(txt, n):
    """压掉空白后截取前 n 个字符，用于列表预览"""
    return re.sub(r'\s+', ' ', txt or '').strip()[:n]


def _fit_list(mails):
    """把 list 响应压进预算：先丢预览，再从尾部（较老的邮件）丢整封"""
    if _json_bytes(mails) <= RESP_BUDGET:
        return mails, False
    for m in mails:
        for a in m.get('attachments', []):
            a.pop('preview', None)
    if _json_bytes(mails) <= RESP_BUDGET:
        return mails, False
    while mails and _json_bytes(mails) > RESP_BUDGET:
        mails.pop()
    return mails, True


def _fit_text(data):
    """把 /fetch 响应压进预算：按超出量裁正文，并让 nextOffset 仍可续取"""
    if _json_bytes(data) <= RESP_BUDGET:
        return data
    while data.get('text') and _json_bytes(data) > RESP_BUDGET:
        over = _json_bytes(data) - RESP_BUDGET
        data['text'] = data['text'][:max(0, len(data['text']) - (over // 3 + 1))]
    end = data['offset'] + len(data['text'])
    data['nextOffset'] = end if end < data['textTotal'] else 0
    if _json_bytes(data) > RESP_BUDGET:
        data.pop('base64', None)
    return data


def _fit_blob(data):
    """把 base64 分块响应压进预算，并让 nextOffset 仍可续取"""
    while data.get('base64') and _json_bytes(data) > RESP_BUDGET:
        over = _json_bytes(data) - RESP_BUDGET
        data['base64'] = data['base64'][:max(0, len(data['base64']) - over)]
    end = data['offset'] + len(data.get('base64') or '')
    data['nextOffset'] = end if end < data['total'] else 0
    return data


def _att_item(user, uid, fname, payload, txt):
    """一份附件的元数据；正文与原件进缓存，不随 list 返回"""
    text_len = len(re.sub(r'\s', '', txt))
    _cache_put((user, uid, fname), txt[:KEEP_TEXT], payload, len(payload))
    return {
        'filename': fname,
        'size': len(payload),
        'textLen': text_len,
        'preview': _squeeze(txt, LIST_PREVIEW),
    }


def _message_atts(user, uid, msg):
    """解析一封邮件的简历附件 → 元数据列表"""
    atts = []
    for part in msg.walk():
        disp = part.get('Content-Disposition', '') or ''
        fname = dec_header(part.get_filename() or '')
        if not fname:
            continue
        if not fname.lower().endswith(DOC_EXT):
            continue
        payload = part.get_payload(decode=True) or b''
        if not payload:
            continue
        atts.append(_att_item(user, uid, fname, payload, extract_text(fname, payload)))
    return atts


def _mail_meta(user, uid, msg):
    """一封邮件 → list 元数据条目（无可用附件返回 None）"""
    subject = dec_header(msg.get('Subject'))
    frm = dec_header(msg.get('From'))
    date = msg.get('Date', '')
    try:
        date = email.utils.parsedate_to_datetime(date).strftime('%Y-%m-%d %H:%M')
    except Exception:
        pass
    # 只认真正的文档附件：广告 / 登录提醒这类没有附件的邮件直接不返回，
    # 正文兜底会把它们当简历附件（邮件正文.txt），导入时又抽不到有效内容。
    atts = _message_atts(user, uid, msg)
    if not atts:
        return None
        return None
    return {'uid': uid, 'subject': subject, 'from': frm, 'date': date, 'attachments': atts[:3]}


def _read_one(M, user, uid):
    typ, d = M.uid('FETCH', uid, '(RFC822)')
    if typ != 'OK' or not d or not isinstance(d[0], tuple):
        return None
    return _mail_meta(user, decode_uid(uid), email.message_from_bytes(d[0][1]))


def _reload(user, authcode, uid):
    """缓存未命中（重启/超时）时重读单封邮件，把正文写回缓存"""
    M = connect(user, authcode)
    try:
        M.select('INBOX', readonly=True)
        return _read_one(M, user, uid.encode())
    finally:
        try:
            M.logout()
        except Exception:
            pass


def list_mails(user, authcode, limit=20, unseen_only=False):
    M = connect(user, authcode)
    try:
        typ, data = M.select('INBOX', readonly=True)
        if typ != 'OK':
            raise RuntimeError('无法打开收件箱：%s' % data)
        crit = '(UNSEEN)' if unseen_only else 'ALL'
        typ, data = M.uid('SEARCH', None, crit)
        uids = (data[0] or b'').split()
        uids = uids[-max(1, int(limit)):]
        uids.reverse()  # 新邮件优先
        mails = []
        failed = 0
        for uid in uids:
            try:
                meta = _read_one(M, user, uid)
                if meta:
                    mails.append(meta)
            except Exception:
                traceback.print_exc()
                failed += 1
                continue
        # 单封出错只是跳过，全网出错要让调用方看到错误，而不是静默返回空列表
        if failed and not mails:
            raise RuntimeError('读取邮件失败：%d 封全部解析出错，请稍后重试' % failed)
        return mails
    finally:
        try:
            M.logout()
        except Exception:
            pass
HEALTH_BODY = {
    'ok': True,
    'service': 'resume-mailbox',
    'endpoints': ['/api/mailbox/test', '/api/mailbox/list', '/api/mailbox/fetch', '/api/mailbox/send', '/bridge'],
}
BRIDGE_PATH = '/bridge'
BRIDGE_METHODS = ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')
NOT_FOUND = {'ok': False, 'error': 'not found'}


def _credential(body):
    """取 user / authcode；缺失时返回 (None, None, (status, data))"""
    user = str(body.get('user') or '').strip()
    code = str(body.get('authcode') or '').strip()
    if not user or not code:
        return None, None, (400, {'ok': False, 'error': '缺少邮箱账号或授权码'})
    return user, code, None


def _imap_error(exc):
    msg = str(exc)
    if 'LOGIN' in msg.upper() or 'AUTH' in msg.upper():
        msg = ('登录失败：请确认使用的是邮箱「客户端授权码」而非网页登录密码，且已在邮箱设置中开启 IMAP 服务；'
               '刚密集重试过的话，也可能是邮箱侧临时限制了登录，等 10 分钟再试')
    return msg


def api_test(body):
    user, code, bad = _credential(body)
    if bad:
        return bad
    try:
        M = connect(user, code)
        typ, data = M.select('INBOX', readonly=True)
        cnt = data[0].decode() if data and data[0] else '0'
        M.logout()
        return 200, {'ok': True, 'message': '连接成功，收件箱共 %s 封邮件' % cnt}
    except imaplib.IMAP4.error as e:
        return 200, {'ok': False, 'error': _imap_error(e)}
    except Exception as e:
        traceback.print_exc()
        return 200, {'ok': False, 'error': '%s: %s' % (type(e).__name__, e)}


def api_list(body):
    user, code, bad = _credential(body)
    if bad:
        return bad
    try:
        limit = int(body.get('limit') or 20)
    except Exception:
        limit = 20
    limit = max(1, min(limit, 60))
    try:
        mails = list_mails(user, code, limit, bool(body.get('unseenOnly')))
        mails, truncated = _fit_list(mails)
        return 200, {'ok': True, 'mails': mails, 'truncated': truncated}
    except imaplib.IMAP4.error as e:
        return 200, {'ok': False, 'error': _imap_error(e)}
    except Exception as e:
        traceback.print_exc()
        return 200, {'ok': False, 'error': '%s: %s' % (type(e).__name__, e)}


def api_fetch(body):
    """取单份附件内容（分块）：part=text 回正文，part=base64 回原件。offset 续取，nextOffset=0 表示到末尾。"""
    user, code, bad = _credential(body)
    if bad:
        return bad
    uid = str(body.get('uid') or '').strip()
    fname = str(body.get('filename') or '').strip()
    if not uid or not fname:
        return 400, {'ok': False, 'error': '缺少 uid 或 filename'}
    part = str(body.get('part') or 'text').strip().lower()
    if part not in ('text', 'base64'):
        return 400, {'ok': False, 'error': 'part 只能是 text 或 base64'}
    try:
        offset = max(0, int(body.get('offset') or 0))
    except Exception:
        offset = 0
    default_chars = B64_CHARS if part == 'base64' else FETCH_CHARS
    cap_chars = B64_CHARS_MAX if part == 'base64' else FETCH_CHARS_MAX
    try:
        max_chars = int(body.get('maxChars') or default_chars)
    except Exception:
        max_chars = default_chars
    max_chars = max(200, min(max_chars, cap_chars))

    item = _cache_get((user, uid, fname))
    if item is None:
        try:
            _reload(user, code, uid)
        except imaplib.IMAP4.error as e:
            return 200, {'ok': False, 'error': _imap_error(e)}
        except Exception as e:
            traceback.print_exc()
            return 200, {'ok': False, 'error': '%s: %s' % (type(e).__name__, e)}
        item = _cache_get((user, uid, fname))
    if item is None:
        return 200, {'ok': False, 'error': '该附件内容已过期，请重新「同步收件箱」后再导入'}

    _, text, payload, size, cached_b64 = item
    if part == 'base64':
        if item[4] is None:
            if payload is None:
                return 200, {'ok': False, 'error': '该附件原件过大（>8MB），未留档；正文仍可正常导入'}
            item[4] = base64.b64encode(payload).decode()
        blob = item[4]
        chunk = blob[offset:offset + max_chars]
        end = offset + len(chunk)
        return 200, _fit_blob({
            'ok': True, 'part': 'base64', 'filename': fname, 'size': size,
            'total': len(blob), 'offset': offset, 'base64': chunk,
            'nextOffset': end if end < len(blob) else 0,
        })

    total = len(text)
    chunk = text[offset:offset + max_chars]
    end = offset + len(chunk)
    return 200, _fit_text({
        'ok': True, 'part': 'text', 'filename': fname, 'size': size,
        'textTotal': total, 'offset': offset, 'text': chunk,
        'nextOffset': end if end < total else 0,
    })


def api_send(body):
    """发信：录用通知书等通知邮件。凭据与收信同一份（账号 + 客户端授权码）。

    优先 SSL 465，失败再试 STARTTLS 587 —— 有的机房只放开其中一个端口。
    通道恒 HTTP 200，真实结果放在 ok / error 里，前端按 ok 判断。
    """
    user, code, bad = _credential(body)
    if bad:
        return bad
    try:
        to = _addr_list(body.get('to') or body.get('toList'))
    except ValueError as e:
        return 400, {'ok': False, 'error': str(e)}
    if not to:
        return 400, {'ok': False, 'error': '缺少收件人邮箱'}
    subject = str(body.get('subject') or '').strip()
    text = str(body.get('text') or body.get('body') or '')
    if not subject:
        return 400, {'ok': False, 'error': '缺少邮件主题'}
    if not text.strip():
        return 400, {'ok': False, 'error': '缺少邮件正文'}
    if len(text) > SEND_TEXT_MAX:
        return 400, {'ok': False, 'error': '正文过长（上限 %d 字符）' % SEND_TEXT_MAX}
    cc = []
    try:
        cc = _addr_list(body.get('cc') or '')
    except ValueError as e:
        return 400, {'ok': False, 'error': str(e)}
    from_name = str(body.get('fromName') or '').strip()

    msg = email.mime.text.MIMEText(text, 'plain', 'utf-8')
    msg['Subject'] = email.header.Header(subject, 'utf-8')
    msg['From'] = email.utils.formataddr((from_name, user)) if from_name else user
    msg['To'] = ', '.join(to)
    if cc:
        msg['Cc'] = ', '.join(cc)
    msg['Date'] = email.utils.formatdate(localtime=True)

    host = smtp_host(user)
    rcpts = to + cc
    errors = []
    for mode, port in (('ssl', SMTP_PORT_SSL), ('starttls', SMTP_PORT_STARTTLS)):
        try:
            if mode == 'ssl':
                sv = smtplib.SMTP_SSL(host, port, timeout=30)
            else:
                sv = smtplib.SMTP(host, port, timeout=30)
                sv.ehlo()
                if not sv.has_extn('starttls'):
                    sv.quit()
                    errors.append('%s:%d 不支持 STARTTLS' % (host, port))
                    continue
                sv.starttls()
                sv.ehlo()
            try:
                sv.login(user, code)
                refused = sv.sendmail(user, rcpts, msg.as_string())
            finally:
                try:
                    sv.quit()
                except Exception:
                    pass
            if refused:
                return 200, {'ok': False, 'error': '部分收件人被拒绝：%s' % json.dumps(refused, ensure_ascii=False)}
            return 200, {'ok': True, 'message': '已发送给 %s' % ', '.join(to), 'to': to, 'host': '%s:%d' % (host, port)}
        except smtplib.SMTPAuthenticationError as e:
            return 200, {'ok': False, 'error': 'SMTP 登录失败：请确认使用「客户端授权码」并已开启 SMTP 服务（%s）'
                                                  % (getattr(e, 'smtp_code', ''))}
        except (smtplib.SMTPConnectError, OSError) as e:
            errors.append('%s:%d %s' % (host, port, type(e).__name__))
            continue
        except Exception as e:
            traceback.print_exc()
            return 200, {'ok': False, 'error': '%s: %s' % (type(e).__name__, e)}
    return 200, {'ok': False, 'error': '连不上发信服务器（%s）：%s' % (host, '；'.join(errors) or '端口受限')}


# 内部路由表：REST 直连与 /bridge 内层共用，语义完全一致
ROUTES = {
    ('GET', '/'): lambda body: (200, HEALTH_BODY),
    ('GET', '/health'): lambda body: (200, HEALTH_BODY),
    ('POST', '/api/mailbox/test'): api_test,
    ('POST', '/api/mailbox/list'): api_list,
    ('POST', '/api/mailbox/fetch'): api_fetch,
    ('POST', '/api/mailbox/send'): api_send,
}


def dispatch(method, path, body):
    """内部路由，返回 (status, data)"""
    path = (path or '').split('?')[0]
    handler = ROUTES.get((method.upper(), path))
    if handler is None:
        return 404, dict(NOT_FOUND)
    return handler(body or {})


def pack(status, data):
    """c/r 信封响应体：通道恒 HTTP 200，真实状态码放进 r 内层"""
    return {'r': json.dumps({'status': status, 'data': data}, ensure_ascii=False)}


def bridge(raw):
    """拆 c → 内部路由 → 打 r"""
    try:
        if not isinstance(raw, dict) or 'c' not in raw:
            raise ValueError('请求缺少 c 字段')
        c = raw['c']
        if isinstance(c, str):
            c = json.loads(c)
        if not isinstance(c, dict):
            raise ValueError('c 拆包后必须是 JSON 对象')
        method = str(c.get('method') or 'GET').upper()
        path = c.get('path') or ''
        body = c.get('body')
        if method not in BRIDGE_METHODS:
            return pack(400, {'detail': 'method 必须是 %s' % '/'.join(BRIDGE_METHODS)})
        if not isinstance(path, str) or not path.startswith('/'):
            return pack(400, {'detail': 'path 必须是以 / 开头的路径'})
        if path.split('?')[0] == BRIDGE_PATH:
            return pack(400, {'detail': '内层 path 不允许指向 %s' % BRIDGE_PATH})
        if body is not None and not isinstance(body, dict):
            return pack(400, {'detail': 'body 必须是 JSON 对象'})
        status, data = dispatch(method, path, body)
        return pack(status, data)
    except (ValueError, json.JSONDecodeError) as e:
        return pack(400, {'detail': str(e)})
    except Exception as e:
        traceback.print_exc()
        return pack(500, {'detail': '内部错误: %s' % e})


class Handler(BaseHTTPRequestHandler):
    server_version = 'resume-mailbox/1.1'

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Token')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        status, data = dispatch('GET', self.path, None)
        self._json(data, status)

    def do_POST(self):
        # 令牌校验作用在通道外层：REST 直连与 /bridge 一视同仁
        if TOKEN and self.headers.get('X-Token', '') != TOKEN:
            self._json({'ok': False, 'error': '令牌不正确'}, 401)
            return
        try:
            n = int(self.headers.get('Content-Length') or 0)
            body = json.loads(self.rfile.read(n) or b'{}')
        except Exception:
            self._json({'ok': False, 'error': '请求体不是合法 JSON'}, 400)
            return

        if self.path.split('?')[0] == BRIDGE_PATH:
            self._json(bridge(body))
            return

        if not isinstance(body, dict):
            self._json({'ok': False, 'error': '请求体必须是 JSON 对象'}, 400)
            return

        status, data = dispatch('POST', self.path, body)
        self._json(data, status)

    def log_message(self, fmt, *args):
        sys.stderr.write('[mailbox] %s\n' % (fmt % args))


if __name__ == '__main__':
    port = int(os.environ.get('PORT') or 8081)
    ThreadingHTTPServer.allow_reuse_address = True
    srv = ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print('resume-mailbox listening on 0.0.0.0:%d' % port, flush=True)
    srv.serve_forever()
