'''tools.py - Daftar tool yang boleh dipanggil agen AI di Kali.

Tiap tool punya nama, deskripsi, skema parameter, dan fungsi async.
Target scan dibatasi ke subnet lab (LAB_SUBNETS di .env).
'''
import base64
import ipaddress
import os
import re
import shlex
from dataclasses import dataclass
from typing import Any, Callable


class ToolError(Exception):
    '''Error yang pesannya aman dikirim balik ke AI.'''


@dataclass
class Param:
    type: type
    desc: str
    required: bool = True
    default: Any = None


@dataclass
class Tool:
    name: str
    desc: str
    params: dict
    func: Callable


REGISTRY: dict[str, Tool] = {}


def tool(_tool_name: str, _tool_desc: str, **params: Param):
    def register(func):
        REGISTRY[_tool_name] = Tool(_tool_name, _tool_desc, params, func)
        return func
    return register


# ---------- helper ----------

def qpath(path: str) -> str:
    '''Quote path untuk shell, tapi tetap izinkan ~ di depan.'''
    if path == '~':
        return '"$HOME"'
    if path.startswith('~/'):
        return '"$HOME"/' + shlex.quote(path[2:])
    return shlex.quote(path)


def lab_networks() -> list:
    raw = os.getenv('LAB_SUBNETS', '192.168.56.0/24')
    return [ipaddress.ip_network(n.strip(), strict=False) for n in raw.split(',') if n.strip()]


def ensure_in_lab(target: str) -> list[str]:
    labs = lab_networks()
    allowed = ', '.join(str(n) for n in labs)
    targets = []
    for part in target.replace(',', ' ').split():
        try:
            net = ipaddress.ip_network(part, strict=False)
        except ValueError:
            raise ToolError(f'target harus IP/CIDR, bukan hostname: {part}')
        if not any(net.version == lab.version and net.subnet_of(lab) for lab in labs):
            raise ToolError(f'{part} di luar subnet lab ({allowed})')
        targets.append(part)
    if not targets:
        raise ToolError('target kosong')
    return targets


def validate(t: Tool, params: Any) -> dict:
    if not isinstance(params, dict):
        raise ToolError('params harus object JSON')
    unknown = sorted(set(params) - set(t.params))
    if unknown:
        names = ', '.join(unknown)
        raise ToolError(f'parameter tidak dikenal untuk {t.name}: {names}')
    clean = {}
    for name, p in t.params.items():
        value = params.get(name)
        if value is None or value == '':
            if p.required:
                raise ToolError(f'parameter wajib kosong: {name}')
            clean[name] = p.default
            continue
        try:
            clean[name] = p.type(value)
        except (TypeError, ValueError):
            raise ToolError(f'{name} harus bertipe {p.type.__name__}')
    return clean


# ---------- daftar tool ----------

@tool('system_info', 'Info dasar Kali: hostname, user, IP, kernel, uptime.')
async def system_info(kali):
    return await kali.run('hostname; whoami; ip -brief addr; uname -r; uptime -p', 15)


@tool(
    'shell', 'Jalankan perintah shell di Kali (sudo interaktif belum didukung).',
    cmd=Param(str, 'Perintah shell'),
    timeout=Param(int, 'Batas waktu (detik, maks 1800)', required=False, default=120),
)
async def shell(kali, cmd, timeout):
    return await kali.run(cmd, max(1, min(timeout, 1800)))


@tool(
    'list_dir', 'Lihat isi folder di Kali.',
    path=Param(str, 'Path folder', required=False, default='~'),
)
async def list_dir(kali, path):
    return await kali.run(f'ls -la -- {qpath(path)}', 30)


@tool(
    'read_file', 'Baca file teks di Kali.',
    path=Param(str, 'Path file'),
    max_bytes=Param(int, 'Batas byte yang dibaca', required=False, default=20000),
)
async def read_file(kali, path, max_bytes):
    return await kali.run(f'head -c {max(1, min(max_bytes, 200000))} -- {qpath(path)}', 30)


