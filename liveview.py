'''liveview.py - Live view read-only + panel approve/tolak + toggle mode.

HTTP di 127.0.0.1:17614 (LIVEVIEW_PORT):
  GET  /            -> halaman pantau (command, output, tombol Run/Tolak, toggle mode)
  GET  /events      -> Server-Sent Events: push log & command pending real-time
  GET  /state       -> snapshot JSON (mode, pending, log terakhir)
  POST /mode        -> {mode: manual|otonom}
  POST /decide      -> {id, action: run|reject}
'''
import asyncio
import json
import os
import time
from collections import deque

from aiohttp import web

LIVEVIEW_HOST = os.getenv('LIVEVIEW_HOST', '127.0.0.1')
LIVEVIEW_PORT = int(os.getenv('LIVEVIEW_PORT', '17614'))


class Hub:
    '''State bersama antara bridge dan live view.'''

    def __init__(self, mode='manual'):
        self.mode = mode if mode in ('manual', 'otonom') else 'manual'
        self.log = deque(maxlen=500)
        self.pending = {}
        self._futures = {}
        self._subs = set()
        self._seq = 0

    def emit(self, kind, **data):
        event = {'kind': kind, 'ts': round(time.time(), 3), **data}
        if kind in ('command', 'output', 'note'):
            self.log.append(event)
        self._broadcast(event)

    async def request_approval(self, tool, params, reason):
        self._seq += 1
        cid = self._seq
        item = {'id': cid, 'tool': tool, 'params': params, 'reason': reason, 'ts': round(time.time(), 3)}
        self.pending[cid] = item
        loop = asyncio.get_running_loop()
        fut = loop.create_future()
        self._futures[cid] = fut
        self._broadcast({'kind': 'pending', **item})
        try:
            return await fut
        finally:
            self.pending.pop(cid, None)
            self._futures.pop(cid, None)

    def resolve(self, cid, approved):
        fut = self._futures.get(cid)
        if fut and not fut.done():
            fut.set_result(approved)
            self._broadcast({'kind': 'resolved', 'id': cid, 'approved': approved})
            return True
        return False

    def set_mode(self, mode):
        if mode in ('manual', 'otonom'):
            self.mode = mode
            self._broadcast({'kind': 'mode', 'mode': mode})
            return True
        return False

    def _broadcast(self, event):
        data = json.dumps(event, ensure_ascii=False)
        for q in list(self._subs):
            try:
                q.put_nowait(data)
            except asyncio.QueueFull:
                pass

    def subscribe(self):
        q = asyncio.Queue(maxsize=1000)
        self._subs.add(q)
        return q

    def unsubscribe(self, q):
        self._subs.discard(q)

    def snapshot(self):
        return {'mode': self.mode, 'pending': list(self.pending.values()), 'log': list(self.log)}


async def index(request):
    return web.Response(text=PAGE, content_type='text/html')


async def state(request):
    return web.json_response(request.app['hub'].snapshot())


async def events(request):
    hub = request.app['hub']
    resp = web.StreamResponse()
    resp.headers['Content-Type'] = 'text/event-stream'
    resp.headers['Cache-Control'] = 'no-cache'
    await resp.prepare(request)
    q = hub.subscribe()
    try:
        await resp.write(f'data: {json.dumps({"kind": "snapshot", **hub.snapshot()})}\n\n'.encode())
        while True:
            data = await q.get()
            await resp.write(f'data: {data}\n\n'.encode())
    except (ConnectionResetError, asyncio.CancelledError):
        pass
    finally:
        hub.unsubscribe(q)
    return resp


async def set_mode(request):
    body = await request.json()
    ok = request.app['hub'].set_mode(body.get('mode'))
    return web.json_response({'ok': ok})


async def decide(request):
    body = await request.json()
    action = body.get('action')
    ok = request.app['hub'].resolve(int(body.get('id', 0)), action == 'run')
    return web.json_response({'ok': ok})


def make_app(hub: Hub) -> web.Application:
    app = web.Application()
    app['hub'] = hub
    app.add_routes([
        web.get('/', index),
        web.get('/state', state),
        web.get('/events', events),
        web.post('/mode', set_mode),
        web.post('/decide', decide),
    ])
    return app


async def start(hub: Hub):
    runner = web.AppRunner(make_app(hub))
    await runner.setup()
    site = web.TCPSite(runner, LIVEVIEW_HOST, LIVEVIEW_PORT)
    await site.start()
    return runner


