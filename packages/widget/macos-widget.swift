import Cocoa
import WebKit
import Darwin

final class PixelOfficePanel: NSPanel {
  override var canBecomeKey: Bool { true }
  override var canBecomeMain: Bool { false }
}

final class WidgetAppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  let parentPid: Int32
  let widgetUrl: URL
  var pos: String
  var initWidth: CGFloat
  var initHeight: CGFloat
  var isPinned: Bool

  var panel: PixelOfficePanel!
  var webView: WKWebView!
  var parentWatchSource: DispatchSourceProcess?
  var interactiveTimer: Timer?
  var isShuttingDown = false
  var isCollapsed = false
  var savedExpandedFrame: NSRect?
  var collapsedOrigin: NSPoint?

  init(parentPid: Int32, widgetUrl: URL, pos: String, width: CGFloat, height: CGFloat, pinned: Bool) {
    self.parentPid = parentPid
    self.widgetUrl = widgetUrl
    self.pos = pos
    self.initWidth = max(300, min(1280, width))
    self.initHeight = max(210, min(860, height))
    self.isPinned = pinned
  }

  func computeFrame(pos: String, size: NSSize) -> NSRect {
    let screen = panel?.screen ?? NSScreen.main ?? NSScreen.screens.first
    let vf = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
    let w = max(300, min(1280, size.width))
    let h = max(210, min(860, size.height))
    let x: CGFloat
    let y: CGFloat
    if pos == "top-right" {
      x = round(vf.maxX - w - 14)
      y = round(vf.maxY - h - 14)
    } else {
      x = round(vf.minX + (vf.width - w) / 2.0)
      y = round(vf.maxY - h - 8)
    }
    return NSRect(x: max(vf.minX, x), y: max(vf.minY, y), width: w, height: h)
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    NSApp.setActivationPolicy(.accessory)

    let initialFrame = computeFrame(pos: pos, size: NSSize(width: initWidth, height: initHeight))
    let style: NSWindow.StyleMask = [.borderless, .nonactivatingPanel]
    panel = PixelOfficePanel(contentRect: initialFrame, styleMask: style, backing: .buffered, defer: false)
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = true
    panel.isMovable = false
    panel.hidesOnDeactivate = false
    panel.level = isPinned ? .floating : .normal
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]

    let container = NSView(frame: NSRect(origin: .zero, size: initialFrame.size))
    container.autoresizingMask = [.width, .height]
    container.wantsLayer = true
    container.layer?.cornerRadius = 12
    container.layer?.masksToBounds = true
    container.layer?.backgroundColor = NSColor(srgbRed: 0.082, green: 0.098, blue: 0.137, alpha: 1.0).cgColor

    let config = WKWebViewConfiguration()
    webView = WKWebView(frame: container.bounds, configuration: config)
    webView.autoresizingMask = [.width, .height]
    webView.navigationDelegate = self
    webView.setValue(false, forKey: "drawsBackground")
    container.addSubview(webView)

    panel.contentView = container
    panel.setFrame(initialFrame, display: true)
    panel.orderFrontRegardless()
    webView.load(URLRequest(url: widgetUrl))

    startParentWatchdog()
    startStdinCommandLoop()

    fputs("READY:macos-native\n", stdout)
    fflush(stdout)
  }

  func shutdown() {
    guard !isShuttingDown else { return }
    isShuttingDown = true
    stopInteractiveLoop()
    parentWatchSource?.cancel()
    parentWatchSource = nil
    DispatchQueue.main.async {
      self.panel?.orderOut(nil)
      NSApp.terminate(nil)
    }
  }

  func startParentWatchdog() {
    guard parentPid > 1 else { return }
    if kill(parentPid, 0) != 0 && errno == ESRCH {
      shutdown()
      return
    }
    let src = DispatchSource.makeProcessSource(identifier: parentPid, eventMask: .exit, queue: .main)
    src.setEventHandler { [weak self] in
      self?.shutdown()
    }
    src.resume()
    parentWatchSource = src
  }

  func startStdinCommandLoop() {
    DispatchQueue.global(qos: .userInteractive).async { [weak self] in
      while let line = readLine() {
        let cmd = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cmd.isEmpty else { continue }
        DispatchQueue.main.async {
          self?.handleCommand(cmd)
        }
        if cmd == "quit" { return }
      }
      // Stdin closed -> parent exited
      self?.shutdown()
    }
  }

  func stopInteractiveLoop() {
    if interactiveTimer != nil {
      interactiveTimer?.invalidate()
      interactiveTimer = nil
      panel?.invalidateShadow()
    }
  }

  func startDirectDrag() {
    stopInteractiveLoop()
    guard let panel = self.panel else { return }
    let startMouse = NSEvent.mouseLocation
    let startOrigin = panel.frame.origin
    interactiveTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 120.0, repeats: true) { [weak self] t in
      guard let self = self, let panel = self.panel else { t.invalidate(); return }
      if (NSEvent.pressedMouseButtons & 1) == 0 {
        self.stopInteractiveLoop()
        return
      }
      let cur = NSEvent.mouseLocation
      let nx = round(startOrigin.x + (cur.x - startMouse.x))
      let ny = round(startOrigin.y + (cur.y - startMouse.y))
      if nx != panel.frame.origin.x || ny != panel.frame.origin.y {
        panel.setFrameOrigin(NSPoint(x: nx, y: ny))
      }
    }
    if let timer = interactiveTimer {
      RunLoop.main.add(timer, forMode: .common)
    }
  }

  func startDirectResize() {
    stopInteractiveLoop()
    guard let panel = self.panel else { return }
    let startMouse = NSEvent.mouseLocation
    let startFrame = panel.frame
    let anchorLeft = startFrame.minX
    let anchorTop = startFrame.maxY
    interactiveTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 120.0, repeats: true) { [weak self] t in
      guard let self = self, let panel = self.panel else { t.invalidate(); return }
      if (NSEvent.pressedMouseButtons & 1) == 0 {
        self.stopInteractiveLoop()
        return
      }
      let cur = NSEvent.mouseLocation
      let dx = cur.x - startMouse.x
      let dyDown = startMouse.y - cur.y
      let nw = round(max(300, min(1280, startFrame.width + dx)))
      let nh = round(max(210, min(860, startFrame.height + dyDown)))
      let ny = round(anchorTop - nh)
      let nextFrame = NSRect(x: anchorLeft, y: ny, width: nw, height: nh)
      if abs(nextFrame.width - panel.frame.width) >= 1 || abs(nextFrame.height - panel.frame.height) >= 1 {
        panel.setFrame(nextFrame, display: true)
      }
    }
    if let timer = interactiveTimer {
      RunLoop.main.add(timer, forMode: .common)
    }
  }

  func setCollapsed(_ collapsed: Bool) {
    stopInteractiveLoop()
    guard let panel = self.panel else { return }
    let screen = panel.screen ?? NSScreen.main ?? NSScreen.screens.first
    let vf = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
    if collapsed {
      if !isCollapsed {
        savedExpandedFrame = panel.frame
        let f = panel.frame
        let mini: CGFloat = 58
        let rightAnchored = (vf.maxX - f.maxX) <= 120
        var nx = rightAnchored ? (f.maxX - mini) : f.minX
        var ny = f.maxY - mini
        nx = max(vf.minX, min(vf.maxX - mini, nx))
        ny = max(vf.minY, min(vf.maxY - mini, ny))
        isCollapsed = true
        panel.contentView?.layer?.cornerRadius = 15
        let nextFrame = NSRect(x: round(nx), y: round(ny), width: mini, height: mini)
        panel.setFrame(nextFrame, display: true, animate: false)
        collapsedOrigin = nextFrame.origin
      }
      return
    }
    if isCollapsed {
      let cur = panel.frame.origin
      let prevOrigin = collapsedOrigin ?? cur
      let dx = cur.x - prevOrigin.x
      let dy = cur.y - prevOrigin.y
      let base = savedExpandedFrame ?? computeFrame(pos: pos, size: NSSize(width: initWidth, height: initHeight))
      var nx = base.origin.x + dx
      var ny = base.origin.y + dy
      nx = max(vf.minX, min(vf.maxX - base.width, nx))
      ny = max(vf.minY, min(vf.maxY - base.height, ny))
      isCollapsed = false
      panel.contentView?.layer?.cornerRadius = 12
      panel.setFrame(NSRect(x: round(nx), y: round(ny), width: base.width, height: base.height), display: true, animate: false)
    }
  }

  func handleCommand(_ cmd: String) {
    if cmd == "drag" {
      startDirectDrag()
    } else if cmd == "resize" {
      if !isCollapsed { startDirectResize() }
    } else if cmd == "collapse:1" {
      setCollapsed(true)
    } else if cmd == "collapse:0" {
      setCollapsed(false)
    } else if cmd == "snap:top-center" {
      stopInteractiveLoop()
      isCollapsed = false
      panel.contentView?.layer?.cornerRadius = 12
      pos = "top-center"
      let sz = savedExpandedFrame?.size ?? panel.frame.size
      let frame = computeFrame(pos: "top-center", size: sz)
      panel.setFrame(frame, display: true, animate: false)
    } else if cmd == "snap:top-right" {
      stopInteractiveLoop()
      isCollapsed = false
      panel.contentView?.layer?.cornerRadius = 12
      pos = "top-right"
      let sz = savedExpandedFrame?.size ?? panel.frame.size
      let frame = computeFrame(pos: "top-right", size: sz)
      panel.setFrame(frame, display: true, animate: false)
    } else if cmd == "pin:1" {
      isPinned = true
      panel.level = .floating
      panel.orderFrontRegardless()
    } else if cmd == "pin:0" {
      isPinned = false
      panel.level = .normal
    } else if cmd == "quit" {
      shutdown()
    }
  }
}

func parseArg(_ flag: String, defaultValue: String) -> String {
  let args = CommandLine.arguments
  if let idx = args.firstIndex(of: flag), idx + 1 < args.count {
    return args[idx + 1]
  }
  return defaultValue
}

let urlStr = parseArg("--url", defaultValue: "http://127.0.0.1:4173/?widget=1")
let parentPid = Int32(parseArg("--parent-pid", defaultValue: "0")) ?? 0
let pos = parseArg("--pos", defaultValue: "top-center")
let width = CGFloat(Double(parseArg("--width", defaultValue: "450")) ?? 450)
let height = CGFloat(Double(parseArg("--height", defaultValue: "285")) ?? 285)
let pinned = parseArg("--pinned", defaultValue: "1") != "0"

guard let widgetUrl = URL(string: urlStr) else {
  fputs("INVALID_URL\n", stderr)
  exit(1)
}

let app = NSApplication.shared
let delegate = WidgetAppDelegate(parentPid: parentPid, widgetUrl: widgetUrl, pos: pos, width: width, height: height, pinned: pinned)
app.delegate = delegate
app.run()
