'''Tes end-to-end bridge + tools + parser.'''
import asyncio
import json

from websockets.asyncio.client import connect
from websockets.asyncio.server import serve

import bridge

FENCE = '`' * 3
AI_REPLY = (
    'Oke, aku cek hostname dulu.\n' + FENCE + 'json\n'
    + json.dumps({'command': 'read_file', 'params': {'path': '/etc/hostname'}})
    + '\n' + FENCE
)

TESTS = [
    ('list_commands', {}),
    ('call', {'tool': 'system_info'}),
    ('call', {'tool': 'nmap_scan', 'params': {'target': '8.8.8.8'}}),
    ('call', {'tool': 'nmap_scan', 'params': {'target': '192.168.56.101', 'ports': '22'}}),
    ('call', {'tool': 'ngawur'}),
    ('agent_step', {'text': AI_REPLY}),
    ('agent_step', {'text': 'Halo, belum ada perintah di sini.'}),
]


def show(command, resp):
    result = resp.get('result')
    if command == 'list_commands' and resp.get('ok'):
        print('tools:', [t['name'] for t in result['tools']])
    elif isinstance(result, dict) and 'feedback' in result:
        print(result['feedback'])
    else:
        print(json.dumps(resp, ensure_ascii=False)[:400])


async def main():
    async with serve(bridge.handler, '127.0.0.1', 0) as server:
        port = server.sockets[0].getsockname()[1]
        url = f'ws://127.0.0.1:{port}/?token={bridge.BRIDGE_TOKEN}'
        async with connect(url) as ws:
            for i, (command, params) in enumerate(TESTS, start=1):
                await ws.send(json.dumps({'id': i, 'command': command, 'params': params}))
                resp = json.loads(await ws.recv())
                print(f'--- [{i}] {command} {json.dumps(params)[:80]}')
                show(command, resp)


asyncio.run(main())
