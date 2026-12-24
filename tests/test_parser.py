"""Testes do parser de arquivos .torrent."""

from __future__ import annotations

import hashlib
from pathlib import Path

import bencodepy
import pytest

from torrscan.parser import (
    DEFAULT_MAX_SIZE,
    TorrentParseError,
    parse_torrent_bytes,
    parse_torrent_file,
)

PIECES = b"\x00" * 20


def _build(info: dict, top: dict | None = None) -> bytes:
    payload = {b"info": info}
    if top:
        payload.update(top)
    return bencodepy.encode(payload)


def _single_info() -> dict:
    return {
        b"name": b"arquivo.txt",
        b"length": 123,
        b"piece length": 16384,
        b"pieces": PIECES,
    }


def test_parse_single_file_bytes() -> None:
    info = _single_info()
    data = _build(
        info,
        {
            b"announce": b"http://tracker.example/announce",
            b"comment": b"teste",
            b"created by": b"pytest",
            b"creation date": 1700000000,
        },
    )

    meta = parse_torrent_bytes(data)

    assert meta.name == "arquivo.txt"
    assert meta.total_size == 123
    assert meta.files == ()
    assert not meta.is_multi_file
    assert meta.file_count == 1
    assert meta.info_hash == hashlib.sha1(bencodepy.encode(info)).hexdigest()
    assert meta.info_hash_v2 is None
    assert meta.meta_version == 1
    assert not meta.is_hybrid
    assert meta.piece_length == 16384
    assert meta.pieces == 1
    assert meta.announce_urls == ("http://tracker.example/announce",)
    assert meta.comment == "teste"
    assert meta.created_by == "pytest"
    assert meta.creation_date == 1700000000
    assert meta.path_issues == ()
    assert meta.warnings == ()


def test_parse_single_file_from_path(tmp_path: Path) -> None:
    data = _build(_single_info())
    torrent = tmp_path / "single.torrent"
    torrent.write_bytes(data)

    assert parse_torrent_file(torrent) == parse_torrent_bytes(data)


def test_parse_multi_file_and_path_issues() -> None:
    info = {
        b"name": b"colecao",
        b"piece length": 32768,
        b"pieces": PIECES * 2,
        b"files": [
            {b"length": 10, b"path": [b"dir", b"a.txt"]},
            {b"length": 20, b"path": [b"..", b"evil.txt"]},
            {b"length": 5, b"path": [b"C:", b"x.bin"], b"attr": b"p"},
            {b"length": 7, b"path": [b"dir\\sub", b"b.txt"]},
            {b"length": 3, b"path": [b"", b"abs.txt"]},
        ],
    }
    data = _build(
        info,
        {
            b"announce": b"http://a.example/announce",
            b"announce-list": [
                [b"http://a.example/announce", b"http://b.example/announce"],
                [b"http://a.example/announce"],
            ],
        },
    )

    meta = parse_torrent_bytes(data)

    assert meta.is_multi_file
    assert meta.file_count == 5
    assert meta.total_size == 45
    assert [entry.path for entry in meta.files] == [
        "dir/a.txt",
        "../evil.txt",
        "C:/x.bin",
        "dir/sub/b.txt",
        "/abs.txt",
    ]
    assert [entry.offset for entry in meta.files] == [0, 10, 30, 35, 42]
    assert meta.files[2].attributes == ("p",)
    assert meta.announce_urls == (
        "http://a.example/announce",
        "http://b.example/announce",
    )
    assert meta.pieces == 2

    reasons = {(issue.path, issue.reason) for issue in meta.path_issues}
    assert ("../evil.txt", "path traversal (..)") in reasons
    assert ("C:/x.bin", "drive letter") in reasons
    assert ("/abs.txt", "caminho absoluto") in reasons


def test_hybrid_v2_torrent() -> None:
    info = {
        b"name": b"hybrid",
        b"piece length": 16384,
        b"pieces": PIECES,
        b"meta version": 2,
        b"files": [{b"length": 42, b"path": [b"a.txt"]}],
    }
    data = _build(info)

    meta = parse_torrent_bytes(data)

    assert meta.meta_version == 2
    assert meta.is_hybrid
    assert meta.info_hash == hashlib.sha1(bencodepy.encode(info)).hexdigest()
    assert meta.info_hash_v2 == hashlib.sha256(bencodepy.encode(info)).hexdigest()
    assert meta.total_size == 42


def test_v2_file_tree_only() -> None:
    info = {
        b"name": b"v2",
        b"piece length": 16384,
        b"meta version": 2,
        b"file tree": {
            b"a.txt": {b"": {b"length": 7}},
            b"dir": {b"b.txt": {b"": {b"length": 3}}},
        },
    }
    data = _build(info)

    meta = parse_torrent_bytes(data)

    assert meta.meta_version == 2
    assert not meta.is_hybrid
    assert meta.total_size == 10
    assert [entry.path for entry in meta.files] == ["a.txt", "dir/b.txt"]
    assert [entry.offset for entry in meta.files] == [0, 7]
    assert meta.info_hash_v2 == hashlib.sha256(bencodepy.encode(info)).hexdigest()


@pytest.mark.parametrize(
    "payload",
    [
        b"",
        b"not bencode",
        b"d4:name1:xe",
        b"d4:infoi1ee",
        b"d4:infod4:name1:x",
        b"d4:infod4:name5:abce",
        b"d4:infod4:name1:xeeEXTRA",
    ],
)
def test_corrupted_bytes(payload: bytes) -> None:
    with pytest.raises(TorrentParseError):
        parse_torrent_bytes(payload)


def test_corrupted_file(tmp_path: Path) -> None:
    torrent = tmp_path / "broken.torrent"
    torrent.write_bytes(b"d4:info")

    with pytest.raises(TorrentParseError):
        parse_torrent_file(torrent)


def test_size_limit_bytes() -> None:
    data = _build(_single_info())

    assert len(data) < DEFAULT_MAX_SIZE
    with pytest.raises(TorrentParseError, match="limite"):
        parse_torrent_bytes(data, max_size=len(data) - 1)


def test_size_limit_file(tmp_path: Path) -> None:
    data = _build(_single_info())
    torrent = tmp_path / "single.torrent"
    torrent.write_bytes(data)

    with pytest.raises(TorrentParseError, match="limite"):
        parse_torrent_file(torrent, max_size=len(data) - 1)


def test_invalid_max_size() -> None:
    with pytest.raises(ValueError):
        parse_torrent_bytes(_build(_single_info()), max_size=0)


def test_missing_file(tmp_path: Path) -> None:
    with pytest.raises(TorrentParseError, match="não foi possível"):
        parse_torrent_file(tmp_path / "nao_existe.torrent")


def test_directory_path(tmp_path: Path) -> None:
    with pytest.raises(TorrentParseError):
        parse_torrent_file(tmp_path)


def test_windows_unc_and_drive_paths_flagged() -> None:
    info = {
        b"name": b"pacote",
        b"piece length": 16384,
        b"pieces": PIECES,
        b"files": [
            {b"length": 1, b"path": [b"\\\\server\\share", b"x.txt"]},
            {b"length": 1, b"path": [b"C:\\Temp", b"y.txt"]},
        ],
    }

    meta = parse_torrent_bytes(_build(info))
    reasons = {(issue.path, issue.reason) for issue in meta.path_issues}

    assert ("//server/share/x.txt", "caminho UNC/absoluto") in reasons
    assert ("C:/Temp/y.txt", "drive letter") in reasons
