#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
IDM 6.43 Build 21 crack tool (v2)
=================================
Target : IDMan.exe 6.43.21.1 extracted from idman643build21.exe
         (7,244,656 bytes, SHA-256 21e94996...cb9ee)

Two layers are applied, matching the community-tested "deep unlock" recipe
(IDM_Pro_Tool, GPL-3.0, github.com/angusdevgo/IDM_Pro_Tool):

  A. Registry (per-user, HKCU\\Software\\DownloadManager)
     * delete  Serial            -> no asymmetric public-key check on a fake key
     * write   FName / LName / Email
     * delete  scansk, tvfrdt, radxcnt, ptrk_scdt, scTime, NextCheck, BList,
               md5pks, itb_r, ncl_r
     * write   LstCheck = "0" (REG_SZ), CheckUpdtVM = 0 (DWORD),
               LastCheckQU = now (DWORD, unix seconds)
     * (best effort) remove the same values previously written under
       HKLM\\SOFTWARE\\Internet Download Manager (32-bit view)

  B. Binary patches (all located by unique AOB signatures, never by
     hard-coded offsets; every expected byte is checked before writing):

     IDM_Pro_Tool 16-site set (build 21 verified):
       授权分支检测 (test eax -> xor eax)
       试用期最大值 (mov eax, 0x7fffffff)
       假序列号弹窗 A (jz -> jmp)
       守护线程 A..F / 看门狗关联函数 (ret)
       过期强退逻辑 (0F85 -> 90E9; build 21 只有前缀不同，用核心签名适配)
       联网验证标志位 (1 -> 0)
       假序列号弹窗 B (jz -> jmp)
       试用状态标志 + 天数限制常量
       注册对话框抑制 (Serial缺失 b20 形态, 可选)
       启动自动更新定时器切断 (jne -> jmp)
     plus the 3 sites of 5k-omar/idm-patcher:
       状态分支 (死循环/退出判断)
       消息构造器 -> xor eax,eax; ret
       注册对话框跳过
     plus PE OptionalHeader.CheckSum recomputation (IDMan.exe has no
     Authenticode directory, so there is nothing to strip).

Commands:
    info    <IDMan.exe>
    patch   <IDMan.exe> [--restore]
    activate [--first F] [--last L] [--email E]
    reset                    (delete values written by activate)
    keygen [N]

Run as Administrator when patching a file under Program Files, and for the
HKCU/HKLM registry cleanup.  HKLM values are best-effort.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import struct
import shutil
import sys
import time
import winreg

from idm_keygen import gen_serial, validate_serial

