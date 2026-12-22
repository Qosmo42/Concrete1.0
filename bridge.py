'''bridge.py - WebSocket -> SSH -> Kali Linux (home lab Snaptgen).

Ekstensi browser konek ke ws://127.0.0.1:8765/?token=<BRIDGE_TOKEN>
lalu kirim JSON: {'id': 1, 'command': 'call', 'params': {'tool': 'system_info'}}
'''
import asyncio
import json
import logging
import os
import secrets
import socket
import time
from urllib.parse import parse_qs, urlparse

import paramiko
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

import tools
import policy
import liveview
from parser import format_result, parse_reply

KALI_HOST = os.getenv('KALI_HOST', '192.168.56.101')
KALI_PORT = int(os.getenv('KALI_PORT', '22'))
KALI_USER = os.getenv('KALI_USER', 'kali')
KALI_KEY = os.getenv('KALI_KEY') or None
KALI_PASSWORD = os.getenv('KALI_PASSWORD') or None
BRIDGE_HOST = os.getenv('BRIDGE_HOST', '127.0.0.1')
BRIDGE_PORT = int(os.getenv('BRIDGE_PORT', '8765'))
BRIDGE_TOKEN = os.getenv('BRIDGE_TOKEN') or secrets.token_urlsafe(24)
CMD_TIMEOUT = int(os.getenv('CMD_TIMEOUT', '120'))
MAX_OUTPUT = int(os.getenv('MAX_OUTPUT', '60000'))
START_MODE = os.getenv('AGENT_MODE', 'manual')

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[logging.StreamHandler(), logging.FileHandler('bridge_audit.log', encoding='utf-8')],
)
log = logging.getLogger('bridge')

COMMANDS = {
    'ping': 'Cek bridge hidup.',
    'list_commands': 'Daftar perintah bridge + daftar tool agen.',
    'call': 'Panggil satu tool. params: tool (str), params (object)',
    'agent_step': 'Parse balasan teks AI, jalankan perintah pertama, balikin feedback teks. params: text (str)',
    'set_mode': 'Ganti mode agen. params: mode (manual|otonom)',
}

hub = liveview.Hub(mode=START_MODE)
# Engagement aktif (scope bug-bounty). None = fallback batas lab subnet.
ACTIVE = {'engagement': None, 'name': ''}


def clip(data: bytes) -> str:
    text = data.decode('utf-8', errors='replace')
    if len(text) > MAX_OUTPUT:
        return text[:MAX_OUTPUT] + f' ...[dipotong, total {len(text)} karakter]'
    return text


class KaliSSH:
    def __init__(self):
        self.client = None
        self.lock = asyncio.Lock()

    def _connect(self):
        if self.client:
            self.client.close()
        client = paramiko.SSHClient()
        client.load_system_host_keys()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())  # cukup untuk lab lokal
        client.connect(
            KALI_HOST, port=KALI_PORT, username=KALI_USER,
            key_filename=KALI_KEY, password=KALI_PASSWORD,
            timeout=10, banner_timeout=10, auth_timeout=10,
        )
        client.get_transport().set_keepalive(30)
        self.client = client
        log.info('SSH tersambung ke %s@%s', KALI_USER, KALI_HOST)

    def _alive(self):
        transport = self.client.get_transport() if self.client else None
        return bool(transport and transport.is_active())

    def _exec(self, cmd: str, timeout: int) -> dict:
        if not self._alive():
            self._connect()
        started = time.monotonic()
        _, stdout, stderr = self.client.exec_command(cmd, timeout=timeout)
        try:
            out, err = stdout.read(), stderr.read()
            code = stdout.channel.recv_exit_status()
            timed_out = False
        except socket.timeout:
            stdout.channel.close()
            out, err, code, timed_out = b'', b'', -1, True
        return {
            'stdout': clip(out),
            'stderr': clip(err),
            'exit_code': code,
            'timed_out': timed_out,
            'duration': round(time.monotonic() - started, 2),
        }

    async def run(self, cmd: str, timeout: int = CMD_TIMEOUT) -> dict:
        async with self.lock:
            return await asyncio.to_thread(self._exec, cmd, timeout)


kali = KaliSSH()


