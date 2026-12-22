'''Tes policy + gerbang approval, tanpa WebSocket (panggil run_tool langsung).'''
import asyncio

import bridge
import policy


def test_policy_table():
    cases = [
        ('manual', 'system_info', {}, 'approve'),
        ('otonom', 'system_info', {}, 'run'),
        ('otonom', 'nmap_scan', {'target': '192.168.56.102'}, 'run'),
        ('otonom', 'nmap_scan', {'target': '45.33.32.156'}, 'approve'),
        ('otonom', 'shell', {'cmd': 'id'}, 'approve'),
    ]
    for mode, tool, params, want in cases:
        got = policy.decide(mode, tool, params)['action']
        mark = 'OK' if got == want else 'SALAH'
        print(f'[{mark}] {mode:7} {tool:12} -> {got} (harap {want})')
        assert got == want


async def auto_approver(approve: bool, delay=0.05):
    '''Tunggu ada pending lalu resolve, meniru klik Run/Tolak.'''
    for _ in range(100):
        await asyncio.sleep(delay)
        if bridge.hub.pending:
            cid = next(iter(bridge.hub.pending))
            bridge.hub.resolve(cid, approve)
            return


async def test_gate():
    bridge.hub.set_mode('otonom')
    # lab -> auto run, tak perlu approver
    ok, *_ = await bridge.run_tool('nmap_scan', {'target': '192.168.56.101', 'ports': '22'})
    print('[lab/otonom] auto-run ok =', ok); assert ok

    # luar lab -> perlu approval; kita approve
    task = asyncio.create_task(auto_approver(True))
    ok, *_ = await bridge.run_tool('nmap_scan', {'target': '192.168.56.101', 'ports': '80'})
    await task
    print('[lab/approve-mu] seharusnya auto-run, ok =', ok); assert ok

    # shell di otonom -> wajib approval; kita tolak
    task = asyncio.create_task(auto_approver(False))
    ok, _, err = await bridge.run_tool('shell', {'cmd': 'id'})
    await task
    print('[shell/ditolak] ok =', ok, '| err =', err); assert not ok

    bridge.hub.set_mode('manual')
    task = asyncio.create_task(auto_approver(True))
    ok, *_ = await bridge.run_tool('system_info', {})
    await task
    print('[manual/approve] system_info ok =', ok); assert ok


test_policy_table()
asyncio.run(test_gate())
print('\nSEMUA TES POLICY LOLOS')