@tool(
    'write_file', 'Tulis file teks di Kali (menimpa kalau sudah ada).',
    path=Param(str, 'Path file'),
    content=Param(str, 'Isi file'),
)
async def write_file(kali, path, content):
    data = base64.b64encode(content.encode('utf-8')).decode('ascii')
    if len(data) > 100_000:
        raise ToolError('isi file terlalu besar (maks sekitar 75 KB)')
    target = qpath(path)
    cmd = f'mkdir -p -- "$(dirname -- {target})" && printf %s {data} | base64 -d > {target} && echo OK'
    return await kali.run(cmd, 30)


NMAP_PROFILES = {
    'quick': '-T4 -F',
    'service': '-T4 -sV',
    'full': '-T4 -sV -sC -p-',
}


@tool(
    'nmap_scan', 'Scan nmap ke target di subnet lab saja.',
    target=Param(str, 'IP atau CIDR di subnet lab (boleh beberapa, pisahkan spasi)'),
    profile=Param(str, 'quick | service | full', required=False, default='quick'),
    ports=Param(str, 'Port, mis. 22,80,443 atau 1-1000 (opsional)', required=False, default=''),
    timeout=Param(int, 'Batas waktu (detik, maks 1800)', required=False, default=600),
)
async def nmap_scan(kali, target, profile, ports, timeout):
    targets = ensure_in_lab(target)
    flags = NMAP_PROFILES.get(profile)
    if flags is None:
        options = ' | '.join(NMAP_PROFILES)
        raise ToolError(f'profile tidak dikenal, pilih: {options}')
    if ports:
        if not re.fullmatch(r'[0-9,-]+', ports):
            raise ToolError('format ports tidak valid')
        flags = flags.replace(' -F', '').replace(' -p-', '') + f' -p {ports}'
    cmd = f'nmap {flags} ' + ' '.join(targets)
    return await kali.run(cmd, max(1, min(timeout, 1800)))


@tool(
    'report_finding', 'Catat satu temuan ke file laporan OWASP (.md) untuk target. STOP setelah PoC minimal.',
    target=Param(str, 'Nama/host target (jadi nama file laporan)'),
    name=Param(str, 'Nama kerentanan'),
    location=Param(str, 'Lokasi: URL/param/port/file'),
    severity=Param(str, 'Critical | High | Medium | Low | Info'),
    poc=Param(str, 'Bukti: PoC minimal (perintah + cuplikan output)'),
    impact=Param(str, 'Dampak kalau dieksploitasi'),
    recommendation=Param(str, 'Rekomendasi perbaikan'),
    owasp=Param(str, 'Kategori OWASP/CWE (opsional)', required=False, default=''),
)
async def report_finding(kali, target, name, location, severity, poc, impact, recommendation, owasp):
    import report
    try:
        return report.add_finding(target, name, location, severity, poc, impact,
                                  recommendation, owasp=owasp)
    except ValueError as exc:
        raise ToolError(str(exc))


@tool(
    'report_summary', 'Ringkas jumlah temuan per severity untuk target.',
    target=Param(str, 'Nama/host target'),
)
async def report_summary(kali, target):
    import report
    return report.summary(target)


# ---------- dipakai bridge.py ----------

def describe_tools() -> list[dict]:
    out = []
    for t in REGISTRY.values():
        params = {}
        for name, p in t.params.items():
            info = {'type': p.type.__name__, 'required': p.required, 'desc': p.desc}
            if not p.required:
                info['default'] = p.default
            params[name] = info
        out.append({'name': t.name, 'desc': t.desc, 'params': params})
    return out


async def call_tool(kali, name: str, params: Any) -> Any:
    t = REGISTRY.get(name)
    if t is None:
        names = ', '.join(REGISTRY)
        raise ToolError(f'tool tidak dikenal: {name}. Yang tersedia: {names}')
    return await t.func(kali, **validate(t, params))
