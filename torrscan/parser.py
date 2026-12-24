"""Leitura segura de arquivos .torrent locais."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

import bencodepy

from torrscan.models import PathIssue, TorrentFileEntry, TorrentMeta

DEFAULT_MAX_SIZE = 10 * 1024 * 1024
MAX_BENCODE_DEPTH = 64

_INT_PATTERN = re.compile(rb"i(0|-?[1-9][0-9]*)e")
_DRIVE_PATTERN = re.compile(r"^[A-Za-z]:")
_TRAVERSAL_PATTERN = re.compile(r"(?:^|/)\.\.(?:/|$)")


class TorrentParseError(ValueError):
    """Erro ao ler ou interpretar um arquivo .torrent."""


def parse_torrent_file(
    path: str | Path,
    *,
    max_size: int = DEFAULT_MAX_SIZE,
) -> TorrentMeta:
    """Lê e interpreta um .torrent local respeitando o limite de tamanho."""
    if max_size <= 0:
        raise ValueError("max_size deve ser positivo")

    torrent_path = Path(path)
    try:
        size = torrent_path.stat().st_size
    except OSError as exc:
        raise TorrentParseError(f"não foi possível acessar {torrent_path}: {exc}") from exc

    if size > max_size:
        raise TorrentParseError(
            f"arquivo excede o limite de {max_size} bytes ({size} bytes)"
        )

    try:
        with torrent_path.open("rb") as handle:
            data = handle.read(max_size + 1)
    except OSError as exc:
        raise TorrentParseError(f"não foi possível ler {torrent_path}: {exc}") from exc

    if len(data) > max_size:
        raise TorrentParseError(f"arquivo excede o limite de {max_size} bytes")
    return parse_torrent_bytes(data, source=str(torrent_path), max_size=max_size)


def parse_torrent_bytes(
    data: bytes,
    *,
    source: str = "<bytes>",
    max_size: int = DEFAULT_MAX_SIZE,
) -> TorrentMeta:
    """Interpreta o conteúdo bruto de um .torrent."""
    if max_size <= 0:
        raise ValueError("max_size deve ser positivo")
    if len(data) > max_size:
        raise TorrentParseError(f"dados excedem o limite de {max_size} bytes")
    if not data:
        raise TorrentParseError(f"{source}: arquivo vazio")

    info_start, info_end = _locate_info_block(data)
    info_raw = data[info_start:info_end]

    document = _decode_document(data, source)
    info = document.get(b"info")
    if not isinstance(info, dict):
        raise TorrentParseError(f"{source}: bloco 'info' ausente ou inválido")

    return _build_meta(document, info, info_raw)


def _decode_document(data: bytes, source: str) -> dict:
    try:
        decoded = bencodepy.decode(data)
    except (
        bencodepy.DecodingError,
        IndexError,
        RecursionError,
        TypeError,
        ValueError,
    ) as exc:
        raise TorrentParseError(f"{source}: bencode inválido: {exc}") from exc

    if not isinstance(decoded, dict):
        raise TorrentParseError(f"{source}: o topo do arquivo deve ser um dicionário")
    return decoded


def _locate_info_block(data: bytes) -> tuple[int, int]:
    if data[:1] != b"d":
        raise TorrentParseError("o topo do arquivo deve ser um dicionário bencode")

    position = 1
    info_span: tuple[int, int] | None = None

    while True:
        if position >= len(data):
            raise TorrentParseError("bencode truncado: dicionário sem terminador")
        if data[position : position + 1] == b"e":
            position += 1
            break

        key, position = _scan_string(data, position)
        value_start = position
        position = _scan_value(data, position, 1)
        if key == b"info":
            info_span = (value_start, position)

    if position != len(data):
        raise TorrentParseError("dados inesperados após o dicionário bencode")
    if info_span is None:
        raise TorrentParseError("bloco 'info' ausente")
    if data[info_span[0] : info_span[0] + 1] != b"d":
        raise TorrentParseError("bloco 'info' deve ser um dicionário")
    return info_span


def _scan_string(data: bytes, position: int) -> tuple[bytes, int]:
    colon = data.find(b":", position)
    if colon == -1:
        raise TorrentParseError("string bencode sem separador ':'")

    length_bytes = data[position:colon]
    if not length_bytes or not length_bytes.isdigit():
        raise TorrentParseError("comprimento de string bencode inválido")
    if len(length_bytes) > 1 and length_bytes[:1] == b"0":
        raise TorrentParseError("comprimento de string com zero à esquerda")

    try:
        length = int(length_bytes)
    except ValueError as exc:
        raise TorrentParseError("comprimento de string bencode inválido") from exc

    start = colon + 1
    end = start + length
    if end > len(data):
        raise TorrentParseError("string bencode truncada")
    return data[start:end], end


def _scan_value(data: bytes, position: int, depth: int) -> int:
    if depth > MAX_BENCODE_DEPTH:
        raise TorrentParseError("bencode excede a profundidade máxima")
    if position >= len(data):
        raise TorrentParseError("bencode truncado")

    token = data[position : position + 1]

    if token == b"i":
        match = _INT_PATTERN.match(data, position)
        if match is None:
            raise TorrentParseError("inteiro bencode inválido")
        return match.end()

    if token == b"l":
        position += 1
        while True:
            if position >= len(data):
                raise TorrentParseError("lista bencode truncada")
            if data[position : position + 1] == b"e":
                return position + 1
            position = _scan_value(data, position, depth + 1)

    if token == b"d":
        position += 1
        while True:
            if position >= len(data):
                raise TorrentParseError("dicionário bencode truncado")
            if data[position : position + 1] == b"e":
                return position + 1
            _, position = _scan_string(data, position)
            position = _scan_value(data, position, depth + 1)

    if token.isdigit():
        _, position = _scan_string(data, position)
        return position

    raise TorrentParseError("token bencode inválido")


def _build_meta(document: dict, info: dict, info_raw: bytes) -> TorrentMeta:
    warnings: list[str] = []
    issues: list[PathIssue] = []

    raw_name = info.get(b"name")
    if not isinstance(raw_name, (bytes, str)):
        raise TorrentParseError("campo 'name' ausente ou inválido")
    name = _normalize_path(_decode_text(raw_name))
    if not name:
        warnings.append("nome do torrent vazio")
    _collect_path_issues(name, issues)

    meta_version = _read_meta_version(info, warnings)
    is_v2 = meta_version == 2
    is_hybrid = is_v2 and b"pieces" in info

    piece_length = _read_int(info, b"piece length", 0, warnings, "piece length")
    if piece_length < 0:
        warnings.append("piece length negativo")
        piece_length = 0

    pieces = 0
    raw_pieces = info.get(b"pieces")
    if isinstance(raw_pieces, bytes):
        pieces = len(raw_pieces) // 20
    elif raw_pieces is not None:
        warnings.append("campo 'pieces' inválido")

    if isinstance(info.get(b"files"), list):
        files, total_size = _parse_files(info[b"files"], warnings, issues)
    elif isinstance(info.get(b"length"), int):
        files = ()
        total_size = _read_int(info, b"length", 0, warnings, "length")
        if total_size < 0:
            warnings.append("length negativo")
            total_size = 0
    elif isinstance(info.get(b"file tree"), dict):
        files, total_size = _parse_file_tree(info[b"file tree"], warnings, issues)
    else:
        files = ()
        total_size = 0
        warnings.append("torrent sem 'length', 'files' ou 'file tree'")

    announce_urls = _read_announce_urls(document, warnings)

    return TorrentMeta(
        name=name,
        info_hash=hashlib.sha1(info_raw).hexdigest(),
        total_size=total_size,
        piece_length=piece_length,
        pieces=pieces,
        files=files,
        announce_urls=announce_urls,
        comment=_read_optional_text(document, b"comment"),
        created_by=_read_optional_text(document, b"created by"),
        creation_date=_read_optional_int(document, b"creation date", warnings),
        private=info.get(b"private") == 1,
        info_hash_v2=hashlib.sha256(info_raw).hexdigest() if is_v2 else None,
        meta_version=meta_version,
        is_hybrid=is_hybrid,
        path_issues=tuple(issues),
        warnings=tuple(warnings),
    )


def _read_meta_version(info: dict, warnings: list[str]) -> int:
    value = info.get(b"meta version", 1)
    if isinstance(value, bool) or not isinstance(value, int):
        warnings.append("meta version inválida; assumindo 1")
        return 1
    if value not in (1, 2):
        warnings.append(f"meta version desconhecida: {value}")
    return value


def _parse_files(
    raw_files: list,
    warnings: list[str],
    issues: list[PathIssue],
) -> tuple[tuple[TorrentFileEntry, ...], int]:
    entries: list[TorrentFileEntry] = []
    total_size = 0
    offset = 0

    for index, raw in enumerate(raw_files):
        if not isinstance(raw, dict):
            warnings.append(f"entrada de arquivo {index} inválida")
            continue

        raw_path = raw.get(b"path")
        if isinstance(raw_path, (bytes, str)):
            warnings.append(f"path do arquivo {index} não é uma lista")
            parts: list = [raw_path]
        elif isinstance(raw_path, list):
            parts = raw_path
        else:
            warnings.append(f"path do arquivo {index} ausente ou inválido")
            continue

        path = _normalize_components(parts, warnings)
        if not path:
            warnings.append(f"path do arquivo {index} vazio")
            continue
        _collect_path_issues(path, issues)

        length = _read_int(raw, b"length", 0, warnings, f"length de {path!r}")
        if length < 0:
            warnings.append(f"length negativo em {path!r}")
            length = 0

        entries.append(
            TorrentFileEntry(
                path=path,
                length=length,
                offset=offset,
                attributes=_read_attributes(raw),
                md5sum=_read_optional_text(raw, b"md5sum"),
            )
        )
        offset += length
        total_size += length

    return tuple(entries), total_size


def _parse_file_tree(
    tree: dict,
    warnings: list[str],
    issues: list[PathIssue],
) -> tuple[tuple[TorrentFileEntry, ...], int]:
    found: list[tuple[list[str], int]] = []
    _walk_file_tree(tree, [], found, warnings)

    entries: list[TorrentFileEntry] = []
    total_size = 0
    offset = 0

    for parts, length in found:
        path = "/".join(parts)
        _collect_path_issues(path, issues)
        entries.append(
            TorrentFileEntry(
                path=path,
                length=length,
                offset=offset,
            )
        )
        offset += length
        total_size += length

    return tuple(entries), total_size


def _walk_file_tree(
    tree: dict,
    prefix: list[str],
    found: list[tuple[list[str], int]],
    warnings: list[str],
) -> None:
    for raw_name, node in tree.items():
        if not isinstance(raw_name, (bytes, str)):
            warnings.append("nome inválido na file tree")
            continue
        name = _normalize_path(_decode_text(raw_name))
        if not name:
            continue
        if not isinstance(node, dict):
            warnings.append(f"nó inválido na file tree: {name!r}")
            continue

        metadata = node.get(b"")
        if isinstance(metadata, dict):
            length = _read_int(
                metadata,
                b"length",
                -1,
                warnings,
                f"length de {'/'.join([*prefix, name])!r}",
            )
            if length < 0:
                warnings.append(f"length inválido na file tree: {name!r}")
                continue
            found.append(([*prefix, name], length))
            continue

        _walk_file_tree(node, [*prefix, name], found, warnings)


def _read_announce_urls(document: dict, warnings: list[str]) -> tuple[str, ...]:
    urls: list[str] = []

    def add(value: object) -> None:
        if isinstance(value, (bytes, str)):
            url = _decode_text(value).strip()
            if url and url not in urls:
                urls.append(url)

    add(document.get(b"announce"))

    announce_list = document.get(b"announce-list")
    if isinstance(announce_list, list):
        for tier in announce_list:
            if isinstance(tier, list):
                for url in tier:
                    add(url)
            elif isinstance(tier, (bytes, str)):
                add(tier)
    elif announce_list is not None:
        warnings.append("campo 'announce-list' inválido")

    return tuple(urls)


def _normalize_components(parts: list, warnings: list[str]) -> str:
    chunks: list[str] = []
    for part in parts:
        if not isinstance(part, (bytes, str)):
            warnings.append("componente de caminho inválido")
            continue
        chunks.append(_normalize_path(_decode_text(part)))
    return "/".join(chunks)


def _normalize_path(path: str) -> str:
    return path.replace("\\", "/")


def _collect_path_issues(path: str, issues: list[PathIssue]) -> None:
    if _DRIVE_PATTERN.match(path):
        issues.append(PathIssue(path=path, reason="drive letter"))
    if path.startswith("//"):
        issues.append(PathIssue(path=path, reason="caminho UNC/absoluto"))
    elif path.startswith("/"):
        issues.append(PathIssue(path=path, reason="caminho absoluto"))
    if _TRAVERSAL_PATTERN.search(path):
        issues.append(PathIssue(path=path, reason="path traversal (..)"))


def _read_int(
    mapping: dict,
    key: bytes,
    default: int,
    warnings: list[str],
    label: str,
) -> int:
    if key not in mapping:
        return default
    value = mapping[key]
    if isinstance(value, bool) or not isinstance(value, int):
        warnings.append(f"campo {label} inválido")
        return default
    return value


def _read_optional_int(mapping: dict, key: bytes, warnings: list[str]) -> int | None:
    if key not in mapping:
        return None
    value = mapping[key]
    if isinstance(value, bool) or not isinstance(value, int):
        warnings.append(f"campo {key.decode(errors='replace')} inválido")
        return None
    return value


def _read_optional_text(mapping: dict, key: bytes) -> str | None:
    value = mapping.get(key)
    if isinstance(value, bytes):
        return _decode_text(value)
    if isinstance(value, str):
        return value
    return None


def _read_attributes(raw: dict) -> tuple[str, ...]:
    value = raw.get(b"attr")
    if isinstance(value, bytes):
        return tuple(value.decode("utf-8", "replace"))
    if isinstance(value, str):
        return tuple(value)
    return ()


def _decode_text(value: bytes | str) -> str:
    if isinstance(value, bytes):
        return value.decode("utf-8", "replace")
    return value
