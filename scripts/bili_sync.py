# -*- coding: utf-8 -*-
"""哔哩哔哩三账号周更：抓新视频/新动态 -> 抽观点变化 -> 写 digest
用法：python3 bili_sync.py [--days 8] [--max-sub 20]
依赖：data/cookies.txt（SESSDATA）。没有有效登录时降级为「只抓视频标题」。
"""
import os, sys, json, time, gzip, ssl, hashlib, urllib.request, urllib.parse, datetime, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import douzi_lib as L

MIDS = {2582901: '直播号·歆歆念念的斯考特', 519457153: '主号·做多中国的好人豆子', 1936727652: '小号·普通新时代青年'}
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
APP_UA = 'Mozilla/5.0 BiliDroid/7.72.0 (bbcallen@gmail.com) os/android model/Pixel mobi_app/android build/7720200 channel/master innerVer/7720200 osVer/13 network/2'
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
TAB = [46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13,37,48,7,16,24,55,40,61,26,17,0,1,60,51,30,4,22,25,54,21,56,59,6,63,57,62,11,36,20,34,44,52]
TRACK = ['牧原','东瑞','天邦','温氏','神农','巨星','新希望','通威','大全','圣农','京东方','中粮','德康','生猪','能繁','猪价','多晶硅','硅料','金豆','久留美','长鑫','SpaceX','纳指','黄金']

def cookie():
    try:
        return open(os.path.join(L.DATA, 'cookies.txt'), encoding='utf-8').read().strip()
    except Exception:
        return ''

def http(url, headers=None):
    h = {'User-Agent': UA}; h.update(headers or {})
    req = urllib.request.Request(url, headers=h)
    with urllib.request.urlopen(req, timeout=25, context=CTX) as r:
        raw = r.read()
    if raw[:2] == b'\x1f\x8b':
        raw = gzip.decompress(raw)
    return raw.decode('utf-8', 'ignore')

def jget(url, headers=None):
    try:
        return json.loads(http(url, headers))
    except Exception as e:
        return {'code': -1, 'err': str(e)}

def wbi_keys(ck):
    nav = jget('https://api.bilibili.com/x/web-interface/nav', {'Cookie': ck})
    img = nav['data']['wbi_img']['img_url'].split('/')[-1].split('.')[0]
    sub = nav['data']['wbi_img']['sub_url'].split('/')[-1].split('.')[0]
    return ''.join((img + sub)[i] for i in TAB)[:32], nav['data'].get('isLogin')

def signed(base, params, mixin):
    p = dict(params); p['wts'] = int(time.time())
    q = '&'.join('%s=%s' % (k, urllib.parse.quote(str(p[k]))) for k in sorted(p))
    return base + '?' + q + '&w_rid=' + hashlib.md5((q + mixin).encode()).hexdigest()

def app_archive(mid, pn=1):
    APPKEY, SECRET = '1d8b6e7d45233436', '560c52ccd288fed045859ed18bffd973'
    p = {'appkey': APPKEY, 'build': 7720200, 'c_locale': 'zh_CN', 'channel': 'master', 'mobi_app': 'android',
         'platform': 'android', 's_locale': 'zh_CN', 'ts': int(time.time()), 'disable_rcmd': 0,
         'vmid': mid, 'pn': pn, 'ps': 20, 'order': 'pubdate'}
    q = '&'.join(k + '=' + str(p[k]) for k in sorted(p))
    sign = hashlib.md5((q + SECRET).encode()).hexdigest()
    r = jget('https://app.bilibili.com/x/v2/space/archive?' + q + '&sign=' + sign, {'User-Agent': APP_UA})
    items = ((r.get('data') or {}).get('item') or [])
    out = []
    for it in items:
        m = re.search(r'cid=(\d+)', it.get('uri', ''))
        out.append({'aid': it.get('param'), 'cid': int(m.group(1)) if m else None,
                    'title': it.get('title'), 'pubdate': it.get('ctime'), 'duration': it.get('duration')})
    return out

