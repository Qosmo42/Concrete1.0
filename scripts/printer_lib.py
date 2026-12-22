# -*- coding: utf-8 -*-
"""Raw Win32 printing helpers for the Pantum M6500W via DEVMODE (paper Oficio 216x343, manual feed)."""
import ctypes, ctypes.wintypes as wt, struct, sys, os, time

winspool = ctypes.WinDLL('winspool.drv', use_last_error=True)
gdi32 = ctypes.WinDLL('gdi32', use_last_error=True)

PRINTER_NAME = 'Pantum -Printer'
PAPER_OFICIO = 269           # custom id exposed by Pantum driver: Oficio 216.0 x 343.0 mm
PAPER_LEGAL = 5
BIN_MANUAL = 4               # DMBIN_MANUAL
BIN_AUTO = 7                 # DMBIN_AUTO

# DEVMODEW constants
DM_ORIENTATION = 0x00000001
DM_PAPERSIZE = 0x00000002
DM_PAPERLENGTH = 0x00000004
DM_PAPERWIDTH = 0x00000008
DM_SCALE = 0x00000010
DM_COPIES = 0x00000100
DM_DEFAULTSOURCE = 0x00000200
DM_PRINTQUALITY = 0x00000400
DM_COLOR = 0x00000800
DM_DUPLEX = 0x00001000
DM_OUT_BUFFER = 2
DM_IN_BUFFER = 8
DM_IN_PROMPT = 4
DM_OUT_DEFAULT = 1

class DEVMODEW(ctypes.Structure):
    _fields_ = [
        ('dmDeviceName', wt.WCHAR * 32),
        ('dmSpecVersion', wt.WORD), ('dmDriverVersion', wt.WORD),
        ('dmSize', wt.WORD), ('dmDriverExtra', wt.WORD),
        ('dmFields', wt.DWORD),
        ('dmOrientation', ctypes.c_short), ('dmPaperSize', ctypes.c_short),
        ('dmPaperLength', ctypes.c_short), ('dmPaperWidth', ctypes.c_short),
        ('dmScale', ctypes.c_short), ('dmCopies', ctypes.c_short),
        ('dmDefaultSource', ctypes.c_short), ('dmPrintQuality', ctypes.c_short),
        ('dmColor', ctypes.c_short), ('dmDuplex', ctypes.c_short),
        ('dmYResolution', ctypes.c_short), ('dmTTOption', ctypes.c_short), ('dmCollate', ctypes.c_short),
        ('dmFormName', wt.WCHAR * 32),
        ('dmLogPixels', wt.WORD),
        ('dmBitsPerPel', wt.DWORD), ('dmPelsWidth', wt.DWORD), ('dmPelsHeight', wt.DWORD),
        ('dmNup', wt.DWORD), ('dmDisplayFrequency', wt.DWORD),
        ('dmICMMethod', wt.DWORD), ('dmICMIntent', wt.DWORD), ('dmMediaType', wt.DWORD),
        ('dmDitherType', wt.DWORD), ('dmReserved1', wt.DWORD), ('dmReserved2', wt.DWORD),
        ('dmPanningWidth', wt.DWORD), ('dmPanningHeight', wt.DWORD),
    ]
assert ctypes.sizeof(DEVMODEW) == 220, ctypes.sizeof(DEVMODEW)

# Win32 prototypes
HANDLE = wt.HANDLE
winspool.OpenPrinterW.argtypes = [wt.LPCWSTR, ctypes.POINTER(HANDLE), ctypes.c_void_p]
winspool.OpenPrinterW.restype = wt.BOOL
winspool.ClosePrinter.argtypes = [HANDLE]; winspool.ClosePrinter.restype = wt.BOOL
winspool.DocumentPropertiesW.argtypes = [wt.HWND, HANDLE, wt.LPCWSTR, ctypes.c_void_p, ctypes.c_void_p, wt.DWORD]
winspool.DocumentPropertiesW.restype = ctypes.c_long