# ----------------------------------------------------------------------------
# AOB signature patch table (adapted from IDM_Pro_Tool PatchEngine.cs, GPL-3.0)
# Fields: name, original signature, patched signature, patch offset,
#         expected bytes, patch bytes, optional
# Signatures use "??" as a wildcard byte.
# ----------------------------------------------------------------------------
AOB_POINTS = [
    dict(name="授权分支检测 (test eax->xor eax)",
         orig="0085C00F851B010000C6854FF5FFFF018D8D50F5FFFFE8",
         patched="0033C00F851B010000C6854FF5FFFF018D8D50F5FFFFE8",
         off=1, exp="85", patch="33", optional=False),

    dict(name="试用期最大值 (->mov eax,7FFFFFFF+nop)",
         orig="00F7D81BC083E00F83C00FA3",
         patched="00F7D81BC0B8FFFFFF7F90A3",
         off=5, exp="83E00F83C00F", patch="B8FFFFFF7F90", optional=False),

    dict(name="假序列号弹窗 A (jz->jmp)",
         orig="0E0084C0742A807C2407007523C7442414FFFFFFFF8D4C2408E8",
         patched="0E0084C0EB2A807C2407007523C7442414FFFFFFFF8D4C2408E8",
         off=4, exp="74", patch="EB", optional=False),

    dict(name="守护线程 A",
         orig="000064890D00000000595F5E5D5B81C4EC000000C3CCCCCC6AFF68",
         patched="000064890D00000000595F5E5D5B81C4EC000000C3CCCCCCC3FF68",
         off=24, exp="6A", patch="C3", optional=False),

    dict(name="守护线程 B",
         orig="0081C470010000C3CCCCCCCC6AFF68",
         patched="0081C470010000C3CCCCCCCCC3FF68",
         off=12, exp="6A", patch="C3", optional=False),

    dict(name="守护线程 C",
         orig="00595F5E5D5B83C410C20400CCCCCCCCCCCCCCCCCCCCCCCC6AFF68",
         patched="00595F5E5D5B83C410C20400CCCCCCCCCCCCCCCCCCCCCCCCC3FF68",
         off=24, exp="6A", patch="C3", optional=False),

    dict(name="守护线程 D",
         orig="00B801000000C3CCCCCCCCCCCCCCCCCCCCCCCCCC6AFF68",
         patched="00B801000000C3CCCCCCCCCCCCCCCCCCCCCCCCCCC3FF68",
         off=20, exp="6A", patch="C3", optional=False),

    dict(name="看门狗关联函数",
         orig="0081C41C100000C3CCCC6AFF68",
         patched="0081C41C100000C3CCCCC3FF68",
         off=10, exp="6A", patch="C3", optional=False),

    dict(name="守护线程 E (push ebp->ret)",
         orig="0081C4D0010000C3CCCCCCCCCCCCCCCCCC558BEC83E4F86AFF68",
         patched="0081C4D0010000C3CCCCCCCCCCCCCCCCCCC38BEC83E4F86AFF68",
         off=17, exp="55", patch="C3", optional=False),

    dict(name="守护线程 F",
         orig="8B4C240864890D00000000595E83C40CC3CCCCCCCCCCCCCC6AFF68",
         patched="8B4C240864890D00000000595E83C40CC3CCCCCCCCCCCCCCC3FF68",
         off=24, exp="6A", patch="C3", optional=False),

    dict(name="联网验证标志位",
         orig="FEFFB8010000009BE9D5000000B801000000A3",
         patched="FEFFB8010000009BE9D5000000B800000000A3",
         off=14, exp="01", patch="00", optional=False),

    dict(name="假序列号弹窗 B (jz->jmp)",
         orig="030084C0742A807C2407007523C7442414FFFFFFFF8D4C2408E8",
         patched="030084C0EB2A807C2407007523C7442414FFFFFFFF8D4C2408E8",
         off=4, exp="74", patch="EB", optional=False),

    dict(name="试用状态标志 + 天数限制常量",
         orig="00000001000000010000001E000000",
         patched="0000000100000000000000FFFFFF7F",
         off=7, exp="010000001E000000", patch="00000000FFFFFF7F", optional=False),

    dict(name="注册对话框抑制 (Serial缺失分支, 旧短跳转形态, 可选)",
         orig="0085C0740C8BCBE8",
         patched="0085C0EB0C8BCBE8",
         off=3, exp="74", patch="EB", optional=True),

    dict(name="启动自动更新定时器切断 (jne->jmp)",
         orig="1F8B562052FFD785C07407C6868B02000001389E8E02000075195368E86E03006A228B462050FFD785C07407C6868E02",
         patched="1F8B562052FFD785C07407C6868B02000001389E8E020000EB195368E86E03006A228B462050FFD785C07407C6868E02",
         off=24, exp="75", patch="EB", optional=False),

    dict(name="注册对话框抑制 (b20 近跳转形态, 可选)",
         orig="85C00F85????????897DE88D55E8528D85E001000050",
         patched="9090909090909090897DE88D55E8528D85E001000050",
         off=0, exp="85C00F85????????", patch="9090909090909090", optional=True),
]

# Build-21 adaptation of IDM_Pro_Tool's "过期强退逻辑 (0F85->90E9)":
# the 3-byte instruction prefix differs in 6.43.21, so anchor on the core
# strlen-ish sequence and verify the trailing conditional jump.
EXPIRED_CORE = "8D50018D6424008A084084C975F92BC283F802"
EXPIRED_EXPECT = "0F85"
EXPIRED_PATCH = "90E9"


# ----------------------------------------------------------------------------
# Low level helpers
# ----------------------------------------------------------------------------
def hexbytes(s: str) -> bytes:
    return bytes.fromhex(s.replace(" ", ""))


def sig_mask(s: str):
    """Return (bytes, mask) where mask[i]=False for wildcard * == '??'."""
    s = s.replace(" ", "")
    b, m = bytearray(), []
    for i in range(0, len(s), 2):
        p = s[i:i + 2]
        if p in ("??", "**"):
            b.append(0); m.append(False)
        else:
            b.append(int(p, 16)); m.append(True)
    return bytes(b), m


def match_at(data: bytes, pos: int, sig, mask) -> bool:
    if pos < 0 or pos + len(sig) > len(data):
        return False
    for i in range(len(sig)):
        if mask[i] and data[pos + i] != sig[i]:
            return False
    return True


def find_all(data: bytes, sig, mask, limit=8):
    hits = []
    n = len(sig)
    i = 0
    while True:
        j = data.find(sig[0:1], i) if mask[0] else i
        if j < 0 or j + n > len(data):
            break
        if mask[0] and not match_at(data, j, sig, mask):
            i = j + 1
            continue
        if match_at(data, j, sig, mask):
            hits.append(j)
            if len(hits) >= limit:
                break
        i = j + 1
    return hits