def wbi_archive(mid, mixin, ck, pn=1):
    r = jget(signed('https://api.bilibili.com/x/space/wbi/arc/search',
          {'mid': mid, 'ps': 20, 'pn': pn, 'order': 'pubdate', 'tid': 0, 'keyword': '', 'platform': 'web',
           'web_location': 1550101, 'order_avoided': 'true', 'dm_img_list': '[]',
           'dm_img_str': 'V2ViR0wgMS4w', 'dm_cover_img_str': 'QU5HTEUgSW50ZWw', 'dm_img_inter': '{"ds":[],"wh":[0,0,0],"of":[0,0,0]}'}, mixin), {'Cookie': ck})
    if r.get('code') != 0:
        return None
    out = []
    for v in r['data']['list']['vlist']:
        out.append({'aid': v['aid'], 'cid': None, 'title': v['title'], 'pubdate': v['created'], 'duration': v['length']})
    return out

def get_cid(aid, bvid):
    r = jget('https://api.bilibili.com/x/web-interface/view?aid=%s' % aid, {'Cookie': cookie()})
    if r.get('code') == 0:
        return r['data']['cid']
    return None

def subtitle(aid, cid, ck, mixin=None):
    # 必须用 wbi/v2：未签名的 player/v2 会返回空 url 或别的视频的字幕
    if mixin is None:
        try:
            mixin, _ = wbi_keys(ck)
        except Exception:
            mixin = None
    if mixin:
        r = jget(signed('https://api.bilibili.com/x/player/wbi/v2', {'aid': aid, 'cid': cid}, mixin),
                 {'Cookie': ck, 'Referer': 'https://www.bilibili.com/'})
    else:
        r = jget('https://api.bilibili.com/x/player/v2?aid=%s&cid=%s' % (aid, cid), {'Cookie': ck, 'Referer': 'https://www.bilibili.com/'})
    if r.get('code') != 0:
        return None
    subs = ((r.get('data') or {}).get('subtitle') or {}).get('subtitles') or []
    pick = next((s for s in subs if s.get('lan') == 'ai-zh' and s.get('subtitle_url')), None)         or next((s for s in subs if (s.get('lan') or '').startswith('zh') and s.get('subtitle_url')), None)
    if not pick:
        return None
    try:
        j = json.loads(http('https:' + pick['subtitle_url'], {'User-Agent': UA}))
        return ''.join(b.get('content', '') for b in j.get('body', []))
    except Exception:
        return None

