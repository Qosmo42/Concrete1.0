import AppKit
import ApplicationServices

struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ reason: String) { description = reason }
}

struct Screen: Codable, Equatable {
    let id: UInt32
    let bounds, work: CGRect
}

struct Window: Codable, Equatable {
    let id, app: String
    let launch: Date
    var frame: CGRect

    func at(_ rect: CGRect) -> Window {
        var copy = self
        copy.frame = rect
        return copy
    }
}

struct Desktop {
    let screens: [Screen]
    let windows: [Window]

    func find(_ id: String) throws -> Window {
        let matches = windows.filter { $0.id == id }
        guard matches.count == 1 else { throw Failure("Window \(id) missing or ambiguous. Refresh status.") }
        return matches[0]
    }

    func display(_ window: Window, _ requested: String?) throws -> Screen {
        if let name = requested {
            if name == "main", let first = screens.first { return first }
            guard let match = screens.first(where: { String($0.id) == name }) else {
                throw Failure("Unknown display. Refresh status.")
            }
            return match
        }
        let areas = screens.map { screen -> CGFloat in
            let overlap = screen.bounds.intersection(window.frame)
            return overlap.width * overlap.height
        }
        guard let best = areas.max(), best > 0, areas.filter({ $0 == best }).count == 1,
              let index = areas.firstIndex(of: best) else {
            throw Failure("Unclear source for \(window.id). Check the window manually.")
        }
        return screens[index]
    }
}

// A handle is bound to the selected AX element for the entire transaction.
struct Handle {
    let canMove, canResize: Bool
    let read: () throws -> CGRect
    let position: (CGPoint) throws -> Void
    let size: (CGSize) throws -> Void
}

struct Backend {
    let snapshot: () throws -> Desktop
    let connect: (Window) throws -> Handle
}

func currentDesktop() throws -> Desktop {
    let displays = NSScreen.screens
    guard let height = displays.first?.frame.height,
          let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                               kCGNullWindowID) as? [[String: Any]] else {
        throw Failure("Desktop unavailable. Use the Window menu in a local session.")
    }
    func topDown(_ rect: CGRect) -> CGRect {
        CGRect(x: rect.minX, y: height - rect.maxY, width: rect.width, height: rect.height)
    }
    let screens = try displays.map { screen -> Screen in
        guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? UInt32 else {
            throw Failure("Display identity unavailable.")
        }
        return Screen(id: id, bounds: topDown(screen.frame), work: topDown(screen.visibleFrame))
    }
    let windows = info.compactMap { row -> Window? in
        guard row[kCGWindowLayer as String] as? Int == 0,
              let pid = row[kCGWindowOwnerPID as String] as? pid_t,
              let number = row[kCGWindowNumber as String] as? UInt32,
              let bounds = row[kCGWindowBounds as String] as? NSDictionary,
              let frame = CGRect(dictionaryRepresentation: bounds), !frame.isEmpty,
              let app = NSRunningApplication(processIdentifier: pid), app.activationPolicy == .regular,
              let launch = app.launchDate, let bundle = app.bundleIdentifier else { return nil }
        return Window(id: "\(pid)-\(number)", app: bundle, launch: launch, frame: frame)
    }
    return Desktop(screens: screens, windows: windows)
}

