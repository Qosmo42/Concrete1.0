"""macOS system calls used by the platform layer (ctypes only: no extra packages).

Runs only on macOS; imports anywhere, and its pure parts (the peer-credential decoder) are tested on Linux. Written
against Apple's documented C APIs (Security.framework SecItem*, CoreFoundation, sysctl, LOCAL_PEERCRED). Not yet run on
a real Mac: see CROSS_PLATFORM_ROADMAP.md."""
from __future__ import annotations

import os
import struct
from typing import List, Optional, Tuple

from backend.platform_support import PlatformFeatureUnavailable

ON_MACOS = hasattr(os, "uname") and os.uname().sysname == "Darwin"  # the real system, not sys.platform

# <sys/un.h>: SOL_LOCAL = 0, LOCAL_PEERCRED = 0x001 (struct xucred), LOCAL_PEERPID = 0x002 (pid_t)
SOL_LOCAL = 0
LOCAL_PEERCRED = 0x001
LOCAL_PEERPID = 0x002
XUCRED_VERSION = 0
XUCRED_SIZE = 76  # u_int cr_version; uid_t cr_uid; short cr_ngroups; (2 bytes padding) gid_t cr_groups[16]

ERR_SEC_ITEM_NOT_FOUND = -25300
ERR_SEC_DUPLICATE_ITEM = -25299
ERR_SEC_INTERACTION_NOT_ALLOWED = -25308
ERR_SEC_AUTH_FAILED = -25293
ERR_SEC_USER_CANCELED = -128
ERR_SEC_NO_SUCH_KEYCHAIN = -25294


def _require() -> None:
    if not ON_MACOS:
        raise PlatformFeatureUnavailable("macOS system calls", "This code path runs only on macOS.")


def decode_xucred(raw: bytes) -> Tuple[int, int]:
    """(uid, first group id) from a `struct xucred`. Raises ValueError on an unknown layout."""
    if len(raw) < 12:
        raise ValueError("xucred too short")
    version, uid, ngroups = struct.unpack_from("=IIh", raw, 0)
    if version != XUCRED_VERSION:
        raise ValueError(f"unknown xucred version {version}")
    gid = struct.unpack_from("=I", raw, 12)[0] if ngroups > 0 and len(raw) >= 16 else -1
    return int(uid), int(gid)


def peer_credentials(conn) -> Tuple[int, int, int]:
    """(pid, uid, gid) of the peer of a connected AF_UNIX socket, from the kernel."""
    _require()
    uid, gid = decode_xucred(conn.getsockopt(SOL_LOCAL, LOCAL_PEERCRED, XUCRED_SIZE))  # pragma: no cover
    pid = struct.unpack("=i", conn.getsockopt(SOL_LOCAL, LOCAL_PEERPID, 4))[0]
    return int(pid), uid, gid


def boot_time_epoch() -> float:
    """kern.boottime (struct timeval) through sysctlbyname."""
    _require()
    import ctypes  # pragma: no cover - macOS only

    libc = ctypes.CDLL("/usr/lib/libc.dylib", use_errno=True)

    class timeval(ctypes.Structure):
        _fields_ = [("tv_sec", ctypes.c_long), ("tv_usec", ctypes.c_int32)]

    tv = timeval()
    size = ctypes.c_size_t(ctypes.sizeof(tv))
    if libc.sysctlbyname(b"kern.boottime", ctypes.byref(tv), ctypes.byref(size), None, ctypes.c_size_t(0)) != 0:
        return 0.0
    return float(tv.tv_sec) + tv.tv_usec / 1e6


# ------------------------------------------------------------------------------------------------ Keychain


class KeychainError(RuntimeError):
    def __init__(self, what: str, status: int) -> None:
        self.status = int(status)
        super().__init__(f"{what} failed (OSStatus {status})")