def main():
    days = 8
    if '--days' in sys.argv:
        days = int(sys.argv[sys.argv.index('--days') + 1])
    maxsub = 20
    if '--max-sub' in sys.argv:
        maxsub = int(sys.argv[sys.argv.index('--max-sub') + 1])

    ck = cookie()
    mixin, logged = (None, False)
    if ck:
        try:
            mixin, logged = wbi_keys(ck)
        except Exception:
            mixin, logged = None, False

    state = L.load('bili_state.json', {}) or {}
    now = int(time.time())
    since = now - days * 86400
    digest = {'ts': L.today(), 'logged': bool(logged), 'since': since, 'items': [], 'flags': []}
    new_state = dict(state)

    for mid, label in MIDS.items():
        st = state.get(str(mid), {})
        last_v = st.get('last_pubdate', since)
        last_d = st.get('last_dyn', since)
        vids = []
        try:
            if logged:
                for pn in (1, 2):
                    page = wbi_archive(mid, mixin, ck, pn) or app_archive(mid, pn)
                    vids += page
                    if page and min(v['pubdate'] for v in page) < last_v:
                        break
            else:
                vids = app_archive(mid, 1)
        except Exception as e:
            print('视频抓取失败', mid, e)
            vids = []
        fresh = [v for v in vids if v['pubdate'] > max(last_v, since)]
        fresh.sort(key=lambda x: x['pubdate'])
        sub_count = 0
        for v in fresh:
            item = {'mid': mid, 'account': label, 'type': '视频', 'title': v['title'],
                    'ts': datetime.datetime.fromtimestamp(v['pubdate']).strftime('%Y-%m-%d'),
                    'url': 'https://www.bilibili.com/video/av%s' % v['aid'], 'text': ''}
            if logged and sub_count < maxsub:
                cid = v.get('cid') or get_cid(v['aid'], None)
                if cid:
                    t = subtitle(v['aid'], cid, ck, mixin)
                    if t:
                        item['text'] = t[:8000]; sub_count += 1
                    time.sleep(0.8)
            digest['items'].append(item)
        if fresh:
            new_state.setdefault(str(mid), {})['last_pubdate'] = max(v['pubdate'] for v in fresh)

        # 动态
        if logged:
            try:
                offset = ''
                got = 0
                while got < 30:
                    u = signed('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space',
                               {'offset': offset, 'host_mid': mid, 'timezone_offset': -480,
                                'features': 'itemOpusStyle,opusBigCover', 'web_location': 333.1387}, mixin)
                    r = jget(u, {'Cookie': ck, 'Referer': 'https://space.bilibili.com/%d/dynamic' % mid})
                    if r.get('code') != 0:
                        break
                    items = (r.get('data') or {}).get('items') or []
                    stop = False
                    for it in items:
                        au = (it.get('modules') or {}).get('module_author') or {}
                        dy = (it.get('modules') or {}).get('module_dynamic') or {}
                        ts = int(au.get('pub_ts') or 0)
                        if ts <= max(last_d, since):
                            stop = True; continue
                        desc = dy.get('desc') or {}
                        text = desc.get('text') or ''.join(n.get('text', '') for n in (desc.get('rich_text_nodes') or []))
                        if not text:
                            continue
                        digest['items'].append({'mid': mid, 'account': label, 'type': '动态',
                                                'title': text[:40], 'ts': datetime.datetime.fromtimestamp(ts).strftime('%Y-%m-%d'),
                                                'url': 'https://t.bilibili.com/%s' % it.get('id_str'), 'text': text[:8000]})
                        got += 1
                    if stop or not (r.get('data') or {}).get('has_more'):
                        break
                    offset = (r.get('data') or {}).get('offset', '')
                    time.sleep(1.0)
                if digest['items']:
                    newest = max(int(datetime.datetime.strptime(i['ts'], '%Y-%m-%d').timestamp()) for i in digest['items'] if i['mid'] == mid) if any(i['mid'] == mid for i in digest['items']) else last_d
                    new_state.setdefault(str(mid), {})['last_dyn'] = max(last_d, newest)
            except Exception as e:
                print('动态抓取失败', mid, e)

    # 观点变化标记
    stance = ['买','卖','加仓','减仓','清仓','止损','看多','看空','减持','增持','降级','升级','不买','拿住','清仓']
    for it in digest['items']:
        blob = (it['title'] + ' ' + it.get('text', ''))
        names = [n for n in TRACK if n in blob]
        if names and any(w in blob for w in stance):
            digest['flags'].append({'name': '/'.join(names[:3]), 'account': it['account'], 'type': it['type'],
                                    'ts': it['ts'], 'title': it['title'][:60], 'url': it['url']})

    L.save('bili_state.json', new_state)
    L.save('bili_digest.json', digest)
    print('== B站周更 %s ==' % digest['ts'])
    print('登录态:', '有效' if logged else '无效（只能抓视频标题，动态/字幕缺失）')
    print('新增条目:', len(digest['items']), '| 观点相关:', len(digest['flags']))
    for f in digest['flags'][:10]:
        print(' -', f['ts'], f['name'], '|', f['type'], '|', f['title'])

if __name__ == '__main__':
    main()
