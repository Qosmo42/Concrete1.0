'''policy.py - Keputusan: command boleh jalan sendiri, atau wajib di-approve manusia.

Aturan:
- mode 'manual'  -> semua command wajib approve (rem Run/Tolak penuh).
- mode 'otonom'  -> auto-run HANYA untuk target di range lab; selain itu wajib approve.
                    tool 'shell' selalu wajib approve (target tak bisa diverifikasi).
Target bebas tetap boleh di mode manual: manusia approve tiap command.
'''
import ipaddress
import os
import re

MODES = ('manual', 'otonom')

# Tool yang punya parameter target jaringan -> nama paramnya.
TARGET_PARAM = {'nmap_scan': 'target'}
# Tool yang tidak menyentuh jaringan eksternal (hanya kotak Kali sendiri).
LOCAL_TOOLS = {'system_info', 'list_dir', 'read_file', 'write_file'}

_IP_RE = re.compile(r'\b(?:\d{1,3}\.){3}\d{1,3}(?:/\d{1,2})?\b')


def lab_networks():
    raw = os.getenv('LAB_SUBNETS', '192.168.56.0/24')
    nets = []
    for part in raw.split(','):
        part = part.strip()
        if part:
            try:
                nets.append(ipaddress.ip_network(part, strict=False))
            except ValueError:
                pass
    return nets


def _in_lab(token: str) -> bool:
    try:
        net = ipaddress.ip_network(token, strict=False)
    except ValueError:
        return False
    return any(net.version == lab.version and net.subnet_of(lab) for lab in lab_networks())


def classify_target(raw: str) -> str:
    '''Kembalikan 'lab' | 'luar' | 'kosong' untuk sebuah string target.'''
    ips = _IP_RE.findall(raw or '')
    if not ips:
        # tidak ada IP (hostname/URL) -> anggap di luar lab
        return 'luar' if (raw or '').strip() else 'kosong'
    return 'lab' if all(_in_lab(ip) for ip in ips) else 'luar'


# Tool lokal yang menulis laporan di sisi Windows (tak menyentuh target).
REPORT_TOOLS = {'report_finding', 'report_summary'}


def decide(mode: str, tool: str, params: dict, engagement=None) -> dict:
    '''Kembalikan {'action': 'run'|'approve'|'deny', 'reason': str}.

    engagement: objek scope.Engagement yang sudah di-ack, atau None (fallback lab).
    'deny' = ditolak keras (di luar scope / dilarang RoE), tak bisa di-approve manusia.
    '''
    if mode not in MODES:
        mode = 'manual'
    params = params or {}

    # Tool lokal (kotak Kali sendiri / tulis laporan) tak terikat scope target.
    if tool in LOCAL_TOOLS or tool in REPORT_TOOLS:
        if mode == 'manual':
            return {'action': 'approve', 'reason': 'mode manual: wajib approve'}
        return {'action': 'run', 'reason': 'tool lokal, tak menyentuh target'}

    if engagement is not None:
        return _decide_scoped(mode, tool, params, engagement)
    return _decide_lab(mode, tool, params)


def _decide_scoped(mode, tool, params, eng) -> dict:
    '''Keputusan saat ada engagement ter-ack. Scope = penentu keras.'''
    import scope
    # 1) RoE: tool yang dilarang -> deny
    td = eng.check_tool(tool)
    if not td.allowed:
        return {'action': 'deny', 'reason': td.reason}
    # 2) ack & expiry masih valid?
    try:
        eng.check_ack()
    except scope.ScopeError as exc:
        return {'action': 'deny', 'reason': str(exc)}
    # 3) target harus in-scope
    param = TARGET_PARAM.get(tool)
    target = str(params.get(param, '')) if param else ''
    if not target:
        return {'action': 'deny', 'reason': 'target kosong, tak bisa dicek scope'}
    d = eng.classify(target)
    if not d.allowed:
        return {'action': 'deny', 'reason': d.reason}
    # in-scope -> ikuti mode
    if mode == 'manual':
        return {'action': 'approve', 'reason': f'in-scope ({d.matched}); mode manual wajib approve'}
    return {'action': 'run', 'reason': f'in-scope ({d.matched}); mode otonom'}


def _decide_lab(mode, tool, params) -> dict:
    '''Fallback tanpa engagement: batas lab subnet (perilaku lama).'''
    if mode == 'manual':
        return {'action': 'approve', 'reason': 'mode manual: semua command wajib approve'}
    if tool == 'shell':
        return {'action': 'approve', 'reason': 'shell target tak terverifikasi, wajib approve'}
    param = TARGET_PARAM.get(tool)
    if not param:
        return {'action': 'approve', 'reason': f'tool {tool} tak dikenal policy, wajib approve'}
    kind = classify_target(str(params.get(param, '')))
    if kind == 'lab':
        return {'action': 'run', 'reason': 'target di range lab'}
    if kind == 'luar':
        return {'action': 'approve', 'reason': 'target di luar lab, wajib approve'}
    return {'action': 'approve', 'reason': 'target kosong, wajib approve'}
