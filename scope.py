'''scope.py - Scope enforcer gaya bug bounty (HackerOne/Bugcrowd).

Default DENY. Out-of-scope menang atas in-scope. Keputusan per aset:
  cek out_of_scope -> cek in_scope -> kalau tak ada yang cocok: DENY.

Engagement dimuat dari file YAML (lihat engagements/contoh.yaml). Scope diubah
menjadi matcher {scheme, host, port, path_prefix} atau IP/CIDR. Hostname
di-resolve SAAT request (bukan saat load) untuk menangkap DNS rebinding.

CATATAN BATAS (jujur): kelas ini MEMUTUSKAN boleh/tolak. Penegakan rate-limit,
PII-stop, body-size hanya berlaku untuk HTTP client yang kita kendalikan.
Tool mentah (shell, nmap) tidak lewat sini per-request; untuk itu hanya ada
forbidden_tools (tolak sebelum jalan).
'''
import hashlib
import ipaddress
import re
import socket
from dataclasses import dataclass, field
from urllib.parse import urlsplit

DEFAULT_PORT = {'http': 80, 'https': 443, '': None}


class ScopeError(Exception):
    '''Pesan aman untuk dikirim balik ke AI/operator.'''


@dataclass
class Decision:
    allowed: bool
    reason: str
    matched: str = ''


def host_in_suffix(host: str, pattern: str, wildcard: bool) -> bool:
    '''Boundary-safe host match.

    wildcard=False: cocok hanya kalau host == pattern (apex only).
    wildcard=True (*.pat): cocok SATU label di depan pattern, bukan apex,
                           bukan multi-level. contoh *.acme.com:
                           a.acme.com OK; acme.com TIDAK; a.b.acme.com TIDAK.
    '''
    host = host.lower().rstrip('.')
    pattern = pattern.lower().rstrip('.')
    if not wildcard:
        return host == pattern
    if not host.endswith('.' + pattern):
        return False
    label = host[: -(len(pattern) + 1)]
    return bool(label) and '.' not in label


@dataclass
class AssetMatcher:
    raw: str
    kind: str = ''            # 'net' | 'host'
    network: object = None    # ip_network kalau kind == net
    scheme: str = ''
    wildcard: bool = False
    host: str = ''
    port: int = None
    path_prefix: str = ''

    @classmethod
    def parse(cls, raw: str) -> 'AssetMatcher':
        raw = str(raw).strip()
        # IP / CIDR?
        try:
            net = ipaddress.ip_network(raw, strict=False)
            return cls(raw=raw, kind='net', network=net)
        except ValueError:
            pass
        scheme = host = path_prefix = ''
        port = None
        if '://' in raw:
            u = urlsplit(raw)
            scheme = u.scheme
            host = u.hostname or ''
            port = u.port or DEFAULT_PORT.get(scheme)
            path = u.path or ''
            path_prefix = (path[:-1] if path.endswith('*') else path).rstrip('/')
        else:
            hostport = raw
            if hostport.count(':') == 1:
                hostport, p = hostport.split(':')
                port = int(p) if p.isdigit() else None
            host = hostport
        wildcard = host.startswith('*.')
        if wildcard:
            host = host[2:]
        return cls(raw=raw, kind='host', scheme=scheme, wildcard=wildcard,
                   host=host, port=port, path_prefix=path_prefix)

    def host_matches(self, host: str) -> bool:
        '''Cek host saja (abaikan scheme/port/path). Untuk matcher kind=host.'''
        return self.kind == 'host' and host_in_suffix(host, self.host, self.wildcard)

    def matches(self, scheme, host, port, path, resolved_ips) -> bool:
        if self.kind == 'net':
            # cocok kalau salah satu IP hasil resolve ada di network
            return any(
                ip.version == self.network.version and ip in self.network
                for ip in resolved_ips
            )
        if self.scheme and scheme and self.scheme != scheme:
            return False
        if not host_in_suffix(host, self.host, self.wildcard):
            return False
        if self.port is not None:
            eff = port or DEFAULT_PORT.get(scheme)
            if eff != self.port:
                return False
        if self.path_prefix:
            norm = (path or '/').rstrip('/') or '/'
            if not (norm == self.path_prefix or norm.startswith(self.path_prefix + '/')):
                return False
        return True


@dataclass
class RoE:
    max_rps: float = 2
    max_concurrent: int = 2
    max_requests_per_host: int = 500
    allowed_methods: list = field(default_factory=lambda: ['GET', 'HEAD', 'OPTIONS'])
    forbidden_tools: list = field(default_factory=list)
    forbidden_paths: list = field(default_factory=list)
    max_body_bytes: int = 4096
    stop_on_pii: bool = True
    read_only: bool = True


