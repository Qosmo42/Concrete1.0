'''report.py - Kumpulkan temuan jadi file laporan Markdown terstruktur (format OWASP).

AI memanggil tool report_finding sekali per temuan. Bridge menyimpan ke
reports/laporan-<target>-<tanggal>.md. Ini tool LOKAL (nulis di Windows).
'''
import datetime
import re
from pathlib import Path

REPORT_DIR = Path('reports')
SEVERITIES = ('Critical', 'High', 'Medium', 'Low', 'Info')
_ORDER = {s: i for i, s in enumerate(SEVERITIES)}
_BADGE = {
    'Critical': '\U0001F534', 'High': '\U0001F7E0', 'Medium': '\U0001F7E1',
    'Low': '\U0001F535', 'Info': '\u26AA',
}


def _slug(text: str) -> str:
    text = re.sub(r'[^a-zA-Z0-9]+', '-', (text or 'target').strip()).strip('-').lower()
    return text or 'target'


def _norm_sev(value: str) -> str:
    value = (value or '').strip().capitalize()
    return value if value in SEVERITIES else 'Info'


def _report_path(target: str) -> Path:
    today = datetime.date.today().isoformat()
    return REPORT_DIR / f'laporan-{_slug(target)}-{today}.md'


def add_finding(target, name, location, severity, poc, impact, recommendation,
                owasp='', **_ignore) -> dict:
    '''Tambah satu temuan ke file laporan target (dibuat kalau belum ada).'''
    if not (name and location):
        raise ValueError('name dan location wajib diisi')
    severity = _norm_sev(severity)
    REPORT_DIR.mkdir(exist_ok=True)
    path = _report_path(target)
    new_file = not path.exists()
    now = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

    if new_file:
        header = (
            f'# Laporan Pentest - {target}\n\n'
            f'> Dibuat {now} - home lab Snaptgen. '
            f'Exploit hanya untuk membuktikan, bukan merusak.\n\n'
            f'---\n\n'
        )
        path.write_text(header, encoding='utf-8')

    existing = path.read_text(encoding='utf-8')
    count = existing.count('\n## ') + 1
    badge = _BADGE.get(severity, '')
    owasp_line = f'- **Kategori:** {owasp}\n' if owasp else ''
    block = (
        f'## {count}. {name}\n\n'
        f'- **Tingkat bahaya:** {badge} {severity}\n'
        f'- **Lokasi:** `{location}`\n'
        f'{owasp_line}'
        f'- **Waktu:** {now}\n\n'
        f'**Bukti (PoC):**\n\n```\n{(poc or "-").strip()}\n```\n\n'
        f'**Dampak:**\n\n{(impact or "-").strip()}\n\n'
        f'**Rekomendasi perbaikan:**\n\n{(recommendation or "-").strip()}\n\n'
        f'---\n\n'
    )
    path.write_text(existing + block, encoding='utf-8')
    return {'file': str(path), 'finding_no': count, 'severity': severity, 'created': new_file}


def summary(target: str) -> dict:
    '''Hitung jumlah temuan per severity dari file laporan target.'''
    path = _report_path(target)
    if not path.exists():
        return {'file': None, 'total': 0, 'by_severity': {}}
    text = path.read_text(encoding='utf-8')
    counts = {}
    for sev in SEVERITIES:
        n = len(re.findall(rf'Tingkat bahaya:\*\* \S* {sev}\b', text))
        if n:
            counts[sev] = n
    return {'file': str(path), 'total': sum(counts.values()), 'by_severity': counts}