gdi32.CreateDCW.argtypes = [wt.LPCWSTR, wt.LPCWSTR, wt.LPCWSTR, ctypes.c_void_p]
gdi32.CreateDCW.restype = wt.HDC
gdi32.DeleteDC.argtypes = [wt.HDC]; gdi32.DeleteDC.restype = wt.BOOL
gdi32.GetDeviceCaps.argtypes = [wt.HDC, ctypes.c_int]; gdi32.GetDeviceCaps.restype = ctypes.c_int
gdi32.StartDocW.argtypes = [wt.HDC, ctypes.c_void_p]; gdi32.StartDocW.restype = ctypes.c_int
gdi32.StartPage.argtypes = [wt.HDC]; gdi32.StartPage.restype = ctypes.c_int
gdi32.EndPage.argtypes = [wt.HDC]; gdi32.EndPage.restype = wt.BOOL
gdi32.EndDoc.argtypes = [wt.HDC]; gdi32.EndDoc.restype = ctypes.c_int
gdi32.AbortDoc.argtypes = [wt.HDC]; gdi32.AbortDoc.restype = ctypes.c_int
gdi32.StretchDIBits.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint, wt.DWORD]
gdi32.StretchDIBits.restype = ctypes.c_int
gdi32.SetStretchBltMode.argtypes = [wt.HDC, ctypes.c_int]; gdi32.SetStretchBltMode.restype = ctypes.c_int

class DOCINFOW(ctypes.Structure):
    _fields_ = [('cbSize', ctypes.c_int), ('lpszDocName', wt.LPCWSTR), ('lpszOutput', wt.LPCWSTR),
                ('lpszDatatype', wt.LPCWSTR), ('fwType', wt.DWORD), ('dwData', wt.DWORD)]

class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [('biSize', wt.DWORD), ('biWidth', ctypes.c_long), ('biHeight', ctypes.c_long),
                ('biPlanes', wt.WORD), ('biBitCount', wt.WORD), ('biCompression', wt.DWORD),
                ('biSizeImage', wt.DWORD), ('biXPelsPerMeter', ctypes.c_long), ('biYPelsPerMeter', ctypes.c_long),
                ('biClrUsed', wt.DWORD), ('biClrImportant', wt.DWORD)]

class BITMAPINFO(ctypes.Structure):
    _fields_ = [('bmiHeader', BITMAPINFOHEADER), ('bmiColors', wt.DWORD * 3)]

def _open_printer():
    h = HANDLE()
    if not winspool.OpenPrinterW(PRINTER_NAME, ctypes.byref(h), None):
        raise ctypes.WinError(ctypes.get_last_error())
    return h

def get_devmode(hprinter, paper=PAPER_OFICIO, source=BIN_MANUAL, orientation=1, duplex=1, copies=1,
                paper_length=3430, paper_width=2160, patch=True):
    size = winspool.DocumentPropertiesW(None, hprinter, PRINTER_NAME, None, None, 0)
    if size <= 0: raise RuntimeError('DocumentProperties(size) failed: %r' % size)
    buf = ctypes.create_string_buffer(size)
    r = winspool.DocumentPropertiesW(None, hprinter, PRINTER_NAME, ctypes.cast(buf, ctypes.c_void_p), None, DM_OUT_BUFFER)
    if r < 0: raise RuntimeError('DocumentProperties(DM_OUT_BUFFER) failed: %r' % r)
    if patch:
        dm = DEVMODEW.from_buffer(buf)
        dm.dmFields |= (DM_ORIENTATION | DM_PAPERSIZE | DM_PAPERLENGTH | DM_PAPERWIDTH | DM_SCALE |
                        DM_DEFAULTSOURCE | DM_DUPLEX | DM_COPIES)
        dm.dmOrientation = orientation
        dm.dmPaperSize = paper
        dm.dmPaperLength = paper_length
        dm.dmPaperWidth = paper_width
        dm.dmScale = 100
        dm.dmCopies = copies
        dm.dmDefaultSource = source
        dm.dmDuplex = duplex
        out = ctypes.create_string_buffer(size)
        r2 = winspool.DocumentPropertiesW(None, hprinter, PRINTER_NAME,
                                          ctypes.cast(out, ctypes.c_void_p), ctypes.cast(buf, ctypes.c_void_p),
                                          DM_IN_BUFFER | DM_OUT_BUFFER)
        if r2 < 0: raise RuntimeError('DocumentProperties(DM_IN|DM_OUT) failed: %r' % r2)
        return out, size
    return buf, size

