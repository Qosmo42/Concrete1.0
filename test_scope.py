'''Tes presisi matching scope + precedence + ack-hash + expiry.'''
import scope

# Resolver palsu: host -> IP, supaya tes tak menyentuh DNS asli.
FAKE_DNS = {
    'api.contoh.com': ['203.0.113.10'],
    'a.contoh.com': ['203.0.113.11'],
    'contoh.com': ['203.0.113.1'],
    'blog.contoh.com': ['203.0.113.50'],
    'a.b.contoh.com': ['198.51.100.12'],  # di luar CIDR, uji penolakan multi-level murni
    'evil-contoh.com': ['198.51.100.9'],
    'rebind.contoh.com': ['10.0.0.5'],        # in-scope host, tapi resolve ke IP luar
    'host200.contoh.com': ['203.0.113.200'],  # resolve ke IP yang out-of-scope
}


def resolver(host):
    try:
        import ipaddress; ipaddress.ip_address(host); return [host]
    except ValueError:
        return FAKE_DNS.get(host, [])


DATA = {
    'engagement': 'contoh-corp',
    'in_scope': [
        {'asset': '*.contoh.com'},
        {'asset': 'contoh.com'},
        {'asset': 'https://api.contoh.com/v1/*'},
        {'asset': '203.0.113.0/24'},
    ],
    'out_of_scope': [
        {'asset': 'blog.contoh.com'},
        {'asset': 'https://api.contoh.com/v1/admin'},
        {'asset': '203.0.113.200'},
    ],
    'roe': {'forbidden_tools': ['shell', 'nmap_scan']},
}

CASES = [
    # (target, harus_allowed, catatan)
    ('a.contoh.com',                      True,  'subdomain 1 level in-scope'),
    ('contoh.com',                        True,  'apex eksplisit in-scope'),
    ('a.b.contoh.com',                    False, 'multi-level TIDAK match wildcard'),
    ('evil-contoh.com',                   False, 'boundary: evil-contoh != *.contoh.com'),
    ('blog.contoh.com',                   False, 'out-of-scope menang atas wildcard'),
    ('https://api.contoh.com/v1/users',   True,  'URL path in-scope'),
    ('https://api.contoh.com/v1/admin',   False, 'path out-of-scope menang'),
    ('https://api.contoh.com/v2/users',   False, 'path di luar /v1/* & bukan wildcard host cocok? cek'),
    ('203.0.113.10',                      True,  'IP dalam CIDR'),
    ('203.0.113.200',                     False, 'IP out-of-scope'),
    ('host200.contoh.com',                False, 'host in-scope tapi resolve ke IP out-of-scope'),
    ('notlisted.org',                     False, 'default deny'),
]


def run():
    eng = scope.Engagement(DATA, resolver=resolver)
    fails = 0
    for target, want, note in CASES:
        d = eng.classify(target)
        ok = d.allowed == want
        fails += not ok
        mark = 'OK ' if ok else 'GAGAL'
        print(f'[{mark}] {target:34} allowed={d.allowed!s:5} (harap {want!s:5}) | {d.reason}')
    # tool RoE
    print('tool shell  :', eng.check_tool('shell').allowed, '(harap False)')
    print('tool report_finding:', eng.check_tool('report_finding').allowed, '(harap True)')

    # ack-hash & expiry
    print('\n-- ack & expiry --')
    try:
        eng.check_ack()
    except scope.ScopeError as e:
        print('belum di-ack ->', e)
    DATA['acknowledged_hash'] = eng.expected_hash()
    eng2 = scope.Engagement(DATA, resolver=resolver)
    try:
        eng2.check_ack(); print('ack valid -> OK')
    except scope.ScopeError as e:
        print('harusnya valid tapi:', e); fails += 1
    DATA['in_scope'].append({'asset': 'tambahan.contoh.com'})
    eng3 = scope.Engagement(DATA, resolver=resolver)
    try:
        eng3.check_ack(); print('GAGAL: file berubah tapi ack masih lolos'); fails += 1
    except scope.ScopeError as e:
        print('file berubah setelah ack ->', e)

    print('\n', 'SEMUA LOLOS' if not fails else f'{fails} GAGAL')


if __name__ == '__main__':
    run()