class _Keychain:  # pragma: no cover - macOS only
    """Generic-password items in the user's login keychain through SecItem*. Secrets never pass through argv, the
    environment or files."""

    def __init__(self) -> None:
        import ctypes

        self.c = ctypes
        cf = ctypes.cdll.LoadLibrary("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
        sec = ctypes.cdll.LoadLibrary("/System/Library/Frameworks/Security.framework/Security")
        vp = ctypes.c_void_p
        CFIndex = ctypes.c_long
        for name, res, args in (
            ("CFStringCreateWithCString", vp, [vp, ctypes.c_char_p, ctypes.c_uint32]),
            ("CFDataCreate", vp, [vp, ctypes.c_char_p, CFIndex]),
            ("CFDictionaryCreate", vp, [vp, ctypes.POINTER(vp), ctypes.POINTER(vp), CFIndex, vp, vp]),
            ("CFDataGetLength", CFIndex, [vp]),
            ("CFDataGetBytePtr", vp, [vp]),
            ("CFArrayGetCount", CFIndex, [vp]),
            ("CFArrayGetValueAtIndex", vp, [vp, CFIndex]),
            ("CFDictionaryGetValue", vp, [vp, vp]),
            ("CFStringGetLength", CFIndex, [vp]),
            ("CFStringGetMaximumSizeForEncoding", CFIndex, [CFIndex, ctypes.c_uint32]),
            ("CFStringGetCString", ctypes.c_bool, [vp, ctypes.c_char_p, CFIndex, ctypes.c_uint32]),
            ("CFGetTypeID", ctypes.c_ulong, [vp]),
            ("CFStringGetTypeID", ctypes.c_ulong, []),
            ("CFRelease", None, [vp]),
        ):
            fn = getattr(cf, name)
            fn.restype, fn.argtypes = res, args
        for name, args in (("SecItemAdd", [vp, ctypes.POINTER(vp)]), ("SecItemCopyMatching", [vp, ctypes.POINTER(vp)]),
                           ("SecItemUpdate", [vp, vp]), ("SecItemDelete", [vp])):
            fn = getattr(sec, name)
            fn.restype, fn.argtypes = ctypes.c_int32, args
        self.cf, self.sec = cf, sec
        self.key_cb = ctypes.addressof(ctypes.c_char.in_dll(cf, "kCFTypeDictionaryKeyCallBacks"))
        self.val_cb = ctypes.addressof(ctypes.c_char.in_dll(cf, "kCFTypeDictionaryValueCallBacks"))

        def k(name: str):
            return ctypes.c_void_p.in_dll(sec, name).value

        self.kSecClass = k("kSecClass")
        self.kSecClassGenericPassword = k("kSecClassGenericPassword")
        self.kSecAttrService = k("kSecAttrService")
        self.kSecAttrAccount = k("kSecAttrAccount")
        self.kSecAttrLabel = k("kSecAttrLabel")
        self.kSecAttrComment = k("kSecAttrComment")
        self.kSecValueData = k("kSecValueData")
        self.kSecReturnData = k("kSecReturnData")
        self.kSecReturnAttributes = k("kSecReturnAttributes")
        self.kSecMatchLimit = k("kSecMatchLimit")
        self.kSecMatchLimitOne = k("kSecMatchLimitOne")
        self.kSecMatchLimitAll = k("kSecMatchLimitAll")
        self.kCFBooleanTrue = ctypes.c_void_p.in_dll(cf, "kCFBooleanTrue").value
        self.UTF8 = 0x08000100

    # CoreFoundation helpers: every object we create is released by the caller's `_owned` list
    def _str(self, text: str, owned: list):
        ref = self.cf.CFStringCreateWithCString(None, text.encode("utf-8"), self.UTF8)
        owned.append(ref)
        return ref

    def _data(self, raw: bytes, owned: list):
        ref = self.cf.CFDataCreate(None, raw, len(raw))
        owned.append(ref)
        return ref

    def _dict(self, pairs, owned: list):
        n = len(pairs)
        keys = (self.c.c_void_p * n)(*[p[0] for p in pairs])
        vals = (self.c.c_void_p * n)(*[p[1] for p in pairs])
        ref = self.cf.CFDictionaryCreate(None, keys, vals, n, self.key_cb, self.val_cb)
        owned.append(ref)
        return ref

    def _release(self, owned: list) -> None:
        for ref in owned:
            if ref:
                self.cf.CFRelease(ref)

    def _to_text(self, ref) -> str:
        if not ref or self.cf.CFGetTypeID(ref) != self.cf.CFStringGetTypeID():
            return ""
        size = self.cf.CFStringGetMaximumSizeForEncoding(self.cf.CFStringGetLength(ref), self.UTF8) + 1
        buf = self.c.create_string_buffer(size)
        if not self.cf.CFStringGetCString(ref, buf, size, self.UTF8):
            return ""
        return buf.value.decode("utf-8", errors="replace")

    def _base(self, service: str, account: Optional[str], owned: list):
        pairs = [(self.kSecClass, self.kSecClassGenericPassword), (self.kSecAttrService, self._str(service, owned))]
        if account is not None:
            pairs.append((self.kSecAttrAccount, self._str(account, owned)))
        return pairs

    def put(self, service: str, account: str, secret: bytes, *, label: str, comment: str) -> None:
        owned: list = []
        try:
            base = self._base(service, account, owned)
            attrs = [(self.kSecValueData, self._data(secret, owned)), (self.kSecAttrLabel, self._str(label, owned)),
                     (self.kSecAttrComment, self._str(comment, owned))]
            status = self.sec.SecItemAdd(self._dict(base + attrs, owned), None)
            if status == ERR_SEC_DUPLICATE_ITEM:
                status = self.sec.SecItemUpdate(self._dict(base, owned), self._dict(attrs, owned))
            if status != 0:
                raise KeychainError("SecItemAdd", status)
        finally:
            self._release(owned)

    def get(self, service: str, account: str) -> Optional[bytes]:
        owned: list = []
        result = self.c.c_void_p()
        try:
            q = self._base(service, account, owned) + [(self.kSecReturnData, self.kCFBooleanTrue),
                                                       (self.kSecMatchLimit, self.kSecMatchLimitOne)]
            status = self.sec.SecItemCopyMatching(self._dict(q, owned), self.c.byref(result))
            if status == ERR_SEC_ITEM_NOT_FOUND:
                return None
            if status != 0:
                raise KeychainError("SecItemCopyMatching", status)
            n = self.cf.CFDataGetLength(result)
            return self.c.string_at(self.cf.CFDataGetBytePtr(result), n) if n else b""
        finally:
            if result.value:
                self.cf.CFRelease(result)
            self._release(owned)

    def list(self, service: str) -> List[Tuple[str, str, str]]:
        """(account, label, comment) of every item of `service`. Secrets are not read."""
        owned: list = []
        result = self.c.c_void_p()
        try:
            q = self._base(service, None, owned) + [(self.kSecReturnAttributes, self.kCFBooleanTrue),
                                                    (self.kSecMatchLimit, self.kSecMatchLimitAll)]
            status = self.sec.SecItemCopyMatching(self._dict(q, owned), self.c.byref(result))
            if status == ERR_SEC_ITEM_NOT_FOUND:
                return []
            if status != 0:
                raise KeychainError("SecItemCopyMatching", status)
            out = []
            for i in range(self.cf.CFArrayGetCount(result)):
                item = self.cf.CFArrayGetValueAtIndex(result, i)
                out.append((self._to_text(self.cf.CFDictionaryGetValue(item, self.kSecAttrAccount)),
                            self._to_text(self.cf.CFDictionaryGetValue(item, self.kSecAttrLabel)),
                            self._to_text(self.cf.CFDictionaryGetValue(item, self.kSecAttrComment))))
            return out
        finally:
            if result.value:
                self.cf.CFRelease(result)
            self._release(owned)

    def delete(self, service: str, account: str) -> bool:
        owned: list = []
        try:
            status = self.sec.SecItemDelete(self._dict(self._base(service, account, owned), owned))
            if status == ERR_SEC_ITEM_NOT_FOUND:
                return False
            if status != 0:
                raise KeychainError("SecItemDelete", status)
            return True
        finally:
            self._release(owned)


_KEYCHAIN: Optional[_Keychain] = None


def keychain() -> "_Keychain":
    global _KEYCHAIN
    _require()
    if _KEYCHAIN is None:  # pragma: no cover - macOS only
        _KEYCHAIN = _Keychain()
    return _KEYCHAIN