func nativeHandle(_ window: Window) throws -> Handle {
    guard AXIsProcessTrusted() else {
        throw Failure("Accessibility denied. Use the manual Window menu or review Privacy & Security → Accessibility.")
    }
    guard let pid = pid_t(window.id.prefix(while: { $0 != "-" })) else { throw Failure("Invalid ID.") }
    let app = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(app, 2)
    func get(_ item: AXUIElement, _ key: String) -> CFTypeRef? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(item, key as CFString, &value) == .success else { return nil }
        return value
    }
    func frame(_ item: AXUIElement) throws -> CGRect {
        var point = CGPoint.zero
        var size = CGSize.zero
        guard let p = get(item, kAXPositionAttribute), let s = get(item, kAXSizeAttribute),
              CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID(),
              AXValueGetValue(p as! AXValue, .cgPoint, &point),
              AXValueGetValue(s as! AXValue, .cgSize, &size) else {
            throw Failure("Cannot read window frame.")
        }
        return CGRect(origin: point, size: size)
    }
    guard let items = get(app, kAXWindowsAttribute) as? [AXUIElement] else {
        throw Failure("Cannot inspect the selected app's windows.")
    }
    let matches = try items.filter { try frame($0) == window.frame }
    guard matches.count == 1 else { throw Failure("No unique frame match for \(window.id). Use the Window menu.") }
    let item = matches[0]
    func read() throws -> CGRect {
        guard get(item, kAXSubroleAttribute) as? String == kAXStandardWindowSubrole,
              get(item, kAXMinimizedAttribute) as? Bool == false,
              get(item, "AXFullScreen") as? Bool == false else {
            throw Failure("Require a readable standard window outside full screen.")
        }
        return try frame(item)
    }
    func writable(_ key: String) -> Bool {
        var flag = DarwinBoolean(false)
        return AXUIElementIsAttributeSettable(item, key as CFString, &flag) == .success && flag.boolValue
    }
    func put(_ key: String, _ value: AXValue?) throws {
        guard let value, AXUIElementSetAttributeValue(item, key as CFString, value) == .success else {
            throw Failure("The app rejected \(key) for \(window.id).")
        }
    }
    return Handle(canMove: writable(kAXPositionAttribute), canResize: writable(kAXSizeAttribute),
                  read: read, position: { point in
        var p = point
        try put(kAXPositionAttribute, AXValueCreate(.cgPoint, &p))
    }, size: { size in
        var s = size
        try put(kAXSizeAttribute, AXValueCreate(.cgSize, &s))
    })
}

func arrangement(_ kind: String, _ windows: [Window], _ area: CGRect, _ size: CGSize? = nil) throws -> [Window] {
    let count = windows.count
    let slots = ["left": (2,1,0), "right": (2,1,1), "top": (1,2,0), "bottom": (1,2,1),
                 "top-left": (2,2,0), "top-right": (2,2,1), "bottom-left": (2,2,2),
                 "bottom-right": (2,2,3), "fill": (1,1,0)]
    var cols = 1, rows = 1, start = 0
    switch kind {
    case "columns", "rows", "grid":
        guard (2...16).contains(count) else { throw Failure("Select 2–16 windows.") }
        cols = kind == "columns" ? count : kind == "rows" ? 1 : Int(ceil(sqrt(Double(count))))
        rows = (count + cols - 1) / cols
    default:
        guard count == 1, let first = windows.first else { throw Failure("Select one window.") }
        if ["move", "center", "resize"].contains(kind) {
            var rect = first.frame
            if let size { rect.size = size }
            guard rect.width <= area.width, rect.height <= area.height else {
                throw Failure("Window too large for destination. Request a resize first.")
            }
            if kind == "resize" {
                rect.origin.x = max(area.minX, min(rect.minX, area.maxX - rect.width))
                rect.origin.y = max(area.minY, min(rect.minY, area.maxY - rect.height))
            } else {
                rect.origin = CGPoint(x: floor(area.midX - rect.width/2), y: floor(area.midY - rect.height/2))
            }
            return [first.at(rect)]
        }
        guard let slot = slots[kind] else { throw Failure("Unknown tile.") }
        (cols, rows, start) = slot
    }
    return windows.enumerated().map { index, window in
        let col = (index + start) % cols, row = (index + start) / cols
        func x(_ i: Int) -> CGFloat { area.minX + floor(area.width * CGFloat(i) / CGFloat(cols)) }
        func y(_ i: Int) -> CGFloat { area.minY + floor(area.height * CGFloat(i) / CGFloat(rows)) }
        return window.at(CGRect(x: x(col), y: y(row), width: x(col+1)-x(col), height: y(row+1)-y(row)))
    }
}

struct Record: Codable {
    let screens: [Screen]
    let before, after: [Window]
}

