'''parser.py - Ambil perintah JSON dari balasan teks AI dan format hasilnya balik.

AI diharapkan menulis satu blok per balasan, misalnya:
{"command": "nmap_scan", "params": {"target": "192.168.56.102"}}
Blok boleh dibungkus code fence json atau ditulis polos.
'''
import json

_decoder = json.JSONDecoder()


def extract_commands(text: str) -> list[dict]:
    '''Cari semua object JSON yang punya key command (string).'''
    found = []
    i = 0
    while True:
        start = text.find('{', i)
        if start == -1:
            return found
        try:
            obj, end = _decoder.raw_decode(text, start)
        except json.JSONDecodeError:
            i = start + 1
            continue
        if isinstance(obj, dict) and isinstance(obj.get('command'), str):
            found.append({'command': obj['command'].strip(), 'params': obj.get('params') or {}})
        i = end


def parse_reply(text: str) -> dict:
    '''Satu perintah per balasan: yang pertama dijalankan, sisanya diberi peringatan.'''
    commands = extract_commands(text)
    if not commands:
        return {'status': 'none'}
    result = {'status': 'ok', 'call': commands[0]}
    if len(commands) > 1:
        result['warning'] = f'{len(commands)} perintah ditemukan, hanya yang pertama dijalankan'
    return result


def format_result(name: str, ok: bool, result=None, error: str = '') -> str:
    '''Ubah hasil tool jadi teks untuk ditempel balik ke chat AI.'''
    if not ok:
        return f'Error from {name!r}: {error}'
    if isinstance(result, dict) and 'stdout' in result:
        parts = []
        if result['stdout'].strip():
            parts.append(result['stdout'].rstrip())
        if result.get('stderr', '').strip():
            parts.append('[stderr]\n' + result['stderr'].rstrip())
        if result.get('timed_out'):
            parts.append('[timeout: perintah dihentikan]')
        code, dur = result.get('exit_code'), result.get('duration')
        parts.append(f'[exit {code}, {dur}s]')
        body = '\n'.join(parts)
    elif isinstance(result, str):
        body = result
    else:
        body = json.dumps(result, ensure_ascii=False, indent=2)
    return f'Output of {name!r}:\n{body}'
