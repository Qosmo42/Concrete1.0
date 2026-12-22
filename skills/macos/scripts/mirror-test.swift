// Native implementation for macos-display. The legacy status, modes and test commands still work.
import CoreGraphics
import CryptoKit
import Foundation

typealias ID = CGDirectDisplayID
struct Screen: Equatable, Codable {
  var id: ID
  var identity: String = ""
  var builtin = false
  var bounds: CGRect
  let mode: Int32
  let rotation: Double
  let refresh: Double
  let pixels: CGSize
  let active: Bool
  var mirrored: Bool
  var source: ID
}
struct Layout: Equatable, Codable {
  let main: ID
  let screens: [Screen]

  var ready: Bool {
    main != 0 && screens.count >= 2 && screens.contains { $0.id == main }
      && Set(screens.map(\.id)).count == screens.count
      && screens.allSatisfy {
        $0.id != 0 && $0.active && !$0.mirrored && $0.source == 0 && !$0.bounds.isEmpty
      }
  }
  func mirrors(_ original: Layout) -> Bool {
    main == original.main && screens.map(\.id) == original.screens.map(\.id)
      && screens.allSatisfy { $0.mirrored && $0.source == ($0.id == main ? 0 : main) }
  }
}
enum Problem: Error { case reason(String) }
func check(_ result: CGError, _ operation: String) throws {
  if result != .success { throw Problem.reason("\(operation) failed (\(result.rawValue))") }
}
func inspect() throws -> Layout {
  var count: UInt32 = 0
  try check(CGGetOnlineDisplayList(0, nil, &count), "Count displays")
  var ids = [ID](repeating: 0, count: Int(count) + 1)
  let capacity = UInt32(ids.count)
  try check(CGGetOnlineDisplayList(capacity, &ids, &count), "Display query")
  guard count < capacity else { throw Problem.reason("Inventory changed. Refresh status.") }
  let main = CGMainDisplayID()
  guard count > 0, main != 0 else {
    throw Problem.reason(
      "NO_DISPLAYS No GUI displays visible. Run in Terminal in the logged-in Mac desktop session.")
  }
  let screens = try ids.prefix(Int(count)).sorted().map { id -> Screen in
    guard let mode = CGDisplayCopyDisplayMode(id) else {
      throw Problem.reason("Cannot read a display mode")
    }
    // Keep raw serial numbers out of reports and saved profiles.
    let attributes = [
      CGDisplayVendorNumber(id), CGDisplayModelNumber(id), CGDisplaySerialNumber(id),
    ]
    let digest = SHA256.hash(data: attributes.withUnsafeBytes { Data($0) })
    let identity = digest.map { String(format: "%02x", $0) }.joined()
    return Screen(
      id: id, identity: identity, builtin: CGDisplayIsBuiltin(id) != 0, bounds: CGDisplayBounds(id),
      mode: mode.ioDisplayModeID,
      rotation: CGDisplayRotation(id), refresh: mode.refreshRate,
      pixels: CGSize(width: mode.pixelWidth, height: mode.pixelHeight),
      active: CGDisplayIsActive(id) != 0,
      mirrored: CGDisplayIsInMirrorSet(id) != 0,
      source: CGDisplayMirrorsDisplay(id))
  }
  return Layout(main: main, screens: screens)
}
func frequency(_ hz: Double) -> String {
  hz > 0 ? "\(hz) Hz" : "Hz unavailable"
}
func report(_ layout: Layout) {
  for s in layout.screens {
    let role = s.source != 0 ? "mirror of \(s.source)" : s.id == layout.main ? "main" : "extended"
    let group = s.mirrored && s.source == 0 ? " (mirror source)" : ""
    let size = "\(Int(s.bounds.width))x\(Int(s.bounds.height))"
    let pixels = "\(Int(s.pixels.width))x\(Int(s.pixels.height))"
    print(
      "Display \(s.id) · \(s.builtin ? "built-in" : "external") · \(role)\(group) · active \(s.active) · origin \(s.bounds.origin) · desktop \(size) · backing \(pixels) · mode \(s.mode) · \(frequency(s.refresh)) · rotation \(s.rotation)"
    )
  }
}
func listModes(_ value: String) throws {
  let layout = try inspect()
  guard let id = ID(value), let screen = layout.screens.first(where: { $0.id == id }),
    let modes = CGDisplayCopyAllDisplayModes(
      id, [kCGDisplayShowDuplicateLowResolutionModes: true] as CFDictionary) as? [CGDisplayMode],
    !modes.isEmpty
  else {
    throw Problem.reason("No modes for this ID. Run status and use a current display ID.")
  }
  guard let current = CGDisplayCopyDisplayMode(id), current.ioDisplayModeID == screen.mode else {
    throw Problem.reason("Display mode changed. Refresh status.")
  }
  for m in [current] + modes.filter({ $0.ioDisplayModeID != screen.mode }) {
    let label = m.ioDisplayModeID == screen.mode ? "current" : "available"
    print(
      "\(label) · mode \(m.ioDisplayModeID) · logical \(m.width)x\(m.height) · backing \(m.pixelWidth)x\(m.pixelHeight) · \(frequency(m.refreshRate))"
    )
  }
}
func brieflyMirror(expected: Layout) throws {
  let initial = try inspect()
  guard initial.ready, initial == expected else {
    throw Problem.reason("Layout changed since preflight. No change applied.")
  }
  var config: CGDisplayConfigRef?
  try check(CGBeginDisplayConfiguration(&config), "Begin configuration")
  guard let config else { throw Problem.reason("Missing display configuration") }
  do {
    for s in initial.screens where s.id != initial.main {
      try check(CGConfigureDisplayMirrorOfDisplay(config, s.id, initial.main), "Queue mirror")
    }
    guard try inspect() == initial else { throw Problem.reason("Display layout changed") }
  } catch {
    CGCancelDisplayConfiguration(config)
    throw error
  }
  // kCGConfigureForAppOnly is zero. macOS reverts the change on process exit.
  try check(CGCompleteDisplayConfiguration(config, []), "Apply temporary mirror")
  for _ in 0..<20 {
    Thread.sleep(forTimeInterval: 0.25)
    if let current = try? inspect(), current.mirrors(initial) {
      print("MIRROR_VERIFIED All secondary displays mirror the main display for five seconds.")
      fflush(stdout)
      Thread.sleep(forTimeInterval: 5)
      guard try inspect().mirrors(initial) else {
        throw Problem.reason("Mirror configuration changed during test")
      }
      return
    }
  }
  throw Problem.reason("Could not verify mirroring. Ending temporary configuration.")
}
// Keep the verification logic independent of the display driver for offline tests.
func roundTrip(
  before: Layout, runChild: (Layout) throws -> Bool,
  sample: () -> Layout?
) throws {
  guard before.ready else {
    throw Problem.reason("NOT_READY Need at least two active independent displays")
  }
  let mirrored = try runChild(before)
  // Require two consecutive matching samples after the child exits.
  var previousMatch = false
  for _ in 0..<40 {
    let matches = sample() == before
    if matches && previousMatch {
      guard mirrored else {
        throw Problem.reason("MIRROR_FAILED Original layout verified. Mirror phase unsuccessful.")
      }
      print("PASS Mirroring verified and original layout restored.")
      return
    }
    previousMatch = matches
  }
  throw Problem.reason(
    "RESTORE_UNVERIFIED Mirror phase \(mirrored ? "passed" : "failed"). Check current layout. Do not retry."
  )
}