# ----------------------------------------------------------------------------
# PE helpers
# ----------------------------------------------------------------------------
def pe_info(d: bytes):
    if d[:2] != b"MZ":
        raise ValueError("not an MZ image")
    pe = struct.unpack_from("<I", d, 0x3C)[0]
    if d[pe:pe + 4] != b"PE\0\0":
        raise ValueError("no PE header")
    if struct.unpack_from("<H", d, pe + 4)[0] != 0x14C:
        raise ValueError("not an x86 (PE32) image")
    nsec = struct.unpack_from("<H", d, pe + 6)[0]
    opt = pe + 24
    if struct.unpack_from("<H", d, opt)[0] != 0x10B:
        raise ValueError("not PE32 optional header")
    base = struct.unpack_from("<I", d, opt + 28)[0]
    imp_rva = struct.unpack_from("<I", d, opt + 104)[0]
    so = opt + struct.unpack_from("<H", d, pe + 20)[0]
    secs = []
    for i in range(nsec):
        s = so + i * 40
        vsize, va, rsize, raw = struct.unpack_from("<IIII", d, s + 8)
        chars = struct.unpack_from("<I", d, s + 36)[0]
        secs.append((va, vsize, raw, rsize, chars))
    return {"base": base, "imp": imp_rva, "sect": secs,
            "checksum_off": opt + 64}


def rva_to_off(info, rva):
    for va, vsize, raw, rsize, _ in info["sect"]:
        if va <= rva < va + max(vsize, rsize):
            return raw + (rva - va)
    return None


def code_span(info):
    for va, vsize, raw, rsize, chars in info["sect"]:
        if chars & 0x20000000:
            return raw, raw + rsize
    raise ValueError("no executable section")


def iat_map(d: bytes, info) -> dict:
    table = {}
    off = rva_to_off(info, info["imp"])
    if off is None:
        return table
    while True:
        desc = d[off:off + 20]
        if len(desc) < 20 or desc == b"\0" * 20:
            break
        oft, _, _, _, first = struct.unpack("<IIIII", desc)
        i = 0
        while True:
            t_off = rva_to_off(info, (oft or first) + i * 4)
            if t_off is None:
                break
            thunk = struct.unpack_from("<I", d, t_off)[0]
            if thunk == 0:
                break
            if not (thunk & 0x80000000):
                n_off = rva_to_off(info, thunk + 2)
                if n_off is not None:
                    end = d.index(b"\0", n_off)
                    name = d[n_off:end].decode("ascii", "replace")
                    table.setdefault(name, info["base"] + first + i * 4)
            i += 1
        off += 20
    return table


def pe_checksum(data: bytearray, checksum_off: int) -> int:
    struct.pack_into("<I", data, checksum_off, 0)
    s = 0
    n = len(data)
    for i in range(0, n - 1, 2):
        s += data[i] | (data[i + 1] << 8)
    if n & 1:
        s += data[-1]
    while s >> 16:
        s = (s & 0xFFFF) + (s >> 16)
    return (s + n) & 0xFFFFFFFF


# ----------------------------------------------------------------------------
# 5k-omar style extra sites (status branch / message box / dialog skip)
# ----------------------------------------------------------------------------
def _status_branch(d: bytes, call_off: int):
    p = call_off + 5
    if p + 2 >= len(d) or d[p] != 0x8B:
        return None
    modrm = d[p + 1]
    if (modrm & 0xC0) != 0xC0 or (modrm & 7) != 0:
        return None
    reg = (modrm >> 3) & 7
    q = p + 2
    if d[q] == 0x83:
        if (d[q + 1] & 0xC0) != 0xC0 or ((d[q + 1] >> 3) & 7) != reg:
            return None
        q += 3
    elif d[q] in (0x3B, 0x85):
        if ((d[q + 1] >> 3) & 7) != reg:
            return None
        q += 2
    else:
        return None
    if d[q] in (0x74, 0x75, 0xEB):
        return q, 2
    if d[q] == 0x0F and d[q + 1] in (0x84, 0x85, 0xE9):
        return q, 6
    return None