struct Store {
    let root: URL
    var pending: URL { root.appendingPathComponent("pending.json") }
    var undo: URL { root.appendingPathComponent("undo.json") }
    func profile(_ name: String) throws -> URL {
        guard name.range(of: #"\A[A-Za-z0-9][A-Za-z0-9_-]{0,47}\z"#, options: .regularExpression) != nil
        else { throw Failure("Use 1–48 letters, digits, hyphens or underscores, starting with a letter or digit.") }
        return root.appendingPathComponent("profile-\(name).json")
    }
    func write(_ record: Record, to path: URL, new: Bool = false) throws {
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        let bytes = try JSONEncoder().encode(record)
        try bytes.write(to: path, options: new ? .withoutOverwriting : .atomic)
    }
    func read(_ path: URL) throws -> Record {
        try JSONDecoder().decode(Record.self, from: Data(contentsOf: path))
    }
}

func unique(_ windows: [Window]) throws {
    guard !windows.isEmpty, Set(windows.map(\.id)).count == windows.count else {
        throw Failure("Select distinct window IDs.")
    }
}

func commit(_ backend: Backend, _ store: Store, _ record: Record, dry: Bool, undo: Bool) throws {
    let fm = FileManager.default
    let pairs = Array(zip(record.before, record.after))
    var handles = [String: Handle]()
    func check(_ window: Window, _ handle: Handle) throws {
        let now = try backend.snapshot()
        guard now.screens == record.screens, try now.find(window.id) == window,
              try handle.read() == window.frame else {
            throw Failure("Display, identity or frame changed for \(window.id).")
        }
    }
    for (from, to) in pairs {
        guard from.at(to.frame) == to, !to.frame.isEmpty,
              record.screens.contains(where: { $0.bounds.intersects(to.frame) }) else {
            throw Failure("Invalid or stale target for \(from.id).")
        }
        let handle = try backend.connect(from)
        try check(from, handle)
        guard (from.frame.origin == to.frame.origin || handle.canMove),
              (from.frame.size == to.frame.size || handle.canResize) else {
            throw Failure("Placement unsupported for \(from.id).")
        }
        handles[from.id] = handle
        print("\(from.id) \(from.frame) → \(to.frame)")
    }
    let edits = pairs.filter { $0.0 != $0.1 }
    guard !edits.isEmpty else { print("UNCHANGED"); return }
    if dry { print("DRY RUN"); return }
    let recovery = Record(screens: record.screens, before: edits.map { $0.0 }, after: edits.map { $0.1 })
    try store.write(recovery, to: store.pending, new: true)
    var touched = [(Window, Window)]()
    var uncertain = Set<String>()
    func place(_ from: Window, _ to: Window, restoring: Bool) throws {
        let handle = handles[from.id]!
        var expected = from
        try check(expected, handle)
        if !restoring { touched.append((from, expected)) }
        func step(_ next: Window, _ write: () throws -> Void) throws {
            do {
                try write()
                for _ in 0..<12 {
                    if try handle.read() == next.frame { break }
                    Thread.sleep(forTimeInterval: 0.05)
                }
                try check(next, handle)
                expected = next
                if !restoring { touched[touched.count - 1].1 = expected }
            } catch {
                if (try? check(expected, handle)) == nil { uncertain.insert(from.id) }
                throw error
            }
        }
        if from.frame.origin != to.frame.origin {
            try step(from.at(CGRect(origin: to.frame.origin, size: from.frame.size))) {
                try handle.position(to.frame.origin)
            }
        }
        if from.frame.size != to.frame.size {
            try step(to) { try handle.size(to.frame.size) }
        }
    }
    do {
        for (from, to) in edits { try place(from, to, restoring: false) }
        for (_, to) in pairs { try check(to, handles[to.id]!) }
        if undo { try fm.removeItem(at: store.undo) }
        else { try store.write(recovery, to: store.undo) }
    } catch {
        for (from, observed) in touched.reversed() where !uncertain.contains(from.id) {
            do {
                try place(observed, from, restoring: true)
                print("Restored \(from.id)")
            } catch { uncertain.insert(from.id) }
        }
        if uncertain.isEmpty {
            try fm.removeItem(at: store.pending)
            throw error
        }
        throw Failure("\(error) Check \(uncertain.sorted()) manually against pending.json before further edits.")
    }
    try fm.removeItem(at: store.pending)
    print("PASS verified \(edits.count) changed frame(s)")
}

let usage = """
macos-windows status | capabilities
macos-windows move ID --display main|NUMBER
macos-windows resize ID WIDTH HEIGHT
macos-windows tile LAYOUT ID... [--display main|NUMBER]
  left right top bottom top-left top-right bottom-left bottom-right fill center
  columns rows grid (2–16 IDs, in order)
macos-windows profile save NAME ID... | profile list | profile restore NAME
macos-windows undo
Append --dry-run to any frame change. Coordinates and sizes use points.
"""

func run(_ args: [String], _ backend: Backend, _ store: Store) throws {
    if args.isEmpty || args == ["--help"] { print(usage); return }
    if args == ["capabilities"] {
        print("Accessibility trusted: \(AXIsProcessTrusted()). Frame support depends on each app.")
        print(usage)
        return
    }
    let fm = FileManager.default
    if args == ["profile", "list"] {
        guard fm.fileExists(atPath: store.root.path) else { print("No profiles"); return }
        for name in try fm.contentsOfDirectory(atPath: store.root.path).sorted()
            where name.hasPrefix("profile-") && name.hasSuffix(".json") {
            print(name.dropFirst(8).dropLast(5))
        }
        return
    }
    let desktop = try backend.snapshot()
    if args == ["status"] {
        for (i, screen) in desktop.screens.enumerated() {
            print("Display \(screen.id) \(i == 0 ? "main" : "") bounds \(screen.bounds) usable \(screen.work)")
        }
        for window in desktop.windows {
            let display = (try? desktop.display(window, nil)).map { String($0.id) } ?? "?"
            print("\(window.id) \(window.app) display \(display) \(window.frame)")
        }
        if fm.fileExists(atPath: store.pending.path) { print("Check pending.json for incomplete work.") }
        return
    }
    if args.starts(with: ["profile", "save"]), args.count >= 4 {
        let windows = try args.dropFirst(3).map(desktop.find)
        try unique(windows)
        try store.write(Record(screens: desktop.screens, before: windows, after: []),
                        to: store.profile(args[2]), new: true)
        print("Saved \(windows.count) frame(s)")
        return
    }
    var command = args
    let dry = command.last == "--dry-run"
    if dry { command.removeLast() }
    let undo = command == ["undo"]
    var before, after: [Window]
    if undo || (command.starts(with: ["profile", "restore"]) && command.count == 3) {
        let saved = try store.read(undo ? store.undo : store.profile(command[2]))
        guard saved.screens == desktop.screens else { throw Failure("Display layout or usable area changed.") }
        after = saved.before
        before = try after.map { try desktop.find($0.id) }
        guard !undo || before == saved.after else { throw Failure("Windows changed since the last edit. Undo stopped.") }
    } else {
        var destination: String?
        if command.count >= 2 && command[command.count-2] == "--display" {
            destination = command.removeLast()
            command.removeLast()
        }
        let kind: String
        var size: CGSize?
        if command.first == "move", command.count == 2, destination != nil {
            kind = "move"
            before = [try desktop.find(command[1])]
        } else if command.first == "resize", destination == nil, command.count == 4,
                  let w = UInt32(command[2]), let h = UInt32(command[3]), w > 0, h > 0 {
            kind = "resize"
            size = CGSize(width: CGFloat(w), height: CGFloat(h))
            before = [try desktop.find(command[1])]
        } else if command.first == "tile", command.count >= 3, !["move", "resize"].contains(command[1]) {
            kind = command[1]
            before = try command.dropFirst(2).map(desktop.find)
        } else { throw Failure(usage) }
        let screen = try desktop.display(before[0], destination)
        if destination == nil && before.contains(where: { (try? desktop.display($0, nil)) != screen }) {
            throw Failure("Choose one destination with --display.")
        }
        if kind == "move", try desktop.display(before[0], nil) == screen { print("UNCHANGED"); return }
        after = try arrangement(kind, before, screen.work, size)
    }
    try unique(before)
    guard !fm.fileExists(atPath: store.pending.path) else {
        throw Failure("An edit is running or incomplete. Check pending.json before proceeding.")
    }
    try commit(backend, store, Record(screens: desktop.screens, before: before, after: after), dry: dry, undo: undo)
}

#if !OFFLINE_TEST
do {
    umask(0o077)
    let home = ProcessInfo.processInfo.environment["MACOS_WINDOWS_HOME"] ??
        NSHomeDirectory() + "/Library/Application Support/macos-windows"
    guard home.hasPrefix("/") else { throw Failure("Require absolute MACOS_WINDOWS_HOME.") }
    try run(Array(CommandLine.arguments.dropFirst()), Backend(snapshot: currentDesktop, connect: nativeHandle),
            Store(root: URL(fileURLWithPath: home)))
} catch {
    let message = (error as? Failure)?.description ?? "Check private store access, record format and profile name."
    fputs("FAIL \(message)\n", stderr)
    exit(1)
}
#endif