def describe(paper=PAPER_OFICIO, source=BIN_MANUAL, patch=True, paper_length=3430, paper_width=2160):
    h = _open_printer()
    try:
        buf, size = get_devmode(h, paper=paper, source=source, patch=patch, paper_length=paper_length, paper_width=paper_width)
        dm = DEVMODEW.from_buffer(buf)
        hdc = gdi32.CreateDCW('WINSPOOL', PRINTER_NAME, None, ctypes.cast(buf, ctypes.c_void_p))
        if not hdc: raise ctypes.WinError(ctypes.get_last_error())
        caps = {}
        for name, idx in (('HORZRES',8),('VERTRES',10),('PHYSICALWIDTH',110),('PHYSICALHEIGHT',111),
                          ('PHYSICALOFFSETX',112),('PHYSICALOFFSETY',113),('LOGPIXELSX',88),('LOGPIXELSY',90),
                          ('BITSPIXEL',12),('PLANES',14),('NUMCOLORS',24)):
            caps[name] = gdi32.GetDeviceCaps(hdc, idx)
        gdi32.DeleteDC(hdc)
        info = dict(devmode_size=size, dmSize=dm.dmSize, dmDriverExtra=dm.dmDriverExtra, dmFields=hex(dm.dmFields),
                    dmPaperSize=dm.dmPaperSize, dmPaperLength=dm.dmPaperLength, dmPaperWidth=dm.dmPaperWidth,
                    dmDefaultSource=dm.dmDefaultSource, dmOrientation=dm.dmOrientation, dmDuplex=dm.dmDuplex,
                    dmScale=dm.dmScale, caps=caps)
        return info
    finally:
        winspool.ClosePrinter(h)