def find_dialog_counterfeit_sites(d: bytes):
    """Two extra sites inside the registration-check dialog handler (0x455080)
    that stay reachable with status 3 (counterfeit) on build 21 even after the
    IDM_Pro_Tool patch set and Serial removal:

      * 0x4563a5  call MessageBox (global 0x87db6c)  -> NOP x5
      * 0x456422  je 0x45654b (only status==0 path)   -> jmp 0x45654b + nop
    """
    sites = []
    # Prefix only - the call opcode (E8) itself is what gets NOPed, so do not
    # include it in the anchor, otherwise an already-patched file is not found.
    pat = bytes.fromhex("8B0D6CDB87005153")    # mov ecx,ds:0x87db6c; push ecx; push ebx; ...
    hits = find_all(d, pat, [True] * len(pat), limit=4)
    if len(hits) == 1:
        call_off = hits[0] + 8
        if d[call_off] == 0xE8:                # call rel32
            sites.append(dict(name="对话框内 counterfeit 弹窗调用 (NOP x5)",
                              off=call_off, size=5, patch=b"\x90" * 5,
                              expect=None))
        elif d[call_off] == 0x90:
            sites.append(dict(name="对话框内 counterfeit 弹窗调用 (NOP x5)",
                              off=call_off, size=5, patch=b"\x90" * 5,
                              expect=None))

    pat2 = bytes.fromhex("8B75AC3BF3")          # mov esi,[ebp-54]; cmp esi,ebx; ...
    hits2 = find_all(d, pat2, [True] * len(pat2), limit=4)
    if len(hits2) == 1:
        je_off = hits2[0] + 5
        if d[je_off:je_off + 2] == b"\x0F\x84":
            rel = struct.unpack_from("<i", d, je_off + 2)[0]
            target = je_off + 6 + rel
            new = b"\xE9" + struct.pack("<i", target - (je_off + 5)) + b"\x90"
            sites.append(dict(name="状态非0走成功续行 (je 0x45654b -> jmp)",
                              off=je_off, size=6, patch=new, expect=None))
        elif d[je_off] == 0xE9:
            # already patched: keep an entry so state is reported as patched
            sites.append(dict(name="状态非0走成功续行 (je 0x45654b -> jmp)",
                              off=je_off, size=6,
                              patch=bytes(d[je_off:je_off + 6]),
                              expect=None))
    return sites


def find_fake_serial_dialog_thread_site(d: bytes):
    """Build 21: the periodic 'fake Serial Number' warning (the long
    'Be aware that the cracked product...' text stored XOR 0x0F at 0x86EF60)
    is produced by a thread function at VA 0x46C7B0.  It is reached only via
    WM_COMMAND 0x1505 -> case 0x49D517 -> CreateThread(0x46C7B0), and the
    text is referenced only there.  Make the thread function return 0 at once.

    Anchor on the unique `push 0x86ef40` (title) reference inside it and walk
    back 0x26 bytes to the function entry (push 8 ; call operator new).
    """
    pat = bytes.fromhex("6840EF8600")     # push 0x86ef40 (title string)
    hits = find_all(d, pat, [True] * len(pat), limit=4)
    if len(hits) != 1:
        return []
    start = hits[0] - 0x26
    if start < 0:
        return []
    if d[start:start + 3] not in (b"\x6a\x08\xe8", b"\x33\xc0\xc3"):
        return []
    return [dict(name="假序列号长提示线程 (0x46C7B0 -> xor eax,eax; ret)",
                 off=start, size=3, patch=b"\x33\xc0\xc3", expect=None)]


def find_fake_serial_dialog_thread2_site(d: bytes):
    """Build 21, second independent path for the same long 'fake Serial
    Number ... Be aware ...' text:

        OnTimer (CDownloaderDlg registration timer, ~0x48A6xx)
          -> RegSetValueExA(..., vCOUFP, ...) -> CreateThread(0x4728E0)
          -> 0x4728E0 builds the text on the stack (XOR 0x25 encoded
             immediates) and PostMessage(WM_COMMAND, 0x14E7, &{title,text})
          -> command dispatcher -> case 0x49CB43 -> MessageBox.

    0x4728E0 is referenced exactly once (push 0x4728E0 at 0x48A6A9), so make
    the thread function return 0 at once.  Anchor on the prologue after its
    first byte, so an already-patched entry is still found.
    """
    sig = bytes.fromhex(
        "245CFDFFFF81ECA40200006AFF6800457300")   # starts at prologue +3
    hits = find_all(d, sig, [True] * len(sig), limit=4)
    if len(hits) != 1:
        return []
    start = hits[0] - 3
    if start < 0:
        return []
    if d[start:start + 3] not in (b"\x55\x8d\xac", b"\x33\xc0\xc3"):
        return []
    return [dict(name="假序列号长提示线程 #2 (0x4728E0 -> xor eax,eax; ret)",
                 off=start, size=3, patch=b"\x33\xc0\xc3", expect=None)]


# ----------------------------------------------------------------------------
# Build-21 runtime message-box filter
#
# 0x4782B0 is the shared "show message box" wrapper: (hwnd, text, caption,
# flags).  Every fake-serial warning found so far (three different builders at
# 0x46C7B0 / 0x4728E0 / 0x478BA0 / 0x47FAC0 and any further ones) ends up
# there.  Instead of chasing each caller we install a small filter at its
# entry: if the text contains "fake Serial" return 1 (IDOK) immediately
# without showing anything, otherwise run the original prologue and continue
# at 0x4782B7.
#
# Stub code lives in the zero padding right after the last .text function
# (file 0x36F64C = VA 0x77024C, 436 zero bytes).
# ----------------------------------------------------------------------------
MSGBOX_WRAPPER_VA = 0x4782B0
MSGBOX_CONTINUE_VA = 0x4782B7
MSGBOX_FILTER_CAVE_VA = 0x77024C
MSGBOX_FILTER_CODE = bytes.fromhex(
    # ASLR-safe (position independent): call/pop to get EIP, derive pattern
    # address and, on the negative path, derive image base and the relocated
    # SEH handler (0x334B28 RVA) before jumping back to 0x4782B7.
    "53515256578b74241c85f67436e8000000005b81c34e0000008a0684c074248bd689dfb90b"
    "0000008a023a07750742474975f5eb0346ebe15f5e5a595bb801000000c35f5e5a595b6a"
    "ffe800000000582d9b02370005284b330050e90b80d0ff66616b652053657269616c00")


