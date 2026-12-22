'''Tes integrasi: policy + scope + run_tool (deny tak masuk antrean).'''
import asyncio, os, datetime, yaml
import scope, policy, bridge

# Siapkan engagement ter-ack sementara (resolver palsu via monkeypatch nanti).
d = yaml.safe_load(open('engagements/contoh.yaml', encoding='utf-8'))
d['acknowledged_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
d.pop('acknowledged_hash', None)
d['acknowledged_hash'] = scope.Engagement(dict(d, acknowledged_hash='')).expected_hash()

FAKE = {'api.contoh.com': ['203.0.113.10'], 'a.contoh.com': ['203.0.113.11'],
        'evil.org': ['198.51.100.1']}
resolver = lambda h: FAKE.get(h, (lambda: [h] if _isip(h) else [])())


def _isip(h):
    import ipaddress
    try:
        ipaddress.ip_address(h); return True
    except ValueError:
        return False


eng = scope.Engagement(d, resolver=resolver)

print('== policy.decide dengan engagement ==')
CASES = [
    ('manual', 'nmap_scan', {'target': 'a.contoh.com'}, 'deny'),   # nmap di forbidden_tools
    ('otonom', 'report_finding', {'target': 'x'}, 'run'),          # tool lokal
]
for mode, tool, params, want in CASES:
    got = policy.decide(mode, tool, params, engagement=eng)['action']
    print(f'[{"OK" if got==want else "GAGAL"}] {mode}/{tool} -> {got} (harap {want})')

# Ubah contoh: izinkan nmap supaya bisa tes scope target (hapus dari forbidden)
d2 = yaml.safe_load(open('engagements/contoh.yaml', encoding='utf-8'))
d2['roe']['forbidden_tools'] = []
d2['acknowledged_at'] = d['acknowledged_at']
d2.pop('acknowledged_hash', None)
d2['acknowledged_hash'] = scope.Engagement(dict(d2, acknowledged_hash='')).expected_hash()
eng2 = scope.Engagement(d2, resolver=resolver)

print('\n== scope target (nmap diizinkan RoE) ==')
T = [
    ('otonom', {'target': 'a.contoh.com'}, 'run'),      # in-scope wildcard
    ('manual', {'target': 'a.contoh.com'}, 'approve'),  # in-scope tapi manual
    ('otonom', {'target': 'evil.org'}, 'deny'),         # out-of-scope -> deny
]
for mode, params, want in T:
    got = policy.decide(mode, 'nmap_scan', params, engagement=eng2)['action']
    print(f'[{"OK" if got==want else "GAGAL"}] {mode}/nmap {params["target"]} -> {got} (harap {want})')

print('\n== run_tool: deny tak boleh masuk antrean approval ==')
bridge.ACTIVE['engagement'] = eng2
bridge.hub.set_mode('otonom')


async def go():
    ok, _, err = await bridge.run_tool('nmap_scan', {'target': 'evil.org'})
    print(f'[{"OK" if not ok and not bridge.hub.pending else "GAGAL"}] out-of-scope ok={ok} '
          f'pending={len(bridge.hub.pending)} err={err}')

asyncio.run(go())
bridge.ACTIVE['engagement'] = None
print('\nselesai')