def _prepare_page(bitmap_path, print_side_rotation=0, max_black_fraction=0.15):
    """Load a bitmap, convert to 1-bit (white=1), pack top-down DIB rows, build BITMAPINFO."""
    from PIL import Image
    import numpy as np
    im = Image.open(bitmap_path)
    if print_side_rotation:
        im = im.rotate(print_side_rotation, expand=True)
    if im.mode not in ('1', 'L'):
        im = im.convert('L')
    # convert to monochrome '1' with dithering disabled (threshold 128)
    if im.mode == 'L':
        im = im.point(lambda p: 255 if p >= 128 else 0, mode='1')
    w, h = im.size
    # PIL mode '1': True = white (255), False = black (0).
    # 1bpp DIB bits are palette indices: 0 -> bmiColors[0] (black), 1 -> bmiColors[1] (white).
    # Therefore bit 1 must mean WHITE. (Earlier bug: bits were inverted, printing black background.)
    bits_white = np.array(im, dtype=bool)
    black_fraction = 1.0 - float(bits_white.mean())
    if black_fraction > max_black_fraction:
        raise RuntimeError("Refusing to print %s: black coverage %.1f%% exceeds safe limit %.1f%% (inverted image?)" % (
            os.path.basename(bitmap_path), black_fraction * 100.0, max_black_fraction * 100.0))
    packed = np.packbits(bits_white, axis=1, bitorder='big')
    stride = ((w + 31) // 32) * 4
    if stride != packed.shape[1]:
        pad = np.zeros((h, stride - packed.shape[1]), dtype=np.uint8)
        packed = np.concatenate([packed, pad], axis=1)
    data = np.ascontiguousarray(packed)
    # BMP palette for 1bpp: colors black, white (BGRA)
    bmi = BITMAPINFO()
    bmi.bmiHeader.biSize = ctypes.sizeof(BITMAPINFOHEADER)
    bmi.bmiHeader.biWidth = w
    bmi.bmiHeader.biHeight = -h   # top-down
    bmi.bmiHeader.biPlanes = 1
    bmi.bmiHeader.biBitCount = 1
    bmi.bmiHeader.biCompression = 0
    bmi.bmiHeader.biSizeImage = int(data.nbytes)
    bmi.bmiHeader.biXPelsPerMeter = 23622
    bmi.bmiHeader.biYPelsPerMeter = 23622
    bmi.bmiHeader.biClrUsed = 2
    bmi.bmiHeader.biClrImportant = 2
    bmi.bmiColors[0] = 0x00000000  # black
    bmi.bmiColors[1] = 0x00FFFFFF  # white
    return dict(path=bitmap_path, w=w, h=h, data=data, bmi=bmi, black_fraction=black_fraction)

def print_bitmaps(bitmap_paths, paper=PAPER_OFICIO, source=BIN_MANUAL, print_side_rotation=0, offset_px=(0, 0),
                  doc_name='Conspect print', preview_only=False, max_black_fraction=0.15,
                  paper_length=3430, paper_width=2160, verbose=True):
    """Print several 1-bit/8-bit bitmaps as ONE multi-page print job (pages in the given order),
    each at 1:1 (one bitmap pixel = one printer dot) at the top-left of the printable area plus offset_px.
    Safety: refuses to print if the fraction of black pixels of any page exceeds max_black_fraction.
    """
    pages = [_prepare_page(p, print_side_rotation=print_side_rotation, max_black_fraction=max_black_fraction)
             for p in bitmap_paths]
    info = describe(paper=paper, source=source, paper_length=paper_length, paper_width=paper_width)
    if verbose:
        for i, pg in enumerate(pages):
            print("  job page %d/%d: %s  %dx%d px  black %.3f%%" % (
                i + 1, len(pages), os.path.basename(pg['path']), pg['w'], pg['h'], pg['black_fraction'] * 100.0))
    if preview_only:
        return info
    hpr = _open_printer()
    hdc = None
    doc_started = False
    try:
        buf, size = get_devmode(hpr, paper=paper, source=source, patch=True, paper_length=paper_length, paper_width=paper_width)
        hdc = gdi32.CreateDCW('WINSPOOL', PRINTER_NAME, None, ctypes.cast(buf, ctypes.c_void_p))
        if not hdc: raise ctypes.WinError(ctypes.get_last_error())
        di = DOCINFOW(); di.cbSize = ctypes.sizeof(DOCINFOW); di.lpszDocName = doc_name
        job = gdi32.StartDocW(hdc, ctypes.byref(di))
        if job <= 0: raise ctypes.WinError(ctypes.get_last_error())
        doc_started = True
        ox, oy = offset_px
        for pg in pages:
            if gdi32.StartPage(hdc) <= 0: raise ctypes.WinError(ctypes.get_last_error())
            gdi32.SetStretchBltMode(hdc, 3)  # COLORONCOLOR
            data_buf = (ctypes.c_ubyte * pg['data'].nbytes).from_buffer(pg['data'])
            res = gdi32.StretchDIBits(hdc, ox, oy, pg['w'], pg['h'], 0, 0, pg['w'], pg['h'],
                                      ctypes.cast(data_buf, ctypes.c_void_p), ctypes.byref(pg['bmi']), 0, 0x00CC0020)
            if res == 0: raise ctypes.WinError(ctypes.get_last_error())
            if not gdi32.EndPage(hdc): raise ctypes.WinError(ctypes.get_last_error())
        if gdi32.EndDoc(hdc) <= 0: raise ctypes.WinError(ctypes.get_last_error())
        doc_started = False
    except Exception:
        if hdc is not None:
            try:
                if doc_started: gdi32.AbortDoc(hdc)
            except Exception: pass
        raise
    finally:
        if hdc is not None:
            gdi32.DeleteDC(hdc)
        winspool.ClosePrinter(hpr)
    return info

def print_bitmap(bitmap_path, paper=PAPER_OFICIO, source=BIN_MANUAL, print_side_rotation=0, offset_px=(0, 0),
                 doc_name='Conspect print', preview_only=False, max_black_fraction=0.15,
                 paper_length=3430, paper_width=2160):
    """Print ONE bitmap (wrapper around print_bitmaps)."""
    return print_bitmaps([bitmap_path], paper=paper, source=source, print_side_rotation=print_side_rotation,
                         offset_px=offset_px, doc_name=doc_name, preview_only=preview_only,
                         max_black_fraction=max_black_fraction, paper_length=paper_length, paper_width=paper_width)

if __name__ == '__main__':
    import json
    if len(sys.argv) > 1 and sys.argv[1] == 'diag':
        for label, kw in (('default(patch=False)', dict(patch=False)), ('A4-auto', dict(paper=9, source=BIN_AUTO, patch=True)),
                          ('Oficio-manual', dict(paper=PAPER_OFICIO, source=BIN_MANUAL, patch=True))):
            try:
                info = describe(**kw)
                print(label, json.dumps(info, ensure_ascii=False))
            except Exception as e:
                print(label, 'ERROR', repr(e))