def find_buy_page_and_exit_sites(d: bytes):
    """v2.7: the two remaining 'after the fake-serial message' actions.

    (E) command 0x1470 handler (case 0x4955B3) decrypts a URL and calls
        ShellExecuteA at VA 0x49573D (anchor 0x495734: call 0x410b90 ;
        mov eax,[eax+0x20] ; push eax ; call [0x878d20]).  NOP the
        ShellExecuteA call so the buy page is not opened.
    (G) CDownloaderDlg::OnTimer timer id 1 accumulates [esi+0x2b0] by 200 ms
        per tick; when >= 0x88B8 (35000) it calls 0x45ac20 and 0x6de5d4 at
        0x489F9B (the same 0x6de5d4 as the pre-ExitProcess cleanup in
        0x402BAF).  NOP that call so IDM no longer exits ~30 s after start.
    """
    out = []
    for sig_hex, patch, label in (
        ("E857B4F7FF8B402050", b"\x90" * 6,
         "购买页 ShellExecuteA 调用 (0x49573D NOP×6)"),
        ("E8890CFDFF6A008BCE", b"\x90" * 5,
         "退出清理 call 0x6DE5D4 (0x489F9B NOP×5)"),
    ):
        b, m = sig_mask(sig_hex)
        hs = find_all(d, b, m, limit=4)
        if len(hs) != 1:
            continue
        off = hs[0] + 9
        out.append(dict(name=label, off=off, size=len(patch), patch=patch,
                        expect=None))
    return out


def find_dialog_exit_skip_sites(d: bytes):
    """Build 21, 'DoModal result != 0 and != 4 -> exit' branches.

    Pattern in three places (auto-built around the CDialog::DoModal-like
    0x6DEC50):

        call 0x6DEC50
        mov  esi, eax
        test esi, esi / je  skip
        call 0x44E7D0          ; message (already stubbed to ret by v1)
        cmp  esi, 4
        je   skip              ; <-- patch this to jmp
        call 0x48C750 / ExitProcess
      skip: cleanup

    The 0x402B9A one was already covered by the v1 'status branch' patch
    (0x1F9A je->jmp).  Here are the other two: 0x48CC0F and 0x498290.
    Their `je` opcode is wildcarded in the anchor so the site is still found
    after patching.
    """
    out = []
    for sig_hex, label in (
        ("83FE04??078BCF", "DoModal 非4退出判断 (0x48CC0F je->jmp)"),
        ("83FB04??078BCE", "DoModal 非4退出判断 (0x498290 je->jmp)"),
    ):
        b, m = sig_mask(sig_hex)
        hs = find_all(d, b, m, limit=4)
        if len(hs) != 1:
            continue
        off = hs[0] + 3
        if d[off:off + 1] not in (b"\x74", b"\xeb"):
            continue
        out.append(dict(name=label, off=off, size=1, patch=b"\xeb",
                        expect=None))
    return out


def find_msgbox_filter_sites(d: bytes):
    sig = bytes.fromhex(
        "64A1000000005083EC20A16875870033C48944241C535657"
        "A16875870033C4508D44243064A3000000008B7C24408B4424"
        "448B74244833DB33C9895C2420")
    hits = find_all(d, sig, [True] * len(sig), limit=4)
    if len(hits) != 1:
        return []
    start = hits[0] - 7
    if start < 0:
        return []
    cave_file = MSGBOX_FILTER_CAVE_VA - 0x400c00
    cur = bytes(d[start:start + 7])
    orig7 = bytes.fromhex("6AFF68284B7300")
    if cur == orig7:
        if d[cave_file:cave_file + len(MSGBOX_FILTER_CODE)] != b"\x00" * len(MSGBOX_FILTER_CODE):
            return []
        rel = MSGBOX_FILTER_CAVE_VA - (MSGBOX_WRAPPER_VA + 5)
        jmp = b"\xE9" + struct.pack("<i", rel) + b"\x90\x90"
        extra = [(cave_file, MSGBOX_FILTER_CODE)]
    elif cur[0] == 0xE9 and cur[5:7] == b"\x90\x90":
        jmp = cur
        extra = [(cave_file, MSGBOX_FILTER_CODE)]
    else:
        return []
    return [dict(name="消息框过滤器 (0x4782B0 含 fake Serial 直接返回 IDOK)",
                 off=start, size=7, patch=jmp, expect=None, extra=extra)]