async def run_tool(name: str, params, gated: bool = True) -> tuple:
    '''Jalankan satu tool, kembalikan (ok, result, error).

    gated=True: lewati gerbang policy + live view (dipakai 'call' & 'agent_step').
    '''
    log.info('TOOL %s %s', name, json.dumps(params, ensure_ascii=False)[:500])
    if gated:
        decision = policy.decide(hub.mode, name, params or {}, engagement=ACTIVE['engagement'])
        hub.emit('command', tool=name, params=params)
        if decision['action'] == 'deny':
            hub.emit('note', text=f'DENY: {decision["reason"]}')
            return False, None, f'ditolak policy: {decision["reason"]}'
        if decision['action'] == 'approve':
            hub.emit('note', text=f'Menunggu persetujuan: {decision["reason"]}')
            approved = await hub.request_approval(name, params, decision['reason'])
            if not approved:
                hub.emit('note', text=f'Command {name} DITOLAK operator')
                return False, None, 'ditolak operator'
        else:
            hub.emit('note', text=f'Auto-run: {decision["reason"]}')
    try:
        result = await tools.call_tool(kali, name, params)
    except tools.ToolError as exc:
        log.warning('TOOL %s ditolak: %s', name, exc)
        return False, None, str(exc)
    except Exception as exc:
        log.exception('TOOL %s gagal', name)
        return False, None, f'{type(exc).__name__}: {exc}'
    if isinstance(result, dict) and 'exit_code' in result:
        log.info('TOOL %s exit %s dalam %ss', name, result['exit_code'], result['duration'])
    if gated:
        hub.emit('output', text=format_result(name, True, result, ''))
    return True, result, ''


async def dispatch(raw: str) -> dict:
    try:
        msg = json.loads(raw)
    except json.JSONDecodeError:
        return {'ok': False, 'error': 'JSON tidak valid'}
    if not isinstance(msg, dict) or not isinstance(msg.get('params') or {}, dict):
        return {'ok': False, 'error': 'format pesan harus {command, params}'}
    req_id = msg.get('id')
    command = msg.get('command')
    params = msg.get('params') or {}

    if command == 'ping':
        return {'id': req_id, 'ok': True, 'result': {'pong': True}}

    if command == 'set_mode':
        ok = hub.set_mode(str(params.get('mode', '')))
        return {'id': req_id, 'ok': ok, 'result': {'mode': hub.mode}}

    if command == 'set_engagement':
        import scope
        path = str(params.get('path', '')).strip()
        if not path:
            ACTIVE['engagement'], ACTIVE['name'] = None, ''
            hub.emit('note', text='Engagement dibersihkan -> fallback batas lab')
            return {'id': req_id, 'ok': True, 'result': {'engagement': None}}
        try:
            eng = scope.load_engagement(path)
            eng.check_ack()
        except Exception as exc:
            return {'id': req_id, 'ok': False, 'error': f'{type(exc).__name__}: {exc}'}
        ACTIVE['engagement'], ACTIVE['name'] = eng, eng.name
        hub.emit('note', text=f'Engagement aktif: {eng.name} (scope enforced)')
        return {'id': req_id, 'ok': True, 'result': {'engagement': eng.name}}

    if command == 'list_commands':
        result = {'bridge': COMMANDS, 'tools': tools.describe_tools()}
        return {'id': req_id, 'ok': True, 'result': result}

    if command == 'call':
        ok, result, error = await run_tool(str(params.get('tool', '')), params.get('params') or {})
        return {'id': req_id, 'ok': ok, 'result': result, 'error': error or None}

    if command == 'agent_step':
        parsed = parse_reply(str(params.get('text', '')))
        if parsed['status'] == 'none':
            return {'id': req_id, 'ok': True, 'result': {'status': 'none'}}
        call = parsed['call']
        ok, result, error = await run_tool(call['command'], call['params'])
        feedback = format_result(call['command'], ok, result, error)
        if parsed.get('warning'):
            feedback += '\n[bridge] ' + parsed['warning']
        result = {'status': 'ran', 'call': call, 'tool_ok': ok, 'feedback': feedback}
        return {'id': req_id, 'ok': True, 'result': result}

    return {'id': req_id, 'ok': False, 'error': f'perintah tidak dikenal: {command}'}


async def handler(ws):
    query = parse_qs(urlparse(ws.request.path).query)
    token = query.get('token', [''])[0]
    if not secrets.compare_digest(token, BRIDGE_TOKEN):
        log.warning('Token salah dari %s', ws.remote_address)
        await ws.close(code=4001, reason='unauthorized')
        return
    log.info('Klien tersambung: %s', ws.remote_address)
    try:
        async for raw in ws:
            response = await dispatch(raw)
            await ws.send(json.dumps(response, ensure_ascii=False))
    except ConnectionClosed:
        pass
    finally:
        log.info('Klien putus: %s', ws.remote_address)


async def main():
    if not os.getenv('BRIDGE_TOKEN'):
        print('BRIDGE_TOKEN belum diset, token sementara sesi ini:', BRIDGE_TOKEN)
    await liveview.start(hub)
    log.info('Live view: http://%s:%s', liveview.LIVEVIEW_HOST, liveview.LIVEVIEW_PORT)
    async with serve(handler, BRIDGE_HOST, BRIDGE_PORT, max_size=2**20) as server:
        log.info('Bridge jalan di ws://%s:%s (mode awal: %s)', BRIDGE_HOST, BRIDGE_PORT, hub.mode)
        await server.serve_forever()


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        log.info('Bridge dimatikan')