PAGE = r'''<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Snaptgen Live</title><style>
:root{--bg:#0d1117;--panel:#161b22;--border:#30363d;--fg:#e6edf3;--mut:#8b949e;
--grn:#3fb950;--red:#f85149;--amb:#d29922;--acc:#58a6ff}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;
background:var(--bg);color:var(--fg)}
header{display:flex;align-items:center;gap:16px;padding:12px 20px;border-bottom:1px solid var(--border);
background:var(--panel);position:sticky;top:0}
h1{font-size:15px;margin:0;font-weight:600;letter-spacing:.3px}
.dot{width:9px;height:9px;border-radius:50%;background:var(--red);box-shadow:0 0 6px var(--red)}
.dot.on{background:var(--grn);box-shadow:0 0 6px var(--grn)}
.grow{flex:1}
.seg{display:flex;border:1px solid var(--border);border-radius:7px;overflow:hidden}
.seg button{background:transparent;color:var(--mut);border:0;padding:6px 14px;cursor:pointer;font:inherit}
.seg button.sel{background:var(--acc);color:#0d1117;font-weight:600}
main{display:grid;grid-template-columns:1fr 360px;gap:16px;padding:16px;max-width:1200px;margin:0 auto}
.card{background:var(--panel);border:1px solid var(--border);border-radius:10px;overflow:hidden}
.card h2{font-size:12px;text-transform:uppercase;letter-spacing:.8px;color:var(--mut);
margin:0;padding:10px 14px;border-bottom:1px solid var(--border)}
#log{height:calc(100vh - 160px);overflow:auto;padding:8px 14px}
.row{padding:7px 0;border-bottom:1px solid #21262d}
.row:last-child{border:0}
.cmd{color:var(--acc)}.out{color:var(--fg);white-space:pre-wrap;word-break:break-word}
.note{color:var(--amb)}.ts{color:var(--mut);font-size:11px}
#pend{padding:10px 14px;display:flex;flex-direction:column;gap:10px}
.pitem{border:1px solid var(--amb);border-radius:8px;padding:10px}
.pitem .tool{color:var(--amb);font-weight:600}
.pitem .why{color:var(--mut);font-size:12px;margin:4px 0 8px}
.pitem pre{background:#0d1117;border:1px solid var(--border);border-radius:6px;padding:8px;
margin:0 0 8px;overflow:auto;max-height:160px}
.btns{display:flex;gap:8px}
.btns button{flex:1;border:0;border-radius:6px;padding:8px;cursor:pointer;font:inherit;font-weight:600}
.run{background:var(--grn);color:#0d1117}.rej{background:var(--red);color:#fff}
.empty{color:var(--mut);padding:10px 14px;font-size:13px}
</style></head><body>
<header><span id="dot" class="dot"></span><h1>SNAPTGEN &middot; LIVE</h1><span class="grow"></span>
<span class="ts" id="modelbl">mode</span>
<div class="seg"><button id="m-manual" onclick="setMode('manual')">manual</button>
<button id="m-otonom" onclick="setMode('otonom')">otonom</button></div></header>
<main>
<section class="card"><h2>Command &amp; Output</h2><div id="log"></div></section>
<section class="card"><h2>Menunggu persetujuan</h2><div id="pend"><div class="empty">Tidak ada.</div></div></section>
</main>
<script>
const log=document.getElementById('log'),pend=document.getElementById('pend'),dot=document.getElementById('dot');
const pending=new Map();let mode='manual';
function esc(s){return (s??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));}
function t(ts){return new Date(ts*1000).toLocaleTimeString('id-ID');}
function addRow(cls,label,body,ts){const d=document.createElement('div');d.className='row';
d.innerHTML=`<span class="ts">${t(ts)}</span> <span class="${cls}">${esc(label)}</span>`+
(body?`<div class="out">${esc(body)}</div>`:'');log.appendChild(d);log.scrollTop=log.scrollHeight;}
function renderMode(){document.getElementById('m-manual').classList.toggle('sel',mode==='manual');
document.getElementById('m-otonom').classList.toggle('sel',mode==='otonom');
dot.classList.toggle('on',mode==='otonom');document.getElementById('modelbl').textContent=mode;}
function renderPending(){pend.innerHTML='';if(!pending.size){pend.innerHTML='<div class="empty">Tidak ada.</div>';return;}
for(const p of pending.values()){const el=document.createElement('div');el.className='pitem';
el.innerHTML=`<div class="tool">${esc(p.tool)}</div><div class="why">${esc(p.reason||'')}</div>`+
`<pre>${esc(JSON.stringify(p.params,null,2))}</pre>`+
`<div class="btns"><button class="run" onclick="decide(${p.id},'run')">Run</button>`+
`<button class="rej" onclick="decide(${p.id},'reject')">Tolak</button></div>`;pend.appendChild(el);}}
async function setMode(m){await fetch('/mode',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:m})});}
async function decide(id,action){await fetch('/decide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action})});}
function handle(e){
if(e.kind==='snapshot'){mode=e.mode;renderMode();pending.clear();(e.pending||[]).forEach(p=>pending.set(p.id,p));renderPending();
(e.log||[]).forEach(ev=>applyLog(ev));return;}
if(e.kind==='mode'){mode=e.mode;renderMode();return;}
if(e.kind==='pending'){pending.set(e.id,e);renderPending();return;}
if(e.kind==='resolved'){pending.delete(e.id);renderPending();
addRow('note',e.approved?'[disetujui]':'[ditolak]','',e.ts||Date.now()/1000);return;}
applyLog(e);}
function applyLog(e){if(e.kind==='command')addRow('cmd','$ '+(e.tool||'')+' '+JSON.stringify(e.params||{}),'',e.ts);
else if(e.kind==='output')addRow('out','',e.text,e.ts);
else if(e.kind==='note')addRow('note',e.text,'',e.ts);}
const es=new EventSource('/events');es.onmessage=ev=>handle(JSON.parse(ev.data));
es.onerror=()=>dot.classList.remove('on');
</script></body></html>'''
