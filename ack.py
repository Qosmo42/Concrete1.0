'''ack.py - Tandatangani (acknowledge) sebuah engagement setelah baca RoE.

Pakai: python ack.py engagements/<file>.yaml

Menampilkan scope + RoE, minta konfirmasi, lalu mengisi acknowledged_at dan
acknowledged_hash (SHA256 dari seluruh isi file minus field hash). Mengubah
file setelah ini membuat hash tak cocok -> scope.py menolak sampai di-ack ulang.
'''
import datetime
import sys
from pathlib import Path

import yaml

import scope


def main(path_str: str) -> int:
    path = Path(path_str)
    if not path.exists():
        print('File tidak ada:', path)
        return 1
    data = yaml.safe_load(path.read_text(encoding='utf-8'))
    if not isinstance(data, dict):
        print('Format engagement tidak valid.')
        return 1

    print(f"\nEngagement : {data.get('engagement')}")
    print(f"Platform   : {data.get('platform')}  {data.get('program_url', '')}")
    print(f"Expires    : {data.get('expires_at', '-')}")
    print('\nIN-SCOPE:')
    for a in data.get('in_scope', []):
        print('  +', a.get('asset') if isinstance(a, dict) else a)
    print('OUT-OF-SCOPE:')
    for a in data.get('out_of_scope', []):
        print('  -', a.get('asset') if isinstance(a, dict) else a)
    roe = data.get('roe') or {}
    print('\nRoE:')
    for k, v in roe.items():
        print(f'  {k}: {v}')

    print('\nDengan ack ini kamu menyatakan: scope di atas BENAR dan kamu PUNYA izin')
    print('menguji aset in-scope (program resmi / lab milik sendiri), serta akan')
    print('mematuhi RoE. Ketik persis: SAYA SETUJU')
    try:
        answer = input('> ').strip()
    except (EOFError, KeyboardInterrupt):
        print('\nDibatalkan.')
        return 1
    if answer != 'SAYA SETUJU':
        print('Tidak di-ack (jawaban tak cocok).')
        return 1

    data['acknowledged_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
    data.pop('acknowledged_hash', None)
    eng = scope.Engagement(dict(data, acknowledged_hash=''))
    data['acknowledged_hash'] = eng.expected_hash()
    path.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding='utf-8')
    print('\nOK. acknowledged_hash terisi. Engagement siap dipakai.')
    print('Ingat: mengubah file ini setelah ack -> wajib jalankan ack.py lagi.')
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 2:
        print('Pakai: python ack.py engagements/<file>.yaml')
        sys.exit(1)
    sys.exit(main(sys.argv[1]))