def canonical_bytes(data: dict) -> bytes:
    '''Serialisasi stabil untuk hashing ack (urutan key diabaikan).'''
    import json
    clean = {k: v for k, v in data.items() if k != 'acknowledged_hash'}
    return json.dumps(clean, sort_keys=True, ensure_ascii=False, default=str).encode('utf-8')


class Engagement:
    def __init__(self, data: dict, resolver=None):
        self.name = data.get('engagement', 'tanpa-nama')
        self.platform = data.get('platform', '')
        self.expires_at = data.get('expires_at', '')
        self.acknowledged_hash = data.get('acknowledged_hash', '')
        self._data = data
        self.resolver = resolver or (lambda h: _default_resolve(h))
        self.in_scope = [AssetMatcher.parse(a['asset'] if isinstance(a, dict) else a)
                         for a in data.get('in_scope', [])]
        self.out_scope = [AssetMatcher.parse(a['asset'] if isinstance(a, dict) else a)
                          for a in data.get('out_of_scope', [])]
        self.roe = RoE(**{k: v for k, v in (data.get('roe') or {}).items()
                          if k in RoE.__dataclass_fields__})

    def expected_hash(self) -> str:
        return 'sha256:' + hashlib.sha256(canonical_bytes(self._data)).hexdigest()

    def check_ack(self) -> None:
        '''Lempar ScopeError kalau belum di-ack atau scope diubah setelah ack.'''
        if not self.acknowledged_hash:
            raise ScopeError(f'engagement {self.name}: RoE belum di-acknowledge')
        if self.acknowledged_hash != self.expected_hash():
            raise ScopeError(
                f'engagement {self.name}: file berubah setelah ack, wajib ack ulang')
        if self.expires_at:
            import datetime
            try:
                exp = datetime.date.fromisoformat(str(self.expires_at)[:10])
                if datetime.date.today() > exp:
                    raise ScopeError(f'engagement {self.name}: sudah expired {self.expires_at}')
            except ValueError:
                pass

    def classify(self, url_or_host: str) -> Decision:
        '''Keputusan scope untuk satu target. Out-of-scope menang.'''
        scheme, host, port, path = _split_target(url_or_host)
        if not host:
            return Decision(False, 'target tak punya host yang valid')
        try:
            resolved = self.resolver(host)
        except Exception as exc:
            return Decision(False, f'gagal resolve {host}: {exc}')
        ips = []
        for ip in resolved:
            try:
                ips.append(ipaddress.ip_address(ip))
            except ValueError:
                pass
        for m in self.out_scope:
            if m.matches(scheme, host, port, path, ips):
                return Decision(False, 'target OUT-OF-SCOPE (menang atas in-scope)', m.raw)
        # Fase 1: apakah host ini punya scope terbatas-path yang cocok host-nya?
        url_matchers = [m for m in self.in_scope
                        if m.kind == 'host' and m.path_prefix and m.host_matches(host)]
        if url_matchers:
            for m in url_matchers:
                if m.matches(scheme, host, port, path, ips):
                    return Decision(True, 'target in-scope', m.raw)
            # host dibatasi per-path, tapi path/port ini tak cocok satupun -> tolak,
            # walau ada CIDR/host-polos lain yang kebetulan cocok.
            return Decision(
                False, 'host punya scope terbatas-path; path/port ini di luar scope')
        # Fase 2: host tanpa batasan path -> cek semua matcher seperti biasa.
        for m in self.in_scope:
            if m.matches(scheme, host, port, path, ips):
                return Decision(True, 'target in-scope', m.raw)
        return Decision(False, 'target tidak terdaftar di scope (default deny)')

    def check_tool(self, tool: str) -> Decision:
        if tool in self.roe.forbidden_tools:
            return Decision(False, f'tool {tool} dilarang RoE engagement ini')
        return Decision(True, 'tool diizinkan RoE')


def _default_resolve(host: str) -> list:
    try:
        ipaddress.ip_address(host)
        return [host]
    except ValueError:
        pass
    infos = socket.getaddrinfo(host, None)
    return list({i[4][0] for i in infos})


def _split_target(raw: str):
    raw = str(raw).strip()
    if '://' not in raw and not re.match(r'^[\w.-]+(:\d+)?$', raw):
        raw = raw  # biarkan apa adanya
    if '://' in raw:
        u = urlsplit(raw)
        return u.scheme, (u.hostname or ''), u.port, (u.path or '/')
    scheme = ''
    port = None
    host = raw
    if raw.count(':') == 1:
        host, p = raw.split(':')
        port = int(p) if p.isdigit() else None
    return scheme, host, port, '/'


def load_engagement(path, resolver=None) -> Engagement:
    import yaml
    from pathlib import Path
    data = yaml.safe_load(Path(path).read_text(encoding='utf-8'))
    if not isinstance(data, dict):
        raise ScopeError('file engagement tidak valid')
    return Engagement(data, resolver=resolver)