def find_extra_sites(d: bytes):
    info = pe_info(d)
    imap = iat_map(d, info)
    sites = []
    exit_va = imap.get("ExitProcess")
    if exit_va:
        pat = b"\xff\x15" + struct.pack("<I", exit_va)
        cs, ce = code_span(info)
        pos = cs
        while True:
            i = d.find(pat, pos)
            if i < 0 or i >= ce:
                break
            pos = i + 6
            for back in range(i - 1, max(cs, i - 0x220), -1):
                if d[back] != 0xE8:
                    continue
                rel = struct.unpack_from("<i", d, back + 1)[0]
                if not (cs <= back + 5 + rel < ce):
                    continue
                found = _status_branch(d, back)
                if not found:
                    continue
                j, size = found
                if j >= i or b"\xE8" not in d[j:i]:
                    continue
                if size == 2:
                    dest = j + 2 + struct.unpack_from("<b", d, j + 1)[0]
                else:
                    dest = j + 6 + struct.unpack_from("<i", d, j + 2)[0]
                if not (i < dest <= i + 0x40):
                    continue
                sites.append(dict(name="状态分支 (fake-serial 警告后强退)", off=j,
                                  size=size,
                                  patch=(b"\xE9" + struct.pack("<i", dest - (j + 5)) + b"\x90")
                                  if size == 6 else b"\xEB",
                                  expect=None))
                for k in range(j + size, i):
                    if d[k] == 0xE8:
                        box = k + 5 + struct.unpack_from("<i", d, k + 1)[0]
                        if cs <= box < ce:
                            sites.append(dict(name="消息构造器 (->xor eax,eax; ret)",
                                              off=box, size=3,
                                              patch=b"\x31\xC0\xC3", expect=None))
                        break
                break
    dlg_va = imap.get("DialogBoxIndirectParamW")
    if dlg_va:
        dlg_pat = b"\xff\x15" + struct.pack("<I", dlg_va)
        cs, ce = code_span(info)
        pos = cs
        while True:
            t = d.find(b"\x85\xc0\x0f\x84", pos)
            if t < 0 or t >= ce:
                break
            pos = t + 4
            if t - 7 < cs:
                continue
            j = t - 7
            if d[j] not in (0x74, 0x75, 0xEB):
                continue
            if d[t - 5] != 0xE8:
                continue
            builder = t + struct.unpack_from("<i", d, t - 4)[0]
            if not (cs <= builder < ce):
                continue
            if dlg_pat not in d[builder:builder + 0x800]:
                continue
            sites.append(dict(name="注册对话框跳过", off=j, size=2,
                              patch=b"\xEB", expect=None))
    sites += find_dialog_counterfeit_sites(d)
    sites += find_fake_serial_dialog_thread_site(d)
    sites += find_fake_serial_dialog_thread2_site(d)
    sites += find_msgbox_filter_sites(d)
    sites += find_dialog_exit_skip_sites(d)
    sites += find_buy_page_and_exit_sites(d)
    # de-dup
    uniq = {}
    for s in sites:
        uniq[s["off"]] = s
    return sorted(uniq.values(), key=lambda s: s["off"])


# ----------------------------------------------------------------------------
# Build the complete site list for a particular exe
# ----------------------------------------------------------------------------
def locate_all(d: bytes):
    """Return list of site dicts for AOB points + extra sites.

    Each site: name, off (file offset), orig_bytes (for info), patch_bytes,
               state: 'orig' | 'patched' | 'missing', optional.
    """
    out = []
    # 1) AOB table
    for p in AOB_POINTS:
        o_b, o_m = sig_mask(p["orig"])
        p_b, p_m = sig_mask(p["patched"])
        ho = find_all(d, o_b, o_m)
        hp = find_all(d, p_b, p_m)
        exp_b, exp_m = sig_mask(p["exp"])
        patch_b = hexbytes(p["patch"])
        if len(ho) == 1:
            base = ho[0]
            off = base + p["off"]
            rb = d[off:off + len(patch_b)]
            # verify expected bytes (masked)
            ok = match_at(d, off, exp_b, exp_m)
            state = "orig" if ok else "bad-expected"
            out.append(dict(name=p["name"], off=off, size=len(patch_b),
                            state=state, patch=patch_b,
                            pre=rb, optional=p["optional"]))
        elif len(hp) == 1:
            base = hp[0]
            off = base + p["off"]
            out.append(dict(name=p["name"], off=off, size=len(patch_b),
                            state="patched", patch=patch_b,
                            pre=d[off:off + len(patch_b)], optional=p["optional"]))
        else:
            out.append(dict(name=p["name"], off=-1, size=0,
                            state="missing", patch=patch_b, pre=b"",
                            optional=p["optional"], count_o=len(ho), count_p=len(hp)))

    # 2) build-21 adapted 过期强退 logic (core is unchanged by the patch;
    #    only the following 2 bytes change 0F85 -> 90E9)
    core_b, core_m = sig_mask(EXPIRED_CORE)
    hits = find_all(d, core_b, core_m)
    if len(hits) == 1:
        off = hits[0] + len(core_b)
        cur = bytes(d[off:off + 2])
        if cur == hexbytes(EXPIRED_EXPECT):
            st = "orig"
        elif cur == hexbytes(EXPIRED_PATCH):
            st = "patched"
        else:
            st = "bad-expected"
        out.append(dict(name="过期强退逻辑 (0F85->90E9, build21 适配)",
                        off=off, size=2, state=st,
                        patch=hexbytes(EXPIRED_PATCH),
                        pre=cur, optional=False))
    else:
        out.append(dict(name="过期强退逻辑 (0F85->90E9, build21 适配)",
                        off=-1, size=0, state="missing", patch=b"",
                        pre=b"", optional=False, count_o=len(hits)))

    # 3) extra 5k-omar sites
    for s in find_extra_sites(d):
        off = s["off"]
        size = s["size"]
        pb = s["patch"]
        cur = d[off:off + len(pb)]
        if cur == pb:
            st = "patched"
            for eo, eb in (s.get("extra") or []):
                if d[eo:eo + len(eb)] != eb:
                    st = "orig"      # stale cave -> re-apply (patch rewrites it)
        elif pb.startswith(b"\xE9") and cur[0] == 0xE9:
            st = "patched"
        else:
            st = "orig"
        item = dict(name=s["name"], off=off, size=len(pb), state=st,
                    patch=pb, pre=cur, optional=False)
        if s.get("extra"):
            item["extra"] = s["extra"]
        out.append(item)

    return out


