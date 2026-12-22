param(
  [int]$ParentPid = 0,
  [int]$ChildPid = 0,
  [string]$TitleNeedle = 'Pixel Office Mini',
  [string]$Pos = 'top-center',
  [int]$Width = 440,
  [int]$Height = 275,
  [int]$Pinned = 1
)

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class PixelOfficeNativeBridge {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left, Top, Right, Bottom; }

  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X, Y; }

  [DllImport("user32.dll")]
  public static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

  [DllImport("user32.dll")]
  public static extern uint GetDpiForWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll")]
  public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, out RECT pvParam, uint fWinIni);

  [DllImport("user32.dll")]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);

  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
  public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
  public static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

  [DllImport("user32.dll")]
  public static extern bool ReleaseCapture();

  [DllImport("user32.dll")]
  public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool GetCursorPos(out POINT lpPoint);

  [DllImport("user32.dll")]
  public static extern short GetAsyncKeyState(int vKey);

  [DllImport("gdi32.dll")]
  public static extern IntPtr CreateRoundRectRgn(int x1, int y1, int x2, int y2, int cx, int cy);

  [DllImport("user32.dll")]
  public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

  [DllImport("dwmapi.dll")]
  public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

  public static string GetWorkAreaDip() {
    EnableDpiAware();
    RECT wa;
    SystemParametersInfo(0x0030, 0, out wa, 0);
    // Approximate primary monitor DPI via desktop window
    uint dpi = 96;
    try { dpi = GetDpiForWindow(GetDesktopWindow()); } catch {}
    if (dpi < 96) dpi = 96;
    double scale = dpi / 96.0;
    int x = (int)Math.Round(wa.Left / scale);
    int y = (int)Math.Round(wa.Top / scale);
    int w = (int)Math.Round((wa.Right - wa.Left) / scale);
    int h = (int)Math.Round((wa.Bottom - wa.Top) / scale);
    return x + "," + y + "," + w + "," + h;
  }

  [DllImport("user32.dll")]
  public static extern IntPtr GetDesktopWindow();

  public static void EnableDpiAware() {
    try { SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch {}
  }

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  private static readonly System.Collections.Generic.HashSet<long> _ignoredHwnds = new System.Collections.Generic.HashSet<long>();

  public static void SnapshotExistingWindows(string needle) {
    _ignoredHwnds.Clear();
    EnumWindows((hWnd, lParam) => {
      var cls = new StringBuilder(128);
      if (GetClassName(hWnd, cls, cls.Capacity) <= 0) return true;
      if (cls.ToString().IndexOf("Chrome_WidgetWin", StringComparison.OrdinalIgnoreCase) < 0) return true;
      var sb = new StringBuilder(256);
      if (!string.IsNullOrEmpty(needle) && GetWindowText(hWnd, sb, sb.Capacity) > 0) {
        if (sb.ToString().IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0) {
          _ignoredHwnds.Add(hWnd.ToInt64());
        }
      }
      return true;
    }, IntPtr.Zero);
  }

  public static int GetWindowPid(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return 0;
    uint pid = 0;
    GetWindowThreadProcessId(hWnd, out pid);
    return (int)pid;
  }

  public static IntPtr FindWidgetWindow(int childPid, string needle) {
    IntPtr exactMatch = IntPtr.Zero;
    IntPtr titleMatch = IntPtr.Zero;
    IntPtr pidMatch = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      if (_ignoredHwnds.Contains(hWnd.ToInt64())) return true;
      var cls = new StringBuilder(128);
      if (GetClassName(hWnd, cls, cls.Capacity) <= 0) return true;
      if (cls.ToString().IndexOf("Chrome_WidgetWin", StringComparison.OrdinalIgnoreCase) < 0) return true;

      RECT wr;
      if (!GetWindowRect(hWnd, out wr) || (wr.Right - wr.Left) < 100 || (wr.Bottom - wr.Top) < 80) return true;

      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      bool matchesPid = (childPid > 0 && (int)pid == childPid);

      var sb = new StringBuilder(256);
      bool matchesTitle = false;
      if (!string.IsNullOrEmpty(needle) && GetWindowText(hWnd, sb, sb.Capacity) > 0) {
        if (sb.ToString().IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0) {
          matchesTitle = true;
        }
      }

      if (matchesPid && matchesTitle) {
        exactMatch = hWnd;
        return false;
      }
      if (matchesTitle && titleMatch == IntPtr.Zero) {
        titleMatch = hWnd;
      } else if (matchesPid && pidMatch == IntPtr.Zero) {
        pidMatch = hWnd;
      }
      return true;
    }, IntPtr.Zero);
    if (exactMatch != IntPtr.Zero) return exactMatch;
    if (titleMatch != IntPtr.Zero) return titleMatch;
    return pidMatch;
  }

  public static IntPtr FindByTitle(string needle) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      var sb = new StringBuilder(256);
      if (GetWindowText(hWnd, sb, sb.Capacity) > 0) {
        if (sb.ToString().IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0) {
          found = hWnd;
          return false;
        }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static IntPtr FindRenderHostChild(IntPtr parent) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(parent, (ch, lParam) => {
      var sb = new StringBuilder(128);
      if (GetClassName(ch, sb, sb.Capacity) > 0) {
        if (sb.ToString().IndexOf("Chrome_RenderWidgetHostHWND", StringComparison.OrdinalIgnoreCase) >= 0) {
          found = ch;
          return false;
        }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  private static int _measuredTitleBarPx = -1;

  public static void UpdateViewportHint(IntPtr hWnd, int viewportW, int viewportH) {
    if (hWnd == IntPtr.Zero || viewportH < 80) return;
    RECT wr, cr;
    if (!GetWindowRect(hWnd, out wr) || !GetClientRect(hWnd, out cr)) return;
    int clientH = cr.Bottom - cr.Top;
    int titleH = clientH - viewportH;
    // Edge/Chrome app-mode title bar is typically 0..72 physical px depending on DPI (100%..200%)
    if (titleH >= 0 && titleH <= 96) {
      _measuredTitleBarPx = titleH;
    }
  }

  public static RECT GetContentCropRelative(IntPtr hWnd) {
    RECT wr;
    GetWindowRect(hWnd, out wr);
    int winW = Math.Max(1, wr.Right - wr.Left);
    int winH = Math.Max(1, wr.Bottom - wr.Top);

    uint dpi = 96;
    try { dpi = GetDpiForWindow(hWnd); } catch {}
    if (dpi < 96) dpi = 96;
    double scale = dpi / 96.0;

    IntPtr child = FindRenderHostChild(hWnd);
    if (child != IntPtr.Zero) {
      RECT cr;
      if (GetWindowRect(child, out cr)) {
        int l = Math.Max(0, cr.Left - wr.Left);
        int t = Math.Max(0, cr.Top - wr.Top);
        int r = Math.Min(winW, cr.Right - wr.Left);
        int b = Math.Min(winH, cr.Bottom - wr.Top);
        if (r - l > 120 && b - t > 80) {
          return new RECT { Left = l, Top = t, Right = r, Bottom = b };
        }
      }
    }

    // Modern Edge (159+) / Views-hosted Chromium omits Chrome_RenderWidgetHostHWND:
    // measure exact Win32 client area via GetClientRect + ClientToScreen, plus viewport-derived titlebar height!
    RECT clientR;
    POINT clientOrigin = new POINT { X = 0, Y = 0 };
    if (GetClientRect(hWnd, out clientR) && ClientToScreen(hWnd, ref clientOrigin)) {
      int cl = Math.Max(0, clientOrigin.X - wr.Left);
      int ct = Math.Max(0, clientOrigin.Y - wr.Top);
      int crRight = Math.Min(winW, cl + (clientR.Right - clientR.Left));
      int cb = Math.Min(winH, ct + (clientR.Bottom - clientR.Top));
      int titleBar = _measuredTitleBarPx >= 0 ? _measuredTitleBarPx : (ct < (int)Math.Round(12 * scale) ? (int)Math.Round(32 * scale) : 0);
      int top = Math.Min(cb - 80, ct + titleBar);
      if (crRight - cl > 120 && cb - top > 80) {
        return new RECT { Left = cl, Top = top, Right = crRight, Bottom = cb };
      }
    }

    int side = (int)Math.Round(7 * scale);
    int fallbackTop = (int)Math.Round(32 * scale);
    return new RECT { Left = side, Top = fallbackTop, Right = Math.Max(side + 120, winW - side), Bottom = Math.Max(fallbackTop + 80, winH - side) };
  }

  private static bool _isCollapsed = false;
  private static RECT _savedExpandedRect;
  private static RECT _collapsedRect;
  private static int _savedCropLeft = 0;
  private static int _savedCropTop = 0;
  private static int _collapsedDipSize = 58;

  public static void ApplyCollapsedRegion(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    uint dpi = 96;
    try { dpi = GetDpiForWindow(hWnd); } catch {}
    if (dpi < 96) dpi = 96;
    double scale = dpi / 96.0;
    int miniPx = Math.Max(36, (int)Math.Round(_collapsedDipSize * scale));
    int radius = (int)Math.Round(15 * scale);
    int x1 = Math.Max(0, _savedCropLeft);
    int y1 = Math.Max(0, _savedCropTop);
    IntPtr rgn = CreateRoundRectRgn(x1, y1, x1 + miniPx + 1, y1 + miniPx + 1, radius, radius);
    if (rgn != IntPtr.Zero) {
      SetWindowRgn(hWnd, rgn, true);
    }
  }

  public static void ApplyExactContentRegion(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    if (_isCollapsed) {
      ApplyCollapsedRegion(hWnd);
      return;
    }
    uint dpi = 96;
    try { dpi = GetDpiForWindow(hWnd); } catch {}
    if (dpi < 96) dpi = 96;
    double scale = dpi / 96.0;

    RECT crop = GetContentCropRelative(hWnd);
    int radius = (int)Math.Round(18 * scale);
    int x1 = crop.Left + 1;
    int y1 = crop.Top + 1;
    int x2 = Math.Max(x1 + 100, crop.Right - 1);
    int y2 = Math.Max(y1 + 80, crop.Bottom - 1);
    IntPtr rgn = CreateRoundRectRgn(x1, y1, x2, y2, radius, radius);
    if (rgn != IntPtr.Zero) {
      SetWindowRgn(hWnd, rgn, true);
    }
  }

  public static void ApplyNativeBorderlessStyle(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    const int GWL_STYLE = -16;
    const int GWL_EXSTYLE = -20;
    const long WS_CAPTION = 0x00C00000L;
    const long WS_SYSMENU = 0x00080000L;
    const long WS_MINIMIZEBOX = 0x00020000L;
    const long WS_MAXIMIZEBOX = 0x00010000L;
    const long WS_POPUP = 0x80000000L;
    const long WS_THICKFRAME = 0x00040000L;
    const long WS_VISIBLE = 0x10000000L;
    const long WS_EX_APPWINDOW = 0x00040000L;
    const long WS_EX_TOOLWINDOW = 0x00000080L;

    ShowWindow(hWnd, 0); // SW_HIDE so taskbar drops icon cleanly

    long style = GetWindowLongPtr(hWnd, GWL_STYLE).ToInt64();
    style &= ~(WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX);
    style |= (WS_POPUP | WS_THICKFRAME | WS_VISIBLE);
    SetWindowLongPtr(hWnd, GWL_STYLE, new IntPtr(style));

    long exStyle = GetWindowLongPtr(hWnd, GWL_EXSTYLE).ToInt64();
    exStyle &= ~WS_EX_APPWINDOW;
    exStyle |= WS_EX_TOOLWINDOW;
    SetWindowLongPtr(hWnd, GWL_EXSTYLE, new IntPtr(exStyle));

    // Disable DWM non-client frame rendering so SetWindowRgn cleanly clips ALL 4 sides (including top!)
    try {
      int ncrp = 1; // DWMNCRP_DISABLED
      DwmSetWindowAttribute(hWnd, 2, ref ncrp, sizeof(int));
    } catch {}
  }

  private static int GetWindowRectWidth(IntPtr hWnd) {
    RECT r; return GetWindowRect(hWnd, out r) ? (r.Right - r.Left) : 0;
  }
  private static int GetWindowRectHeight(IntPtr hWnd) {
    RECT r; return GetWindowRect(hWnd, out r) ? (r.Bottom - r.Top) : 0;
  }

  public static bool SetCollapsed(IntPtr hWnd, bool collapsed, bool pinned, int iconDipSize) {
    if (hWnd == IntPtr.Zero) return false;
    Interlocked.Increment(ref _interactiveOpId);
    EnableDpiAware();
    uint dpi = 96;
    try { dpi = GetDpiForWindow(hWnd); } catch {}
    if (dpi < 96) dpi = 96;
    double scale = dpi / 96.0;

    RECT wa;
    SystemParametersInfo(0x0030, 0, out wa, 0);
    IntPtr insertAfter = pinned ? (IntPtr)(-1) : (IntPtr)(-2);
    uint flags = 0x0040 | 0x0010 | 0x0020; // SWP_SHOWWINDOW | SWP_NOACTIVATE | SWP_FRAMECHANGED

    if (collapsed) {
      if (!_isCollapsed) {
        RECT wr;
        if (!GetWindowRect(hWnd, out wr)) return false;
        RECT crop = GetContentCropRelative(hWnd);
        _savedExpandedRect = wr;
        _savedCropLeft = crop.Left;
        _savedCropTop = crop.Top;
        _collapsedDipSize = Math.Max(42, Math.Min(96, iconDipSize));

        int curW = Math.Max(1, wr.Right - wr.Left);
        int curH = Math.Max(1, wr.Bottom - wr.Top);
        int visLeft = wr.Left + crop.Left;
        int visTop = wr.Top + crop.Top;
        int visRight = wr.Left + crop.Right;
        int miniPx = (int)Math.Round(_collapsedDipSize * scale);
        bool rightAnchored = (wa.Right - visRight) <= (int)Math.Round(120 * scale);
        int targetVisX = rightAnchored ? (visRight - miniPx) : visLeft;
        int targetVisY = visTop;
        targetVisX = Math.Max(wa.Left, Math.Min(Math.Max(wa.Left, wa.Right - miniPx), targetVisX));
        targetVisY = Math.Max(wa.Top, Math.Min(Math.Max(wa.Top, wa.Bottom - miniPx), targetVisY));

        int winX = targetVisX - crop.Left;
        int winY = targetVisY - crop.Top;
        int chromeExtraW = Math.Max(0, crop.Left + Math.Max(0, curW - crop.Right));
        int chromeExtraH = Math.Max(0, crop.Top + Math.Max(0, curH - crop.Bottom));
        int outerW = miniPx + chromeExtraW;
        int outerH = miniPx + chromeExtraH;

        _isCollapsed = true;
        SetWindowPos(hWnd, insertAfter, winX, winY, outerW, outerH, flags);
        ShowWindow(hWnd, 4);
        GetWindowRect(hWnd, out _collapsedRect);
      }
      ApplyCollapsedRegion(hWnd);
      return true;
    }

    if (_isCollapsed) {
      RECT curRect;
      GetWindowRect(hWnd, out curRect);
      int dx = curRect.Left - _collapsedRect.Left;
      int dy = curRect.Top - _collapsedRect.Top;
      int savedW = Math.Max(260, _savedExpandedRect.Right - _savedExpandedRect.Left);
      int savedH = Math.Max(180, _savedExpandedRect.Bottom - _savedExpandedRect.Top);
      int nx = _savedExpandedRect.Left + dx;
      int ny = _savedExpandedRect.Top + dy;

      int minX = wa.Left - _savedCropLeft;
      int maxX = Math.Max(minX, wa.Right - savedW + _savedCropLeft);
      int minY = wa.Top - _savedCropTop;
      int maxY = Math.Max(minY, wa.Bottom - savedH + _savedCropTop);
      nx = Math.Max(minX, Math.Min(maxX, nx));
      ny = Math.Max(minY, Math.Min(maxY, ny));

      _isCollapsed = false;
      SetWindowPos(hWnd, insertAfter, nx, ny, savedW, savedH, flags);
      ShowWindow(hWnd, 4);
    }
    ApplyExactContentRegion(hWnd);
    return true;
  }

  public static bool PositionAndPin(IntPtr hWnd, string pos, int dipW, int dipH, bool pinned, bool keepSize) {
    if (hWnd == IntPtr.Zero) return false;
    Interlocked.Increment(ref _interactiveOpId);
    if (pos != "keep" && _isCollapsed) {
      _isCollapsed = false;
      keepSize = false;
    }
    EnableDpiAware();
    uint dpi = 96;
    try { dpi = GetDpiForWindow(hWnd); } catch {}
    if (dpi < 96) dpi = 96;
    double scale = dpi / 96.0;

    RECT wa;
    SystemParametersInfo(0x0030, 0, out wa, 0); // SPI_GETWORKAREA

    RECT crop = GetContentCropRelative(hWnd);
    int curW = GetWindowRectWidth(hWnd);
    int curH = GetWindowRectHeight(hWnd);
    int chromeExtraW = Math.Max(0, crop.Left + Math.Max(0, curW - crop.Right));
    int chromeExtraH = Math.Max(0, crop.Top + Math.Max(0, curH - crop.Bottom));
    if (chromeExtraW > 60) chromeExtraW = (int)Math.Round(16 * scale);
    if (chromeExtraH > 80) chromeExtraH = (int)Math.Round(44 * scale);

    int w = keepSize ? Math.Max(260, curW) : ((int)Math.Round(dipW * scale) + chromeExtraW);
    int h = keepSize ? Math.Max(180, curH) : ((int)Math.Round(dipH * scale) + chromeExtraH);

    int visW = Math.Max(200, w - chromeExtraW);
    int marginRight = (int)Math.Round(14 * scale);
    int marginTop = (int)Math.Round(44 * scale);
    int targetVisX = pos == "top-center"
      ? wa.Left + ((wa.Right - wa.Left) - visW) / 2
      : wa.Right - visW - marginRight;
    int targetVisY = pos == "top-center"
      ? wa.Top + (int)Math.Round(8 * scale)
      : wa.Top + marginTop;

    int x = targetVisX - crop.Left;
    int y = targetVisY - crop.Top;

    IntPtr insertAfter = pinned ? (IntPtr)(-1) : (IntPtr)(-2);
    uint flags = 0x0040 | 0x0010 | 0x0020; // SWP_SHOWWINDOW | SWP_NOACTIVATE | SWP_FRAMECHANGED
    if (pos == "keep") {
      flags |= 0x0002 | 0x0001; // SWP_NOMOVE | SWP_NOSIZE
    }
    bool ok = SetWindowPos(hWnd, insertAfter, x, y, w, h, flags);
    ShowWindow(hWnd, 4); // SW_SHOWNOACTIVATE
    ApplyExactContentRegion(hWnd);
    return ok;
  }

  private static int _interactiveOpId = 0;

  public static void StartDirectDrag(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    int myId = Interlocked.Increment(ref _interactiveOpId);
    var t = new Thread(() => {
      EnableDpiAware();
      POINT startCur;
      RECT startRect;
      if (!GetCursorPos(out startCur) || !GetWindowRect(hWnd, out startRect)) return;
      int lastX = startRect.Left;
      int lastY = startRect.Top;
      while (Thread.VolatileRead(ref _interactiveOpId) == myId && (GetAsyncKeyState(0x01) & 0x8000) != 0) {
        POINT cur;
        if (GetCursorPos(out cur)) {
          int nx = startRect.Left + (cur.X - startCur.X);
          int ny = startRect.Top + (cur.Y - startCur.Y);
          if (nx != lastX || ny != lastY) {
            SetWindowPos(hWnd, IntPtr.Zero, nx, ny, 0, 0, 0x0001 | 0x0004 | 0x0010); // SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE
            lastX = nx;
            lastY = ny;
          }
        }
        Thread.Sleep(8);
      }
    });
    t.IsBackground = true;
    t.Start();
  }

  public static void StartDirectResize(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    int myId = Interlocked.Increment(ref _interactiveOpId);
    var t = new Thread(() => {
      EnableDpiAware();
      POINT startCur;
      RECT startRect;
      if (!GetCursorPos(out startCur) || !GetWindowRect(hWnd, out startRect)) return;
      int startW = Math.Max(300, startRect.Right - startRect.Left);
      int startH = Math.Max(200, startRect.Bottom - startRect.Top);

      // Measure Chrome border insets ONCE before loop (zero EnumChildWindows during drag!)
      uint dpi = 96;
      try { dpi = GetDpiForWindow(hWnd); } catch {}
      if (dpi < 96) dpi = 96;
      double scale = dpi / 96.0;
      int radius = (int)Math.Round(18 * scale);
      RECT initCrop = GetContentCropRelative(hWnd);
      int padL = initCrop.Left + 1;
      int padT = initCrop.Top + 1;
      int padR = Math.Max(1, startW - initCrop.Right + 1);
      int padB = Math.Max(1, startH - initCrop.Bottom + 1);

      int minW = (int)Math.Round(300 * scale);
      int minH = (int)Math.Round(210 * scale);
      int maxW = (int)Math.Round(1280 * scale);
      int maxH = (int)Math.Round(860 * scale);
      int lastW = startW;
      int lastH = startH;
      while (Thread.VolatileRead(ref _interactiveOpId) == myId && (GetAsyncKeyState(0x01) & 0x8000) != 0) {
        POINT cur;
        if (GetCursorPos(out cur)) {
          int nw = Math.Max(minW, Math.Min(maxW, startW + (cur.X - startCur.X)));
          int nh = Math.Max(minH, Math.Min(maxH, startH + (cur.Y - startCur.Y)));
          if (Math.Abs(nw - lastW) >= 2 || Math.Abs(nh - lastH) >= 2) {
            IntPtr rgn = CreateRoundRectRgn(padL, padT, Math.Max(padL + 100, nw - padR), Math.Max(padT + 80, nh - padB), radius, radius);
            if (rgn != IntPtr.Zero) SetWindowRgn(hWnd, rgn, false);
            SetWindowPos(hWnd, IntPtr.Zero, 0, 0, nw, nh, 0x0002 | 0x0004 | 0x0010); // SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
            lastW = nw;
            lastH = nh;
          }
        }
        Thread.Sleep(12);
      }
      Thread.Sleep(60);
      if (Thread.VolatileRead(ref _interactiveOpId) == myId) ApplyExactContentRegion(hWnd);
    });
    t.IsBackground = true;
    t.Start();
  }

  public static void KillTree(int pid) {
    if (pid <= 0) return;
    try {
      var psi = new ProcessStartInfo("taskkill.exe", "/PID " + pid + " /T /F");
      psi.WindowStyle = ProcessWindowStyle.Hidden;
      psi.CreateNoWindow = true;
      psi.UseShellExecute = false;
      var p = Process.Start(psi);
      if (p != null) p.WaitForExit(3000);
    } catch {}
  }

  private static int _watchedChildPid = 0;

  public static void SetWatchedChildPid(int childPid) {
    Interlocked.Exchange(ref _watchedChildPid, childPid);
  }

  public static void StartParentWatchdog(int parentPid, int childPid) {
    if (parentPid <= 0) return;
    if (childPid > 0) Interlocked.Exchange(ref _watchedChildPid, childPid);
    var t = new Thread(() => {
      try { Process.GetProcessById(parentPid).WaitForExit(); } catch {}
      int cpid = Thread.VolatileRead(ref _watchedChildPid);
      if (cpid > 0) KillTree(cpid);
      Environment.Exit(0);
    });
    t.IsBackground = true;
    t.Start();
  }

  public static void StartChildWatchdog(int childPid) {
    if (childPid <= 0) return;
    var t = new Thread(() => {
      try { Process.GetProcessById(childPid).WaitForExit(); } catch {}
      Environment.Exit(0);
    });
    t.IsBackground = true;
    t.Start();
  }
}
'@

[PixelOfficeNativeBridge]::EnableDpiAware()
[PixelOfficeNativeBridge]::SnapshotExistingWindows($TitleNeedle)
[PixelOfficeNativeBridge]::StartParentWatchdog($ParentPid, $ChildPid)
[Console]::Out.WriteLine("WARM:" + [PixelOfficeNativeBridge]::GetWorkAreaDip())
[Console]::Out.Flush()

if ($ChildPid -le 0) {
  $firstLine = [Console]::In.ReadLine()
  if ($null -eq $firstLine -or $firstLine.Trim() -eq "quit") {
    exit 0
  }
  if ($firstLine.Trim().StartsWith("child:")) {
    $ChildPid = [int]$firstLine.Trim().Substring(6)
    [PixelOfficeNativeBridge]::SetWatchedChildPid($ChildPid)
  }
}

$deadline = [DateTime]::UtcNow.AddSeconds(15)
$hwnd = [IntPtr]::Zero
while ([DateTime]::UtcNow -lt $deadline) {
  $hwnd = [PixelOfficeNativeBridge]::FindWidgetWindow($ChildPid, $TitleNeedle)
  if ($hwnd -ne [IntPtr]::Zero) { break }
  Start-Sleep -Milliseconds 20
}
if ($hwnd -eq [IntPtr]::Zero) {
  [Console]::Out.WriteLine("NOT_FOUND")
  [Console]::Out.Flush()
  exit 0
}

# Resolve the ACTUAL owning PID of the live widget window (survives Edge compat-layer-relaunch!)
$realPid = [PixelOfficeNativeBridge]::GetWindowPid($hwnd)
if ($realPid -gt 0) {
  $ChildPid = $realPid
  [PixelOfficeNativeBridge]::SetWatchedChildPid($realPid)
}
[PixelOfficeNativeBridge]::StartChildWatchdog($ChildPid)

[PixelOfficeNativeBridge]::ApplyNativeBorderlessStyle($hwnd)
$isPinned = ($Pinned -ne 0)
$ok = [PixelOfficeNativeBridge]::PositionAndPin($hwnd, $Pos, $Width, $Height, $isPinned, $false)
Start-Sleep -Milliseconds 60
[PixelOfficeNativeBridge]::ApplyExactContentRegion($hwnd)
Start-Sleep -Milliseconds 180
[PixelOfficeNativeBridge]::ApplyExactContentRegion($hwnd)
[Console]::Out.WriteLine("READY:" + $hwnd.ToInt64() + ":" + $ok + ":" + $ChildPid)
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $cmd = $line.Trim()
  if ($cmd -eq "drag") {
    [PixelOfficeNativeBridge]::StartDirectDrag($hwnd)
  } elseif ($cmd -eq "resize") {
    [PixelOfficeNativeBridge]::StartDirectResize($hwnd)
  } elseif ($cmd -eq "refit") {
    [PixelOfficeNativeBridge]::ApplyExactContentRegion($hwnd)
  } elseif ($cmd.StartsWith("refit:")) {
    $parts = $cmd.Split(":")
    if ($parts.Length -ge 3) {
      $vw = 0; $vh = 0
      [int]::TryParse($parts[1], [ref]$vw) | Out-Null
      [int]::TryParse($parts[2], [ref]$vh) | Out-Null
      if ($vh -gt 0) {
        [PixelOfficeNativeBridge]::UpdateViewportHint($hwnd, $vw, $vh)
      }
    }
    [PixelOfficeNativeBridge]::ApplyExactContentRegion($hwnd)
  } elseif ($cmd -eq "collapse:1") {
    [PixelOfficeNativeBridge]::SetCollapsed($hwnd, $true, $isPinned, 58) | Out-Null
    Start-Sleep -Milliseconds 50
    [PixelOfficeNativeBridge]::ApplyCollapsedRegion($hwnd)
  } elseif ($cmd -eq "collapse:0") {
    [PixelOfficeNativeBridge]::SetCollapsed($hwnd, $false, $isPinned, 58) | Out-Null
    Start-Sleep -Milliseconds 60
    [PixelOfficeNativeBridge]::ApplyExactContentRegion($hwnd)
  } elseif ($cmd -eq "snap:top-center") {
    [PixelOfficeNativeBridge]::PositionAndPin($hwnd, "top-center", $Width, $Height, $isPinned, $true) | Out-Null
  } elseif ($cmd -eq "snap:top-right") {
    [PixelOfficeNativeBridge]::PositionAndPin($hwnd, "top-right", $Width, $Height, $isPinned, $true) | Out-Null
  } elseif ($cmd -eq "pin:1") {
    $isPinned = $true
    [PixelOfficeNativeBridge]::PositionAndPin($hwnd, "keep", $Width, $Height, $true, $true) | Out-Null
  } elseif ($cmd -eq "pin:0") {
    $isPinned = $false
    [PixelOfficeNativeBridge]::PositionAndPin($hwnd, "keep", $Width, $Height, $false, $true) | Out-Null
  } elseif ($cmd -eq "quit") {
    break
  }
}
