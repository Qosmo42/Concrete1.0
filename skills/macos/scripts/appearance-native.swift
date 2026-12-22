// Local, per-user preferences and wallpaper for currently visible desktop Spaces.
// Only "apply" writes. No permission prompts, service restarts or private wallpaper databases.
import AppKit
import CryptoKit
import ImageIO

typealias Object = [String: Any]
typealias Option = NSWorkspace.DesktopImageOptionKey
struct Failure: Error, CustomStringConvertible {
  let description: String
  init(_ reason: String) { description = reason }
}
func require(_ valid: Bool, _ why: String) throws { if !valid { throw Failure(why) } }
let null = NSNull()
let global = kCFPreferencesAnyApplication
let dock = "com.apple.dock" as CFString
let saver = "com.apple.screensaver" as CFString
let fields: [String: (CFString, String)] = [
  "accent": (global, "AppleAccentColor"), "highlight": (global, "AppleHighlightColor"),
  "glass": (global, "NSGlassDiffusionSetting"),
  "wallpaperTint": (global, "AppleReduceDesktopTinting"),
  "screenSaverSeconds": (saver, "idleTime"), "dockSize": (dock, "tilesize"),
  "dockMagnificationSize": (dock, "largesize"), "dockAutohide": (dock, "autohide"),
  "dockMagnification": (dock, "magnification"), "dockPosition": (dock, "orientation"),
  "dockShowRecents": (dock, "show-recents"),
]
let style = "AppleInterfaceStyle"
let auto = "AppleInterfaceStyleSwitchesAutomatically"
let accents = ["graphite", "red", "orange", "yellow", "green", "blue", "purple", "pink"]
let highlights = [
  "graphite": "0.847059 0.847059 0.862745 Graphite", "red": "1.000000 0.733333 0.721569 Red",
  "orange": "1.000000 0.874510 0.701961 Orange", "yellow": "1.000000 0.937255 0.690196 Yellow",
  "green": "0.752941 0.964706 0.678431 Green", "blue": "0.698039 0.843137 1.000000 Blue",
  "purple": "0.968627 0.831373 1.000000 Purple", "pink": "1.000000 0.749020 0.823529 Pink",
]
func host(_ domain: CFString) -> CFString {
  CFEqual(domain, saver) ? kCFPreferencesCurrentHost : kCFPreferencesAnyHost
}
func read(_ domain: CFString, _ key: String) -> Any {
  CFPreferencesCopyValue(key as CFString, domain, kCFPreferencesCurrentUser, host(domain)) ?? null
}
func managed(_ domain: CFString, _ key: String) -> Bool {
  CFPreferencesAppValueIsForced(key as CFString, domain)
}
func rawValues() -> Object {
  var values = fields.mapValues { read($0.0, $0.1) }
  values["mode"] = ["style": read(global, style), "automatic": read(global, auto)]
  return values
}
func interpreted(_ raw: Object) -> Object {
  var result = raw
  let appearance = raw["mode"] as? Object ?? [:]
  let effective = (appearance["style"] as? String) == "Dark" ? "dark" : "light"
  result["mode"] = (appearance["automatic"] as? Bool == true) ? "auto" : effective
  result["effectiveMode"] = effective
  if let accent = raw["accent"] as? Int {
    result["accent"] = (-1...6).contains(accent) ? accents[accent + 1] : "custom"
  } else {
    result["accent"] = "multicolor"
  }
  if let highlight = raw["highlight"] as? String {
    result["highlight"] = highlights.first(where: { $0.value == highlight })?.key ?? "custom"
  } else {
    result["highlight"] = "accent"
  }
  if let glass = raw["glass"] as? Bool { result["glass"] = glass ? "tinted" : "clear" }
  if let reduce = raw["wallpaperTint"] as? Bool { result["wallpaperTint"] = !reduce }
  if raw["dockPosition"] is NSNull { result["dockPosition"] = "bottom" }
  let token = read(global, "AppleIconAppearanceTheme") as? String
  result["icons"] = null
  result["iconVariant"] = token as Any? ?? null
  if #available(macOS 26, *) {
    if let token {
      if token.hasPrefix("Regular") { result["icons"] = "dark" }
      if token.hasPrefix("Clear") { result["icons"] = "clear" }
      if token.hasPrefix("Tinted") { result["icons"] = "tinted" }
    } else {
      result["icons"] = "default"
    }
  }
  result["folder"] = null
  let module = read(saver, "moduleDict") as? Object
  result["screenSaverName"] = module?["moduleName"] ?? null
  return result
}
func identity(_ id: CGDirectDisplayID) -> String {
  let words = [CGDisplayVendorNumber(id), CGDisplayModelNumber(id), CGDisplaySerialNumber(id)]
  return SHA256.hash(data: words.withUnsafeBytes { Data($0) }).map { String(format: "%02x", $0) }
    .joined()
}
func screenID(_ s: NSScreen) -> CGDirectDisplayID {
  (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
}
func options(_ s: NSScreen) -> Object {
  let opts = NSWorkspace.shared.desktopImageOptions(for: s) ?? [:]
  var out: Object = [:]
  out["scaling"] = opts[.imageScaling]
  out["allowClipping"] = opts[.allowClipping]
  if let c = (opts[.fillColor] as? NSColor)?.usingColorSpace(.sRGB) {
    out["fillColor"] = [c.redComponent, c.greenComponent, c.blueComponent, c.alphaComponent]
  }
  return out
}
func describe(_ s: NSScreen) throws -> Object {
  let id = screenID(s)
  guard id != 0, let mode = CGDisplayCopyDisplayMode(id) else {
    throw Failure("Cannot read display mode")
  }
  let bounds = CGDisplayBounds(id)
  let url = NSWorkspace.shared.desktopImageURL(for: s)
  return [
    "id": id, "x": Int(bounds.minX), "y": Int(bounds.minY), "width": Int(bounds.width),
    "height": Int(bounds.height),
    "pixelWidth": mode.pixelWidth, "pixelHeight": mode.pixelHeight, "main": id == CGMainDisplayID(),
    "identity": identity(id), "source": CGDisplayMirrorsDisplay(id),
    "mirrored": CGDisplayIsInMirrorSet(id) != 0,
    "wallpaper": url?.path as Any? ?? null, "options": options(s),
  ]
}
func status() throws -> Object {
  let raw = rawValues()
  let screens = try NSScreen.screens.map(describe)
  var writable = fields.compactMap { name, item -> String? in
    if name == "glass"
      && !ProcessInfo.processInfo.isOperatingSystemAtLeast(
        .init(majorVersion: 26, minorVersion: 1, patchVersion: 0))
    {
      return nil
    }
    if name == "screenSaverSeconds" && raw[name] is NSNull { return nil }
    guard let original = raw[name], (try? validate(name, original)) != nil else { return nil }
    return managed(item.0, item.1) ? nil : name
  }
  if !managed(global, style) && !managed(global, auto), let pair = raw["mode"],
    (try? validate("mode", pair)) != nil
  {
    writable.append("mode")
  }
  if !screens.isEmpty && !managed("com.apple.desktop" as CFString, "locked") {
    writable.append("wallpaper")
  }
  return [
    "settings": interpreted(raw), "raw": raw, "screens": screens, "writable": writable.sorted(),
  ]
}
func output(_ obj: Object) throws {
  let data = try JSONSerialization.data(
    withJSONObject: obj, options: [.sortedKeys, .withoutEscapingSlashes])
  FileHandle.standardOutput.write(data + Data([10]))
}
func isBool(_ v: Any?) -> Bool {
  guard let n = v as? NSNumber else { return false }
  return CFGetTypeID(n) == CFBooleanGetTypeID()
}
func number(_ v: Any?) -> Double? {
  guard let n = v as? NSNumber, !isBool(n), n.doubleValue.isFinite else { return nil }
  return n.doubleValue
}
func validate(_ key: String, _ value: Any) throws {
  let bad = "Invalid preference value for " + key
  if key == "mode" {
    guard let pair = value as? Object else { throw Failure(bad) }
    try require(
      Set(pair.keys) == ["style", "automatic"]
        && (pair["style"] is NSNull || ["Dark", "Light"].contains(pair["style"] as? String ?? ""))
        && (pair["automatic"] is NSNull || isBool(pair["automatic"])), bad)
    return
  }
  guard fields[key] != nil else { throw Failure("Unknown preference " + key) }
  if value is NSNull { return }
  switch key {
  case "dockSize", "dockMagnificationSize":
    guard let n = number(value), (16...128).contains(n) else { throw Failure(bad) }
  case "dockPosition":
    try require(["bottom", "left", "right"].contains(value as? String ?? ""), bad)
  case "screenSaverSeconds":
    guard let n = number(value), Int32(exactly: n) != nil, n >= 0 else { throw Failure(bad) }
  case "accent":
    guard let n = number(value), Int(exactly: n) != nil, (-1...6).contains(n) else {
      throw Failure(bad)
    }
  case "highlight":
    guard let s = value as? String, s.count < 150, !s.contains("\n") else { throw Failure(bad) }
    let parts = s.split(separator: " ")
    try require(
      parts.count >= 3
        && parts.prefix(3).allSatisfy { Double($0).map { (0...1).contains($0) } ?? false }, bad)
  default: try require(isBool(value), bad)
  }
}
// Raw snapshots take precedence on restore, including absence of an override.
func plan(_ settings: Object, _ restore: Object, _ current: Object, _ writable: [String]) throws
  -> Object
{
  var changes: Object = [:]
  for key in Set(settings.keys).union(restore.keys) {
    try require(
      writable.contains(key) && current[key] != nil, "Manual or managed preference: " + key)
    let v: Any
    if let snapshot = restore[key] {
      v = snapshot
    } else {
      guard let requested = settings[key], !(requested is NSNull) else {
        throw Failure("Missing preference value")
      }
      let s = requested as? String ?? ""
      switch key {
      case "mode":
        guard let original = current[key] as? Object else { throw Failure("Missing mode") }
        switch s {
        case "auto": v = ["style": original["style"] ?? null, "automatic": true] as Object
        case "dark", "light":
          v = ["style": s == "dark" ? ("Dark" as Any) : null, "automatic": false] as Object
        default: throw Failure("Use light, dark or auto")
        }
      case "accent":
        if s == "multicolor" {
          v = null
        } else if let i = accents.firstIndex(of: s) {
          v = i - 1
        } else {
          throw Failure("Unsupported accent")
        }
      case "highlight":
        if s == "accent" {
          v = null
        } else if let h = highlights[s] {
          v = h
        } else {
          throw Failure("Unsupported highlight")
        }
      case "glass":
        try require(["clear", "tinted"].contains(s), "Invalid glass style")
        v = s == "tinted"
      case "wallpaperTint":
        guard isBool(requested), let enabled = requested as? Bool else {
          throw Failure("Expected wallpaperTint boolean")
        }
        v = !enabled
      default: v = requested
      }
    }
    try validate(key, v)
    try validate(key, current[key]!)
    changes[key] = v
  }
  return changes
}

func writePrefs(_ changes: Object) throws {
  func put(_ domain: CFString, _ key: String, _ value: Any) {
    let data: CFPropertyList? = value is NSNull ? nil : value as AnyObject
    CFPreferencesSetValue(key as CFString, data, domain, kCFPreferencesCurrentUser, host(domain))
  }
  for (name, value) in changes {
    if let (domain, key) = fields[name] {
      put(domain, key, value)
    } else if name == "mode", let pair = value as? Object {
      put(global, style, pair["style"]!)
      put(global, auto, pair["automatic"]!)
    }
  }
  for domain in [global, dock, saver]
  where changes.keys.contains(where: {
    CFEqual(fields[$0]?.0 ?? global, domain)
  }) {
    try require(
      CFPreferencesSynchronize(domain, kCFPreferencesCurrentUser, host(domain)),
      "Could not synchronize preferences")
  }
}

func decodeOptions(_ values: Object) throws -> [Option: Any] {
  try require(
    Set(values.keys).isSubset(of: ["scaling", "allowClipping", "fillColor"]),
    "Unknown desktop image option")
  var result: [Option: Any] = [:]
  if let v = values["scaling"] {
    guard let n = number(v), let i = Int(exactly: n), (0...3).contains(i) else {
      throw Failure("Invalid scaling")
    }
    result[.imageScaling] = i
  }
  if let v = values["allowClipping"] {
    try require(isBool(v), "Invalid clipping")
    result[.allowClipping] = v
  }
  if let v = values["fillColor"] {
    let c = (v as? [Any] ?? []).compactMap(number)
    try require(
      c.count == 4 && (v as? [Any])?.count == 4 && c.allSatisfy { (0...1).contains($0) },
      "Expected RGBA fill")
    result[.fillColor] = NSColor(srgbRed: c[0], green: c[1], blue: c[2], alpha: c[3])
  }
  return result
}
struct Wallpaper {
  let screen: NSScreen
  let image: URL
  let opts: [Option: Any]
  func matches() -> Bool {
    let ws = NSWorkspace.shared
    guard
      ws.desktopImageURL(for: screen)?.resolvingSymlinksInPath() == image.resolvingSymlinksInPath()
    else { return false }
    let observed = ws.desktopImageOptions(for: screen) ?? [:]
    for (key, value) in opts {
      if key == .fillColor {
        guard let a = (value as? NSColor)?.usingColorSpace(.sRGB),
          let b = (observed[key] as? NSColor)?.usingColorSpace(.sRGB)
        else { return false }
        let diffs = [
          a.redComponent - b.redComponent, a.greenComponent - b.greenComponent,
          a.blueComponent - b.blueComponent, a.alphaComponent - b.alphaComponent,
        ]
        if diffs.contains(where: { abs($0) > 0.005 }) { return false }
      } else if (value as? NSNumber) != (observed[key] as? NSNumber) {
        return false
      }
    }
    return true
  }
}
func wallpapers(_ items: [Object], _ writable: [String]) throws -> [Wallpaper] {
  var seen = Set<CGDirectDisplayID>()
  return try items.map { item in
    guard writable.contains("wallpaper"), let n = number(item["id"]),
      let id = CGDirectDisplayID(exactly: n),
      seen.insert(id).inserted, let screen = NSScreen.screens.first(where: { screenID($0) == id }),
      identity(id) == item["identity"] as? String, CGDisplayMirrorsDisplay(id) == 0
    else {
      throw Failure("Missing, stale, duplicate or mirrored receiver display")
    }
    guard let path = item["wallpaper"] as? String, path.hasPrefix("/"), !path.contains("\0") else {
      throw Failure("Wallpaper must be an absolute local file")
    }
    let url = URL(fileURLWithPath: path)
    guard try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true,
      let source = CGImageSourceCreateWithURL(url as CFURL, nil), CGImageSourceGetCount(source) > 0
    else { throw Failure("Wallpaper is not a readable image") }
    if let supplied = item["options"] {
      guard let obj = supplied as? Object else { throw Failure("Invalid options") }
      return Wallpaper(screen: screen, image: url, opts: try decodeOptions(obj))
    }
    return Wallpaper(
      screen: screen, image: url, opts: NSWorkspace.shared.desktopImageOptions(for: screen) ?? [:])
  }
}
func apply(_ request: Object) throws -> Object {
  try require(
    Set(request.keys).isSubset(of: ["screens", "settings", "raw"]), "Unknown request fields")
  guard let settings = (request["settings"] ?? Object()) as? Object,
    let restore = (request["raw"] ?? Object()) as? Object,
    let screens = (request["screens"] ?? [Object]()) as? [Object]
  else { throw Failure("Invalid apply request") }
  let initial = try status()
  guard let current = initial["raw"] as? Object, let writable = initial["writable"] as? [String]
  else { throw Failure("Cannot inspect preferences") }
  let changes = try plan(settings, restore, current, writable)
  let images = try wallpapers(screens, writable)
  try require(!changes.isEmpty || !images.isEmpty, "No changes specified")
  for image in images where !image.matches() {
    try NSWorkspace.shared.setDesktopImageURL(image.image, for: image.screen, options: image.opts)
  }
  // Avoid re-writing untouched preferences when restoring a complete profile.
  let writes = changes.filter { key, value in
    !(value as AnyObject).isEqual(current[key])
  }
  if !writes.isEmpty { try writePrefs(writes) }
  for _ in 0..<12 {
    let observed = rawValues()
    if NSDictionary(dictionary: changes).isEqual(
      to: observed.filter { changes.keys.contains($0.key) }) && images.allSatisfy({ $0.matches() })
    {
      return try status()
    }
    Thread.sleep(forTimeInterval: 0.15)
  }
  throw Failure("Read-back failed. Inspect current status before restoring touched settings.")
}
#if !OFFLINE_TEST
  do {
    switch Array(CommandLine.arguments.dropFirst()) {
    case ["status"]: try output(status())
    case ["apply"]:
      guard
        let payload = try JSONSerialization.jsonObject(
          with: FileHandle.standardInput.readDataToEndOfFile()) as? Object
      else { throw Failure("Expected a JSON request") }
      try output(apply(payload))
    default: throw Failure("Usage: swift appearance-native.swift status | apply")
    }
  } catch {
    fputs("ERROR \(error)\n", stderr)
    exit(1)
  }
#endif