# ----------------------------------------------------------------------------
# Commands
# ----------------------------------------------------------------------------
def cmd_info(exe: str):
    d = open(exe, "rb").read()
    print(f"file   : {exe}")
    print(f"size   : {len(d)}")
    print(f"sha256 : {hashlib.sha256(d).hexdigest()}")
    sites = locate_all(d)
    n_orig = sum(1 for s in sites if s["state"] == "orig")
    n_pat = sum(1 for s in sites if s["state"] == "patched")
    n_bad = [s for s in sites if s["state"] not in ("orig", "patched")
             and not s.get("optional")]
    for s in sites:
        off = s["off"]
        mark = {"orig": "TODO", "patched": "ok", "missing": "MISS",
                "bad-expected": "BAD"}.get(s["state"], "?")
        print(f"  [{mark:4s}] {s['name']}")
        if off >= 0:
            print(f"           off={off:#08x} pre={s['pre'].hex()} "
                  f"patch={s['patch'].hex()}")
        else:
            print(f"           (no unique match: orig={s.get('count_o')} "
                  f"patched={s.get('count_p')})")
    print(f"summary: orig-todo={n_orig} patched={n_pat} "
          f"required-problem={len(n_bad)}")
    return 0


def cmd_patch(exe: str, restore: bool = False):
    exe = os.path.abspath(exe)
    if not os.path.isfile(exe):
        sys.exit(f"missing {exe}")
    backup = exe + ".orig"

    if restore:
        if not os.path.isfile(backup):
            sys.exit(f"no backup {backup}")
        shutil.copyfile(backup, exe)
        print(f"restored {exe} from {backup}")
        return 0

    data = bytearray(open(exe, "rb").read())
    sites = locate_all(bytes(data))
    bad = [s for s in sites if s["state"] not in ("orig", "patched")
           and not s.get("optional")]
    if bad:
        print("ABORT: required patch sites missing/mismatch in this build:")
        for s in bad:
            print("   -", s["name"], s["state"])
        print("nothing written")
        return 2
    todo = [s for s in sites if s["state"] == "orig"]
    if not todo:
        print("already fully patched; nothing to change")
        return 0
    if not os.path.isfile(backup):
        shutil.copyfile(exe, backup)
        print(f"backup : {backup}")

    print(f"patching {len(todo)} site(s) in {exe}")
    for s in todo:
        off = s["off"]
        data[off:off + len(s["patch"])] = s["patch"]
        print(f"  {s['name']}: {off:#08x} {s['pre'].hex()} -> {s['patch'].hex()}")
        for eo, eb in (s.get("extra") or []):
            data[eo:eo + len(eb)] = eb
            print(f"      + cave {eo:#08x} ({len(eb)} bytes)")

    info = pe_info(bytes(data))
    cs = pe_checksum(data, info["checksum_off"])
    struct.pack_into("<I", data, info["checksum_off"], cs)
    print(f"PE checksum -> {cs:#x}")

    with open(exe, "r+b") as f:
        f.seek(0); f.write(data); f.truncate(); f.flush(); os.fsync(f.fileno())
    print("post-write verification:")
    check = open(exe, "rb").read()
    after = locate_all(check)
    left = [s for s in after if s["state"] == "orig"]
    if left:
        for s in left:
            print("   still orig:", s["name"])
        print("verification FAILED")
        return 3
    print("   all sites patched OK")
    return 0


