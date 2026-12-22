import os, datetime, yaml, scope

d = yaml.safe_load(open('engagements/contoh.yaml', encoding='utf-8'))
d['acknowledged_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
d.pop('acknowledged_hash', None)
d['acknowledged_hash'] = scope.Engagement(dict(d, acknowledged_hash='')).expected_hash()
open('engagements/_tmp.yaml', 'w', encoding='utf-8').write(
    yaml.safe_dump(d, sort_keys=False, allow_unicode=True))

e = scope.load_engagement('engagements/_tmp.yaml', resolver=lambda h: ['203.0.113.1'])
e.check_ack()
print('[OK] ack valid lolos check_ack')

# ubah file setelah ack -> harus gagal
d['in_scope'].append({'asset': 'nakal.contoh.com'})
open('engagements/_tmp.yaml', 'w', encoding='utf-8').write(
    yaml.safe_dump(d, sort_keys=False, allow_unicode=True))
e2 = scope.load_engagement('engagements/_tmp.yaml', resolver=lambda h: ['203.0.113.1'])
try:
    e2.check_ack()
    print('[GAGAL] file diubah tapi masih lolos')
except scope.ScopeError as exc:
    print('[OK] file diubah -> ditolak:', exc)

os.remove('engagements/_tmp.yaml')
print('cleanup ok')