func runHelper(_ before: Layout) throws -> Bool {
  let child = Process()
  child.executableURL = URL(fileURLWithPath: "/usr/bin/swift")
  let snapshot = try JSONEncoder().encode(before).base64EncodedString()
  child.arguments = [URL(fileURLWithPath: #filePath).path, "--mirror-child", snapshot]
  try child.run()
  child.waitUntilExit()
  return child.terminationReason == .exit && child.terminationStatus == 0
}

func main(_ args: [String]) throws {
  switch args {
  case [], ["status"]:
    let current = try inspect()
    report(current)
    print(
      current.ready
        ? "READY Independent displays for temporary mirror test"
        : "NOT_READY Temporary test requires at least two active independent displays")
  case let values where values.count == 2 && values[0] == "modes":
    try listModes(values[1])
  case ["test"]:
    let fd = try Store().lock()
    defer { close(fd) }
    let before = try inspect()
    report(before)
    fflush(stdout)
    try roundTrip(before: before, runChild: runHelper) {
      Thread.sleep(forTimeInterval: 0.25)
      return try? inspect()
    }
  case ["list"]:
    let layout = try inspect()
    for s in layout.screens {
      print(
        "\(s.id) \(s.builtin ? "built-in" : "external") \(s.id == layout.main ? "main" : s.source == 0 ? "extended" : "mirror-of-\(s.source)") x=\(Int(s.bounds.minX)) y=\(Int(s.bounds.minY))"
      )
    }
  case ["--help"], ["help"], ["-h"]: print(usage)
  default:
    if args.first != "--mirror-child" { return try manage(args) }
    guard args.count == 2, args.first == "--mirror-child",
      let data = Data(base64Encoded: args[1])
    else {
      throw Problem.reason(usage)
    }
    try brieflyMirror(expected: JSONDecoder().decode(Layout.self, from: data))
  }
}

let usage = """
  macos-display status | list | modes ID | test
  macos-display mirror --all | extend --all | arrange --layout horizontal
  macos-display profile save NAME | profile list | profile restore NAME | undo
  Append --dry-run to preview a layout change. Changes last for this login.
  """

func require(_ condition: Bool, _ why: String) throws {
  if !condition { throw Problem.reason(why) }
}

extension Layout {
  var independent: Bool {
    ready
      || (screens.count == 1 && screens[0].active && !screens[0].mirrored && screens[0].id == main)
  }

  func validate() throws {
    let ids = Set(screens.map(\.id))
    try require(
      main != 0 && ids.contains(main) && !ids.contains(0) && ids.count == screens.count,
      "Invalid display list")
    let leaders = screens.filter { $0.source == 0 }
    try require(
      leaders.contains { $0.id == main && $0.bounds.origin == .zero },
      "Missing main display at origin")
    for s in screens {
      try require(
        !s.bounds.isEmpty && Int32(exactly: s.bounds.minX) != nil
          && Int32(exactly: s.bounds.minY) != nil, "Invalid display bounds")
      if s.source != 0 {
        try require(
          s.mirrored && leaders.contains { $0.id == s.source && $0.mirrored },
          "Unknown mirror source")
      } else {
        try require(
          s.active && s.mirrored == screens.contains { $0.source == s.id },
          "Inactive or inconsistent display")
      }
    }
    for (i, s) in leaders.enumerated() {
      for other in leaders.dropFirst(i + 1) {
        try require(s.bounds.intersection(other.bounds).isEmpty, "Overlapping independent displays")
      }
    }
  }

  // Match by unique hardware fingerprint. If identical devices cannot be
  // disambiguated, never guess which panel should be the main display.
  func mapped(to live: Layout) throws -> Layout {
    try validate()
    try live.validate()
    try require(screens.count == live.screens.count, "Display count changed")
    var mapping = [ID: ID]()
    for s in screens {
      let candidates = live.screens.filter { $0.identity == s.identity && $0.builtin == s.builtin }
      try require(
        !s.identity.isEmpty && candidates.count == 1,
        "Missing or ambiguous display identity. Check connections.")
      try require(
        candidates[0].rotation == s.rotation,
        "Restore the recorded rotation before applying this layout")
      mapping[s.id] = candidates[0].id
    }
    try require(Set(mapping.values).count == screens.count, "Duplicate display identity")
    let updated = screens.map { s -> Screen in
      var copy = s
      copy.id = mapping[s.id]!
      copy.source = mapping[s.source] ?? 0
      return copy
    }
    return Layout(main: mapping[main]!, screens: updated.sorted { $0.id < $1.id })
  }

  func horizontal() throws -> Layout {
    try require(independent, "Extend displays before arranging them")
    let ordered = screens.sorted {
      ($0.bounds.minX, $0.bounds.minY, $0.id) < ($1.bounds.minX, $1.bounds.minY, $1.id)
    }
    var x = -ordered.prefix { $0.id != main }.reduce(CGFloat.zero) { $0 + $1.bounds.width }
    let row = ordered.map { s -> Screen in
      var copy = s
      copy.bounds.origin = CGPoint(x: x, y: 0)
      x += s.bounds.width
      return copy
    }
    let layout = Layout(main: main, screens: row.sorted { $0.id < $1.id })
    try layout.validate()
    return layout
  }
}

enum Target {
  case mirror, extend
  case exact(Layout)
  func matches(_ result: Layout, from original: Layout) -> Bool {
    guard result.main == original.main || isExact,
      result.screens.map(\.id) == original.screens.map(\.id),
      result.screens.map(\.identity) == original.screens.map(\.identity),
      (try? result.validate()) != nil
    else { return false }
    switch self {
    case .mirror: return result.mirrors(original)
    case .extend: return result.independent
    case .exact(let layout): return result == layout
    }
  }
  var isExact: Bool {
    if case .exact = self { return true }
    return false
  }
}

// One native transaction. Never set an origin on a mirror receiver, since
// doing so detaches it from its group. Restore modes only when necessary.
func apply(_ target: Target, from before: Layout, onSubmit: () -> Void = {}) throws {
  var transaction: CGDisplayConfigRef?
  try check(CGBeginDisplayConfiguration(&transaction), "Begin configuration")
  guard let config = transaction else { throw Problem.reason("Missing display configuration") }
  do {
    let desired: Layout?
    if case .exact(let saved) = target { desired = saved } else { desired = nil }
    for (i, screen) in before.screens.enumerated() {
      let source: ID
      switch target {
      case .mirror: source = screen.id == before.main ? 0 : before.main
      case .extend: source = 0
      case .exact(let layout): source = layout.screens[i].source
      }
      if source != screen.source && screen.source != 0 {
        try check(CGConfigureDisplayMirrorOfDisplay(config, screen.id, 0), "Unmirror")
      }
    }
    if let desired {
      for screen in desired.screens.filter({ $0.source == 0 }).sorted(by: {
        $0.id == desired.main && $1.id != desired.main
      }) {
        if before.screens.first(where: { $0.id == screen.id })?.mode != screen.mode {
          let modes =
            CGDisplayCopyAllDisplayModes(
              screen.id, [kCGDisplayShowDuplicateLowResolutionModes: true] as CFDictionary)
            as? [CGDisplayMode]
          guard
            let mode = modes?.first(where: {
              $0.ioDisplayModeID == screen.mode && CGFloat($0.pixelWidth) == screen.pixels.width
                && CGFloat($0.pixelHeight) == screen.pixels.height
                && $0.refreshRate == screen.refresh
            })
          else { throw Problem.reason("Recorded mode unavailable for display \(screen.id)") }
          try check(
            CGConfigureDisplayWithDisplayMode(config, screen.id, mode, nil), "Restore display mode")
        }
        try check(
          CGConfigureDisplayOrigin(
            config, screen.id, Int32(screen.bounds.minX), Int32(screen.bounds.minY)), "Set position"
        )
      }
    }
    for (i, s) in before.screens.enumerated() {
      let source = desired?.screens[i].source ?? (s.id == before.main ? 0 : before.main)
      if case .extend = target { continue }
      if source != 0 && source != s.source {
        try check(CGConfigureDisplayMirrorOfDisplay(config, s.id, source), "Configure mirror")
      }
    }
    try require(try inspect() == before, "Layout changed during preparation")
  } catch {
    CGCancelDisplayConfiguration(config)
    throw error
  }
  onSubmit()
  try check(CGCompleteDisplayConfiguration(config, .forSession), "Apply session display settings")
}

struct Change: Codable {
  let before: Layout
  let after: Layout
}

struct Store {
  let root: URL
  init() throws {
    if let location = ProcessInfo.processInfo.environment["MACOS_DISPLAY_HOME"],
      location.hasPrefix("/")
    {
      root = URL(fileURLWithPath: location, isDirectory: true)
    } else {
      root = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(
        "Library/Application Support/macos-display")
    }
    try FileManager.default.createDirectory(
      at: root, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
  }
  func file(_ name: String) -> URL { root.appendingPathComponent(name + ".json") }
  func read<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
    try JSONDecoder().decode(type, from: Data(contentsOf: file(name)))
  }
  func save<T: Encodable>(_ value: T, _ name: String, replace: Bool = true) throws {
    let data = try JSONEncoder().encode(value)
    try data.write(to: file(name), options: replace ? .atomic : .withoutOverwriting)
  }
  func exists(_ name: String) -> Bool { FileManager.default.fileExists(atPath: file(name).path) }
  func remove(_ name: String) throws { try FileManager.default.removeItem(at: file(name)) }
  func lock() throws -> Int32 {
    let fd = open(root.appendingPathComponent(".lock").path, O_CREAT | O_RDWR | O_NOFOLLOW, 0o600)
    guard fd >= 0 else { throw Problem.reason("Cannot open layout lock") }
    guard flock(fd, LOCK_EX | LOCK_NB) == 0 else {
      close(fd)
      throw Problem.reason("Another display operation is running")
    }
    return fd
  }
}

func profileName(_ name: String) throws -> String {
  try require(
    name.range(of: "^[A-Za-z0-9][A-Za-z0-9_-]{0,63}\\z", options: .regularExpression) != nil,
    "Use 1–64 letters, digits, hyphens or underscores, starting with a letter or digit")
  return "profile-" + name
}

func settled(_ accepts: (Layout) -> Bool) -> Layout? {
  var last: Layout?
  for _ in 0..<32 {
    Thread.sleep(forTimeInterval: 0.25)
    guard let value = try? inspect(), accepts(value) else {
      last = nil
      continue
    }
    if last == value { return value }
    last = value
  }
  return nil
}

func execute(_ target: Target, before: Layout, store: Store, undo: Bool) throws {
  // Durable recovery copy before any native call. A failed operation
  // must not erase the last verified undo entry.
  try store.save(before, "recovery")
  var submitted = false
  do {
    try apply(target, from: before) { submitted = true }
    guard let after = settled({ target.matches($0, from: before) }) else {
      throw Problem.reason("Requested layout did not settle")
    }
    if undo {
      try store.remove("undo")
    } else {
      try store.save(Change(before: before, after: after), "undo")
    }
    report(after)
    print("PASS Verified session layout")
  } catch {
    guard submitted else { throw error }
    let cause = String(describing: error)
    if let current = try? inspect(), current == before {
      throw Problem.reason("FAILED Original layout unchanged. " + cause)
    }
    if let current = try? inspect(), let restore = try? before.mapped(to: current),
      current.screens.map(\.id) == before.screens.map(\.id),
      (try? apply(.exact(restore), from: current)) != nil,
      settled({ $0 == restore }) != nil
    {
      throw Problem.reason("ROLLED_BACK Original layout verified. " + cause)
    }
    throw Problem.reason(
      "RESTORE_UNVERIFIED Check status and saved recovery layout at " + store.file("recovery").path
        + ". " + cause)
  }
}

func manage(_ arguments: [String]) throws {
  let preview = arguments.last == "--dry-run"
  let args = preview ? Array(arguments.dropLast()) : arguments
  let store = try Store()
  let fd = try store.lock()
  defer { close(fd) }
  if args == ["profile", "list"] && !preview {
    let names = try FileManager.default.contentsOfDirectory(atPath: store.root.path)
    for file in names.sorted() where file.hasPrefix("profile-") && file.hasSuffix(".json") {
      print(file.dropFirst(8).dropLast(5))
    }
    return
  }
  let before = try inspect()
  _ = try before.mapped(to: before)
  let target: Target
  switch args {
  case ["mirror", "--all"]:
    try require(before.screens.count >= 2, "Need at least two displays")
    target = .mirror
  case ["extend", "--all"]:
    // Prefer the actual prior geometry to guessing where the receivers belonged.
    if store.exists("undo"), let change = try? store.read("undo", as: Change.self),
      change.after == before, change.before.independent, !before.independent
    {
      target = .exact(try change.before.mapped(to: before))
    } else {
      target = .extend
    }
  case ["arrange", "--layout", "horizontal"]:
    target = .exact(try before.horizontal())
  case ["undo"]:
    try require(store.exists("undo"), "No verified change to undo")
    let change = try store.read("undo", as: Change.self)
    try require(
      try change.after.mapped(to: before) == before,
      "Layout drifted since the last change. Inspect status or restore a named profile.")
    target = .exact(try change.before.mapped(to: before))
  case let p where p.count == 3 && p[0] == "profile" && p[1] == "save" && !preview:
    let key = try profileName(p[2])
    try require(!store.exists(key), "Profile already exists. Choose a new name.")
    try store.save(before, key, replace: false)
    print("SAVED " + p[2])
    return
  case let p where p.count == 3 && p[0] == "profile" && p[1] == "restore":
    let key = try profileName(p[2])
    try require(store.exists(key), "Unknown profile. Run macos-display profile list")
    target = .exact(try store.read(key, as: Layout.self).mapped(to: before))
  default: throw Problem.reason(usage)
  }
  if target.matches(before, from: before) {
    print("UNCHANGED Already matches")
    return
  }
  if preview {
    print("PREVIEW " + args.joined(separator: " "))
    switch target {
    case .exact(let saved): report(saved)
    case .mirror: print("Mirror every other online screen from display \(before.main)")
    case .extend: print("Separate all receivers using macOS placement")
    }
    return
  }
  try execute(target, before: before, store: store, undo: args == ["undo"])
}

#if !OFFLINE_TEST
  do {
    try main(Array(CommandLine.arguments.dropFirst()))
  } catch Problem.reason(let message) {
    fputs("ERROR \(message)\n", stderr)
    exit(1)
  } catch {
    fputs("ERROR \(error)\n", stderr)
    exit(1)
  }
#endif