# ----------------------------------------------------------------------------
# Registry (HKCU\\Software\\DownloadManager + best-effort HKLM cleanup)
# ----------------------------------------------------------------------------
HKCU_PATH = r"Software\DownloadManager"
HKLM_PATH = r"SOFTWARE\Internet Download Manager"

CLEAN_HKCU = ["Serial", "scansk", "tvfrdt", "radxcnt", "ptrk_scdt", "scTime",
              "NextCheck", "BList", "md5pks", "itb_r", "ncl_r", "LastCheckQU"]
# note: LastCheckQU is rewritten below as DWORD


def _delete_quiet(key, name):
    try:
        winreg.DeleteValue(key, name)
        return True
    except FileNotFoundError:
        return False
    except OSError:
        return False


def cmd_activate(first: str, last: str, email: str):
    path = r"Software\DownloadManager"
    key = winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, path, 0,
                             winreg.KEY_SET_VALUE | winreg.KEY_QUERY_VALUE)
    try:
        # identity
        winreg.SetValueEx(key, "FName", 0, winreg.REG_SZ, first)
        winreg.SetValueEx(key, "LName", 0, winreg.REG_SZ, last)
        winreg.SetValueEx(key, "Email", 0, winreg.REG_SZ, email)
        # IMPORTANT: no Serial - IDM validates a Serial with a public key and
        # shows "fake serial" for any locally generated key.
        for v in CLEAN_HKCU:
            _delete_quiet(key, v)
        winreg.SetValueEx(key, "LstCheck", 0, winreg.REG_SZ, "0")
        winreg.SetValueEx(key, "CheckUpdtVM", 0, winreg.REG_DWORD, 0)
        winreg.SetValueEx(key, "LastCheckQU", 0, winreg.REG_DWORD,
                          int(time.time()) & 0xFFFFFFFF)
    finally:
        winreg.CloseKey(key)
    print(f"HKCU\\{path}: FName/LName/Email written, Serial removed, telemetry cleaned")

    # Remove the (fake) serial we previously wrote under the global key, and
    # any identity copies, so no stale HKLM Serial can trigger the public-key
    # check.  Best effort: silently ignore if not admin.
    for access in (winreg.KEY_SET_VALUE | winreg.KEY_WOW64_32KEY,
                   winreg.KEY_SET_VALUE):
        try:
            k = winreg.OpenKeyEx(winreg.HKEY_LOCAL_MACHINE, HKLM_PATH, 0, access)
        except OSError:
            continue
        try:
            for name in ("Serial", "FName", "LName", "Email", "LstCheck"):
                _delete_quiet(k, name)
            print(f"HKLM\\{HKLM_PATH}: stale Serial/identity values removed")
        finally:
            winreg.CloseKey(k)
        break
    print("activation written")
    return 0


def cmd_reset():
    for root, path, access, label in (
        (winreg.HKEY_CURRENT_USER, HKCU_PATH,
         winreg.KEY_SET_VALUE, "HKCU"),
        (winreg.HKEY_LOCAL_MACHINE, HKLM_PATH,
         winreg.KEY_SET_VALUE | winreg.KEY_WOW64_32KEY, "HKLM"),
    ):
        try:
            key = winreg.OpenKeyEx(root, path, 0, access)
        except OSError:
            print(f"{label}\\{path}: not present")
            continue
        try:
            for name in ("FName", "LName", "Email", "Serial", "LstCheck",
                         "CheckUpdtVM", "LastCheckQU"):
                if _delete_quiet(key, name):
                    print(f"deleted {label}\\{path}\\{name}")
        finally:
            winreg.CloseKey(key)
    return 0


def main(argv):
    ap = argparse.ArgumentParser(description="IDM 6.43.21 crack tool v2")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("info"); p.add_argument("exe")
    p.set_defaults(func=lambda a: cmd_info(a.exe))

    p = sub.add_parser("patch"); p.add_argument("exe")
    p.add_argument("--restore", action="store_true")
    p.set_defaults(func=lambda a: cmd_patch(a.exe, a.restore))

    p = sub.add_parser("activate")
    p.add_argument("--first", default="IDM")
    p.add_argument("--last", default=" ")
    p.add_argument("--email", default="user@localhost")
    p.set_defaults(func=lambda a: cmd_activate(a.first, a.last, a.email))

    p = sub.add_parser("reset")
    p.set_defaults(func=lambda a: cmd_reset())

    p = sub.add_parser("keygen"); p.add_argument("count", nargs="?", type=int, default=1)
    p.set_defaults(func=lambda a: (print("\n".join(gen_serial() for _ in range(a.count))) or 0))

    a = ap.parse_args(argv)
    return a.func(a)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
