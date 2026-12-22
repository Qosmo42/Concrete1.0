"""macOS NSWindow 네이티브 타이틀바를 앱 다크 테마(#1E1E1E)와 일체화하는 경량 ctypes 유틸."""
from __future__ import annotations

import ctypes
import sys


def apply_dark_titlebar(widget, hex_color: str = "#1E1E1E") -> None:
    """
    macOS에서 시스템이 라이트 모드여도 창의 상단 타이틀바(닫기/축소/확대 영역)를
    앱 상단 바 색상(#1E1E1E)과 동일하게 맞추고 다크 외관(NSAppearanceNameDarkAqua)을 적용합니다.
    """
    if sys.platform != "darwin":
        return

    try:
        objc = ctypes.cdll.LoadLibrary("/usr/lib/libobjc.A.dylib")
        # AppKit 로드 보장
        ctypes.cdll.LoadLibrary("/System/Library/Frameworks/AppKit.framework/AppKit")

        objc.objc_getClass.restype = ctypes.c_void_p
        objc.objc_getClass.argtypes = [ctypes.c_char_p]

        objc.sel_registerName.restype = ctypes.c_void_p
        objc.sel_registerName.argtypes = [ctypes.c_char_p]

        # 기본 objc_msgSend 시그니처들
        msg_void = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)(
            ("objc_msgSend", objc)
        )
        msg_ptr = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)(
            ("objc_msgSend", objc)
        )
        msg_bool = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_bool)(
            ("objc_msgSend", objc)
        )
        msg_cstr = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_char_p)(
            ("objc_msgSend", objc)
        )
        msg_rgba = ctypes.CFUNCTYPE(
            ctypes.c_void_p,
            ctypes.c_void_p,
            ctypes.c_void_p,
            ctypes.c_double,
            ctypes.c_double,
            ctypes.c_double,
            ctypes.c_double,
        )(("objc_msgSend", objc))

        sel = lambda name: objc.sel_registerName(name.encode("utf-8"))
        cls = lambda name: objc.objc_getClass(name.encode("utf-8"))

        # Qt QWidget::winId() -> NSView* -> [NSView window] -> NSWindow*
        ns_view = ctypes.c_void_p(int(widget.winId()))
        if not ns_view.value:
            return
        ns_window = msg_void(ns_view, sel("window"))
        if not ns_window:
            return

        # 1) 다크 외관(NSAppearanceNameDarkAqua) 강제 적용
        ns_string_cls = cls("NSString")
        dark_name = msg_cstr(ns_string_cls, sel("stringWithUTF8String:"), b"NSAppearanceNameDarkAqua")
        ns_appearance_cls = cls("NSAppearance")
        dark_appearance = msg_ptr(ns_appearance_cls, sel("appearanceNamed:"), dark_name)
        if dark_appearance:
            msg_ptr(ns_window, sel("setAppearance:"), dark_appearance)

        # 2) 타이틀바 투명화 + 앱 상단 바 배경색(#1E1E1E) 동일 적용
        msg_bool(ns_window, sel("setTitlebarAppearsTransparent:"), True)

        hc = hex_color.lstrip("#")
        r = int(hc[0:2], 16) / 255.0
        g = int(hc[2:4], 16) / 255.0
        b = int(hc[4:6], 16) / 255.0
        ns_color_cls = cls("NSColor")
        bg_color = msg_rgba(
            ns_color_cls,
            sel("colorWithSRGBRed:green:blue:alpha:"),
            r,
            g,
            b,
            1.0,
        )
        if bg_color:
            msg_ptr(ns_window, sel("setBackgroundColor:"), bg_color)
    except Exception:
        pass
