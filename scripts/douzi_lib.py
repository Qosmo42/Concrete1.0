# -*- coding: utf-8 -*-
"""豆子框架 · 共用库：行情 / 财报 / 期现价抓取"""
import json, os, ssl, urllib.request, datetime

_DEFAULT_BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get('DOUZI_HOME', _DEFAULT_BASE)
DATA = os.path.join(BASE, 'data')
OUT  = os.path.join(BASE, 'out')
UA   = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
CTX  = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE

def http(url, headers=None, timeout=20, _retry=2):
    last = None
    for _ in range(_retry):
        try:
            req = urllib.request.Request(url, headers=headers or {'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
                raw = r.read()
                if raw[:2] == b'\x1f\x8b':
                    import gzip
                    raw = gzip.decompress(raw)
                return raw
        except Exception as e:
            last = e
    raise last

def load(name, default=None):
    p = os.path.join(DATA, name)
    if not os.path.exists(p):
        return default
    with open(p, encoding='utf-8') as f:
        return json.load(f)

def save(name, obj):
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)

def quotes(qcodes):
    out = {}
    for i in range(0, len(qcodes), 20):
        chunk = qcodes[i:i+20]
        url = 'https://qt.gtimg.cn/q=' + ','.join(chunk)
        try:
            txt = http(url).decode('gbk', 'ignore')
        except Exception:
            continue
        for line in txt.split(';'):
            line = line.strip()
            if not line.startswith('v_'):
                continue
            key = line.split('=')[0][2:]
            body = line.split('="', 1)[-1].rstrip('"')
            f = body.split('~')
            if len(f) < 48:
                continue
            def num(idx):
                try:
                    v = f[idx]
                    return float(v) if v not in ('', '-') else None
                except Exception:
                    return None
            out[key] = {'price': num(3), 'mcap': num(45), 'pb': num(46), 'pe': num(39), 'name': f[1]}
    return out

def f10(secucode, _retry=2):
    url = ('https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=0&code=' + secucode)
    try:
        for _ in range(_retry):
            r0 = _f10_once(secucode)
            if r0:
                return r0
        return None
    except Exception:
        return None

def _f10_once(secucode):
    url = ('https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=0&code=' + secucode)
    try:
        j = json.loads(http(url, {'User-Agent': UA, 'Referer': 'https://emweb.securities.eastmoney.com/'}).decode('utf-8', 'ignore'))
        d = j.get('data') or []
        if not d:
            return None
        r = d[0]
        def f(k, div=1.0):
            v = r.get(k)
            return round(v / div, 2) if isinstance(v, (int, float)) else None
        return {'period': r.get('REPORT_DATE_NAME'), 'revenue': f('TOTALOPERATEREVE', 1e8),
                'profit': f('PARENTNETPROFIT', 1e8), 'debt': f('ZCFZL'), 'gross': f('XSMLL'),
                'bps': f('BPS'), 'ocfps': f('MGJYXJJE'), 'current': f('LD')}
    except Exception:
        return None

def futures(codes):
    url = 'https://hq.sinajs.cn/list=' + ','.join(codes)
    try:
        txt = http(url, {'User-Agent': UA, 'Referer': 'https://finance.sina.com.cn'}).decode('gbk', 'ignore')
    except Exception:
        return {}
    out = {}
    for line in txt.split(';'):
        if '="' not in line:
            continue
        key = line.split('=')[0].replace('var hq_str_', '').strip()
        body = line.split('="', 1)[-1].rstrip('"')
        f = body.split(',')
        if len(f) > 8:
            try:
                if key.startswith('hf_'):          # 外盘：f[0]=最新价
                    px = float(f[0])
                else:                               # 国内商品：f[8]=最新价
                    px = float(f[8]) if f[8] else float(f[5])
                out[key] = {'name': f[0] if not key.startswith('hf_') else f[-2], 'price': px}
            except Exception:
                pass
    return out

def crypto(symbol='BTC-USDT'):
    try:
        j = json.loads(http('https://www.okx.com/api/v5/market/ticker?instId=' + symbol).decode('utf-8'))
        return float(j['data'][0]['last'])
    except Exception:
        return None

def today():
    return datetime.datetime.now().strftime('%Y-%m-%d')
