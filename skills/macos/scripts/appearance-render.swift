// Stateless renderer. Never accesses the desktop or changes preferences.
import AppKit
import CoreImage
import ImageIO

typealias JSON = [String: Any]
struct Failure: Error, CustomStringConvertible {
  let description: String
  init(_ message: String) { description = message }
}
func need(_ valid: Bool, _ message: String) throws { if !valid { throw Failure(message) } }
func path(_ name: String?) throws -> URL {
  guard let name, name.hasPrefix("/"), !name.contains("\0") else {
    throw Failure("Expected an absolute local path")
  }
  return URL(fileURLWithPath: name)
}
struct Screen: Decodable {
  let id: Int, x: Int, y: Int, width: Int, height: Int
  let pixelWidth: Int?, pixelHeight: Int?, main: Bool?, source: Int?, wallpaper: String?
  var rect: CGRect { CGRect(x: x, y: y, width: width, height: height) }
  var size: (Int, Int) {
    let w = pixelWidth ?? width
    let h = pixelHeight ?? height
    return (w > h) != (width > height) ? (h, w) : (w, h)
  }
}
struct Frame: Decodable {
  let image: String, time: Double?, altitude: Double?, azimuth: Double?
}
struct Settings: Decodable {
  let mode: String?, effectiveMode: String?, accent: String?, glass: String?, icons: String?,
    dockPosition: String?, dockAutohide: Bool?
}
struct Request: Decodable {
  let fit: String?
  let action: String, output: String?, layout: String?, image: String?, dark: String?,
    light: String?
  let screens: [Screen]?, frames: [Frame]?, settings: Settings?, name: String?, palette: [String]?
}
let space = CGColorSpace(name: CGColorSpace.sRGB)!
func context(_ w: Int, _ h: Int) throws -> CGContext {
  guard
    let c = CGContext(
      data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
  else { throw Failure("Cannot allocate image buffer") }
  c.interpolationQuality = .high
  return c
}
func read(_ file: String?, maxEdge: Int = 32768, frame: Int = 0) throws -> CGImage {
  let url = try path(file)
  guard let s = CGImageSourceCreateWithURL(url as CFURL, nil) else {
    throw Failure("Input is missing or not an image")
  }
  let i = frame < CGImageSourceGetCount(s) ? frame : 0
  guard let info = CGImageSourceCopyPropertiesAtIndex(s, i, nil) as? [CFString: Any],
    let w = info[kCGImagePropertyPixelWidth] as? Int,
    let h = info[kCGImagePropertyPixelHeight] as? Int,
    w > 0, h > 0, w <= 32768, h <= 32768, w * h <= 110_000_000
  else { throw Failure("Invalid or oversized image") }
  let options: [CFString: Any] = [
    kCGImageSourceCreateThumbnailFromImageAlways: true,
    kCGImageSourceCreateThumbnailWithTransform: true,
    kCGImageSourceThumbnailMaxPixelSize: min(maxEdge, max(w, h)),
  ]
  guard let img = CGImageSourceCreateThumbnailAtIndex(s, i, options as CFDictionary) else {
    throw Failure("Failed to decode image")
  }
  return img
}

// Fit the union of logical screens, including gaps and offsets. Keep the
// source coordinates fractional so adjacent display crops share an edge.
func frame(_ image: CGImage, _ bounds: CGRect, _ contain: Bool) -> CGRect {
  let x = bounds.width / CGFloat(image.width)
  let y = bounds.height / CGFloat(image.height)
  let scale = contain ? min(x, y) : max(x, y)
  let w = CGFloat(image.width) * scale
  let h = CGFloat(image.height) * scale
  return CGRect(x: bounds.midX - w / 2, y: bounds.midY - h / 2, width: w, height: h)
}
func crop(
  _ image: CGImage, _ screen: Screen, _ canvas: CGRect, contain: Bool, _ maxEdge: Int? = nil
) throws
  -> CGImage
{
  let (pw, ph) = screen.size
  let scale = min(1, CGFloat(maxEdge ?? max(pw, ph)) / CGFloat(max(pw, ph)))
  let w = max(1, Int((CGFloat(pw) * scale).rounded()))
  let h = max(1, Int((CGFloat(ph) * scale).rounded()))
  let c = try context(w, h)
  let target = frame(image, canvas, contain)
  c.scaleBy(x: CGFloat(w) / screen.rect.width, y: CGFloat(h) / screen.rect.height)
  func local(_ rect: CGRect) -> CGRect {
    CGRect(
      x: rect.minX - screen.rect.minX, y: screen.rect.maxY - rect.maxY, width: rect.width,
      height: rect.height)
  }
  if contain && (target.width + 0.001 < canvas.width || target.height + 0.001 < canvas.height) {
    // Blur a small, shared copy in canvas coordinates and feather only the
    // two outer boundaries. Preserve the subject and all display seams.
    let f = 896 / max(canvas.width, canvas.height)
    let sw = max(1, Int((canvas.width * f).rounded()))
    let sh = max(1, Int((canvas.height * f).rounded()))
    let sample = try context(sw, sh)
    sample.scaleBy(x: CGFloat(sw) / canvas.width, y: CGFloat(sh) / canvas.height)
    let fill = frame(image, canvas, false)
    sample.draw(
      image,
      in: CGRect(
        x: fill.minX - canvas.minX, y: canvas.maxY - fill.maxY, width: fill.width,
        height: fill.height))
    guard let small = sample.makeImage() else { throw Failure("Cannot create ambient edges") }
    let original = CIImage(cgImage: small)
    let soft = original.clampedToExtent().applyingGaussianBlur(sigma: 6).cropped(
      to: original.extent)
    guard
      let backdrop = CIContext(options: [.cacheIntermediates: false]).createCGImage(
        soft, from: original.extent)
    else { throw Failure("Cannot render ambient edges") }
    c.draw(backdrop, in: local(canvas))
    c.setFillColor(red: 0.01, green: 0.02, blue: 0.04, alpha: 0.3)
    c.fill(local(canvas))
    let horizontal = target.width + 0.001 < canvas.width
    let mask = try context(horizontal ? 1024 : 1, horizontal ? 1 : 1024)
    for i in 0..<1024 {
      let x = min(1, CGFloat(min(i, 1023 - i)) / 74)
      mask.setFillColor(gray: 1, alpha: x * x * (3 - 2 * x))
      mask.fill(CGRect(x: horizontal ? i : 0, y: horizontal ? 0 : i, width: 1, height: 1))
    }
    guard let fade = mask.makeImage() else { throw Failure("Cannot blend ambient edges") }
    c.clip(to: local(target), mask: fade)
  }
  c.draw(image, in: local(target))
  guard let rendered = c.makeImage() else { throw Failure("Cannot render screen") }
  return rendered
}

struct SequencePlan {
  let inputs: [String], metadataKey: String, plist: JSON
  init(_ r: Request) throws {
    if let frames = r.frames {
      try need(
        (2...24).contains(frames.count) && r.dark == nil && r.light == nil,
        "Provide 2–24 timed or solar frames")
      inputs = frames.map(\.image)
      var points = [JSON]()
      if frames.first?.time != nil {
        metadataKey = "h24"
        var previous = -1.0
        for (i, f) in frames.enumerated() {
          guard let t = f.time, t > previous, t < 1, i == 0 ? t == 0 : true, f.altitude == nil,
            f.azimuth == nil
          else {
            throw Failure("Times must start at zero and increase in fractions of a day below 1")
          }
          previous = t
          points.append(["i": i, "t": t])
        }
        plist = ["ti": points]
      } else {
        metadataKey = "solar"
        for (i, f) in frames.enumerated() {
          guard let a = f.altitude, let z = f.azimuth, (-90...90).contains(a),
            (0...360).contains(z), f.time == nil
          else { throw Failure("Solar positions need altitude ±90 and azimuth 0–360") }
          points.append(["i": i, "a": a, "z": z])
        }
        plist = ["si": points]
      }
    } else {
      guard let l = r.light, let d = r.dark else {
        throw Failure("Provide both a light and a dark image")
      }
      inputs = [l, d]
      metadataKey = "apr"
      plist = ["l": 0, "d": 1]
    }
  }
}

func encode(_ file: URL, plan: SequencePlan? = nil, get: (Int) throws -> CGImage) throws {
  let count = plan?.inputs.count ?? 1
  let buffer = NSMutableData()
  guard
    let dest = CGImageDestinationCreateWithData(
      buffer, (plan == nil ? "public.png" : "public.heic") as CFString, count, nil)
  else { throw Failure("Cannot create image encoder") }
  var tag = ""
  var value = ""
  if let plan {
    tag = "apple_desktop:" + plan.metadataKey
    value = try PropertyListSerialization.data(
      fromPropertyList: plan.plist, format: .binary, options: 0
    ).base64EncodedString()
  }
  var dimensions: CGSize?
  for i in 0..<count {
    try autoreleasepool {
      let frame = try get(i)
      let size = CGSize(width: frame.width, height: frame.height)
      try need(
        dimensions == nil || dimensions == size, "Adaptive frames must have equal dimensions")
      dimensions = size
      let options = [kCGImageDestinationLossyCompressionQuality: 0.94] as CFDictionary
      if i == 0, let plan {
        let meta = CGImageMetadataCreateMutable()
        let ns = "http://ns.apple.com/namespace/1.0/" as CFString
        let prefix = "apple_desktop" as CFString
        guard CGImageMetadataRegisterNamespaceForPrefix(meta, ns, prefix, nil),
          let item = CGImageMetadataTagCreate(
            ns, prefix, plan.metadataKey as CFString, .string, value as CFString),
          CGImageMetadataSetTagWithPath(meta, nil, tag as CFString, item)
        else { throw Failure("Could not encode desktop metadata") }
        CGImageDestinationAddImageAndMetadata(dest, frame, meta, options)
      } else {
        CGImageDestinationAddImage(dest, frame, options)
      }
    }
  }
  guard CGImageDestinationFinalize(dest), let src = CGImageSourceCreateWithData(buffer, nil),
    CGImageSourceGetCount(src) == count
  else { throw Failure("Encoder failed to retain frames") }
  if plan != nil {
    guard let meta = CGImageSourceCopyMetadataAtIndex(src, 0, nil),
      CGImageMetadataCopyStringValueWithPath(meta, nil, tag as CFString) as String? == value
    else { throw Failure("HEIC desktop metadata verification failed") }
  }
  try (buffer as Data).write(to: file, options: .atomic)
}

// Pick frequent, well-separated colors. A flat image intentionally produces
// just one actual color rather than inventing hues that were not present.
func palette(_ image: CGImage) throws -> [String] {
  let c = try context(96, 96)
  c.draw(image, in: CGRect(x: 0, y: 0, width: 96, height: 96))
  guard let pixels = c.data?.assumingMemoryBound(to: UInt8.self) else { throw Failure("No pixels") }
  var bins = [Int: SIMD4<Double>]()
  for i in stride(from: 0, to: 96 * 96 * 4, by: 4) where pixels[i + 3] > 45 {
    let alpha = 255 / Double(pixels[i + 3])
    let p = SIMD4(
      Double(pixels[i]) * alpha, Double(pixels[i + 1]) * alpha, Double(pixels[i + 2]) * alpha, 1)
    let key = Int(p.x / 32) * 64 + Int(p.y / 32) * 8 + Int(p.z / 32)
    bins[key, default: .zero] += p
  }
  try need(!bins.isEmpty, "No visible pixels")
  let ordered = bins.sorted { $0.value.w == $1.value.w ? $0.key < $1.key : $0.value.w > $1.value.w }
  var colors = [SIMD4<Double>]()
  for bin in ordered {
    let p = bin.value / bin.value.w
    if colors.allSatisfy({
      let d = $0 - p
      return (d * d).sum() > 1500
    }) {
      colors.append(p)
    }
    if colors.count == 8 { break }
  }
  return colors.map {
    String(format: "#%02X%02X%02X", Int($0.x.rounded()), Int($0.y.rounded()), Int($0.z.rounded()))
  }
}

func preview(_ r: Request, _ screens: [Screen], _ canvas: CGRect, _ plan: SequencePlan?) throws
  -> CGImage
{
  let c = try context(1600, 920)
  let dark =
    r.settings?.mode == "dark"
    || (r.settings?.mode != "light" && r.settings?.effectiveMode == "dark")
  let frame = dark ? 1 : 0
  let asset = plan?.inputs[frame] ?? r.image
  let shared = try asset.map { try read($0, maxEdge: 3600, frame: frame) }
  let graphite = NSColor(srgbRed: 0.085, green: 0.09, blue: 0.115, alpha: 1)
  let pale = NSColor(srgbRed: 0.954, green: 0.95, blue: 0.937, alpha: 1)
  let bg = dark ? graphite : pale
  let ink = dark ? pale : graphite
  let muted = ink.withAlphaComponent(0.65)
  let accent: [String: NSColor] = [
    "red": .systemRed, "orange": .systemOrange, "yellow": .systemYellow, "green": .systemGreen,
    "blue": .systemBlue, "purple": .systemPurple, "pink": .systemPink, "graphite": .gray,
  ]
  let tint = accent[r.settings?.accent ?? ""] ?? .systemBlue
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
  defer { NSGraphicsContext.restoreGraphicsState() }
  func box(_ rect: CGRect, _ color: NSColor, _ radius: CGFloat = 0) {
    color.setFill()
    NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
  }
  func label(
    _ text: String, _ rect: CGRect, _ size: CGFloat, _ color: NSColor,
    _ weight: NSFont.Weight = .regular, mono: Bool = false
  ) {
    let font =
      mono
      ? NSFont.monospacedSystemFont(ofSize: size, weight: weight)
      : NSFont.systemFont(ofSize: size, weight: weight)
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingTail
    (text as NSString).draw(
      in: rect, withAttributes: [.font: font, .foregroundColor: color, .paragraphStyle: style])
  }
  box(CGRect(x: 0, y: 0, width: 1600, height: 920), bg)
  label(
    "DESKTOP PREVIEW    /    " + (r.layout ?? "repeat").uppercased(),
    CGRect(x: 72, y: 839, width: 1080, height: 26), 18, muted, .medium, mono: true)
  label(r.name ?? "Desktop", CGRect(x: 70, y: 752, width: 1140, height: 80), 56, ink, .semibold)
  label(
    "\(screens.count) DISPLAY\(screens.count == 1 ? "" : "S")",
    CGRect(x: 1276, y: 839, width: 260, height: 26), 18, muted, .medium, mono: true)
  box(CGRect(x: 1276, y: 785, width: 26, height: 26), tint, 13)
  label(
    (r.settings?.mode ?? "System").capitalized + "   /   "
      + (r.settings?.accent ?? "System").capitalized,
    CGRect(x: 1316, y: 781, width: 235, height: 30), 20, ink, .medium)
  box(CGRect(x: 72, y: 740, width: 1456, height: 1), ink.withAlphaComponent(0.18))
  let scale = min(1440 / canvas.width, 475 / canvas.height)
  var colors = r.palette ?? []
  if colors.isEmpty, let shared { colors = try palette(shared) }
  for screen in screens {
    let rect = screen.rect
    let outer = CGRect(
      x: 800 + (rect.minX - canvas.midX) * scale, y: 463 + (canvas.midY - rect.maxY) * scale,
      width: rect.width * scale, height: rect.height * scale)
    let inset = min(5, min(outer.width, outer.height) / 14)
    let target = outer.insetBy(dx: inset, dy: inset)
    box(target.insetBy(dx: -1, dy: -1), ink.withAlphaComponent(0.22), 7)
    c.saveGState()
    defer { c.restoreGState() }
    c.addPath(CGPath(roundedRect: target, cornerWidth: 6, cornerHeight: 6, transform: nil))
    c.clip()
    let input: CGImage?
    if r.layout == "per-display" || shared == nil {
      input = try screen.wallpaper.map { try read($0, maxEdge: 1720, frame: frame) }
    } else {
      input = shared
    }
    if let input {
      if colors.isEmpty { colors = try palette(input) }
      let img = try crop(
        input, screen, r.layout == "span" ? canvas : rect,
        contain: r.layout == "span" && r.fit == "contain", 1700)
      c.draw(img, in: target)
    } else {
      box(target, ink.withAlphaComponent(0.09))
      label(
        "Wallpaper unchanged",
        CGRect(x: target.midX - 90, y: target.midY - 12, width: 180, height: 24), 15, muted)
    }
    if target.width > 150 && target.height > 70 {
      let tag = screen.main == true ? "MAIN  ·  \(screen.id)" : "\(screen.id)"
      let w = CGFloat(tag.count) * 9 + 24
      box(
        CGRect(x: target.minX + 12, y: target.maxY - 40, width: w, height: 28),
        NSColor.black.withAlphaComponent(0.62), 14)
      label(
        tag, CGRect(x: target.minX + 24, y: target.maxY - 38, width: w, height: 22), 14, .white,
        .medium, mono: true)
    }
  }
  box(CGRect(x: 72, y: 189, width: 1456, height: 1), ink.withAlphaComponent(0.18))
  let details = [
    ("ICONS", r.settings?.icons), ("GLASS", r.settings?.glass), ("DOCK", r.settings?.dockPosition),
  ]
  for (i, pair) in details.enumerated() {
    let x = 72 + CGFloat(i) * 194
    label(pair.0, CGRect(x: x, y: 112, width: 186, height: 24), 16, muted, .medium, mono: true)
    var value = pair.1?.capitalized ?? "Unchanged"
    if i == 2 && r.settings?.dockAutohide == true { value = "Auto-hide" }
    label(value, CGRect(x: x, y: 66, width: 186, height: 38), 24, ink, .medium)
  }
  let swatches = Array(colors.prefix(8))
  let swatchWidth = min(158, 830 / CGFloat(max(1, swatches.count)))
  for (i, hex) in swatches.enumerated() {
    guard hex.count == 7, hex.first == "#", let rgb = UInt32(hex.dropFirst(), radix: 16) else {
      throw Failure("Expected palette colors as #RRGGBB")
    }
    let color = NSColor(
      srgbRed: CGFloat(rgb >> 16) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
      blue: CGFloat(rgb & 255) / 255, alpha: 1)
    let x = 1528 - CGFloat(swatches.count - i) * swatchWidth
    box(CGRect(x: x, y: 92, width: swatchWidth - 5, height: 46), color, 6)
    label(hex, CGRect(x: x, y: 53, width: swatchWidth, height: 28), 16, muted, .medium, mono: true)
  }
  guard let result = c.makeImage() else { throw Failure("Cannot render preview") }
  return result
}

// Measure original assets before thumbnailing. Pixel dimensions of the rendered
// files alone cannot reveal an aspect-ratio error in the original artwork.
func geometry(_ screens: [Screen], _ canvas: CGRect, _ sources: [String], _ fit: String) throws
  -> JSON
{
  let cw = Int(canvas.width)
  let ch = Int(canvas.height)
  func gcd(_ a: Int, _ b: Int) -> Int { b == 0 ? a : gcd(b, a % b) }
  let common = gcd(cw, ch)
  let aspect = "\(cw/common):\(ch/common)"
  var density = 1
  for s in screens {
    let (w, h) = s.size
    density = max(density, (w + s.width - 1) / s.width, (h + s.height - 1) / s.height)
  }
  let width = cw * density
  let height = ch * density
  let panels = screens.map { s -> JSON in
    [
      "id": s.id, "main": s.main ?? false, "x": (s.x - Int(canvas.minX)) * density,
      "y": (s.y - Int(canvas.minY)) * density, "width": s.width * density,
      "height": s.height * density,
      "outputWidth": s.size.0, "outputHeight": s.size.1,
    ]
  }
  var files = [JSON]()
  for input in sources {
    let url = try path(input)
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
      let info = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
      let rawW = info[kCGImagePropertyPixelWidth] as? Int,
      let rawH = info[kCGImagePropertyPixelHeight] as? Int,
      rawW > 0, rawH > 0, rawW <= 32768, rawH <= 32768, rawW * rawH <= 110_000_000
    else { throw Failure("Unreadable or oversized panorama source") }
    let swap = (5...8).contains(info[kCGImagePropertyOrientation] as? Int ?? 1)
    let w = swap ? rawH : rawW
    let h = swap ? rawW : rawH
    let matches = w * ch == h * cw
    let fraction = Double(min(w * ch, h * cw)) / Double(max(w * ch, h * cw))
    let pct = (1000 * (1 - fraction)).rounded() / 10
    let axis = w * ch < h * cw ? "height" : "width"
    let bars = w * ch < h * cw ? "left/right" : "top/bottom"
    var message = "\(w)×\(h) source → \(width)×\(height) target (\(aspect))"
    if !matches {
      message +=
        ". Cover cuts \(pct)% of source \(axis). Contain fills \(pct)% of canvas at \(bars)."
    }
    if w < width || h < height { message += " Source detail is below target resolution." }
    files.append([
      "width": w, "height": h, "matches": matches, "coverCropPercent": pct, "message": message,
    ])
  }
  return [
    "aspect": aspect, "logicalWidth": cw, "logicalHeight": ch, "targetWidth": width,
    "targetHeight": height,
    "fitsDecoder": width <= 32768 && height <= 32768 && width * height <= 110_000_000,
    "panels": panels, "sources": files, "fit": fit,
  ]
}

func execute(_ r: Request) throws -> JSON {
  if r.action == "palette" { return ["palette": try palette(read(r.image, maxEdge: 320))] }
  let output = try path(r.action == "plan" ? "/" : r.output)
  let plan = (r.dark != nil || r.light != nil || r.frames != nil) ? try SequencePlan(r) : nil
  if r.action == "adaptive" {
    guard let plan else { throw Failure("Expected light/dark pair or frames") }
    try encode(output, plan: plan) { try read(plan.inputs[$0]) }
    return ["file": output.path]
  }
  let screens = (r.screens ?? []).filter { ($0.source ?? 0) == 0 }
  try need(
    !screens.isEmpty && screens.count <= 32 && Set(screens.map(\.id)).count == screens.count,
    "Expected unique independent displays")
  let layout = r.layout ?? "repeat"
  try need(
    r.fit == nil || (layout == "span" && ["exact", "cover", "contain"].contains(r.fit!)),
    "Invalid panorama fit")
  try need(["span", "repeat", "per-display"].contains(layout), "Unsupported layout")
  var canvas = CGRect.null
  for s in screens {
    try need(
      (-100000...100000).contains(s.x) && (-100000...100000).contains(s.y)
        && (1...32768).contains(s.width) && (1...32768).contains(s.height), "Invalid display bounds"
    )
    let (w, h) = s.size
    try need(
      (1...32768).contains(w) && (1...32768).contains(h) && w * h <= 80_000_000,
      "Invalid screen output size")
    canvas = canvas.union(s.rect)
  }
  if layout == "span" || r.action == "plan" {
    let sources = plan?.inputs ?? [r.image].compactMap { $0 }
    let report = try geometry(screens, canvas, sources, r.fit ?? "exact")
    if r.action == "plan" { return report }
    if (r.fit ?? "exact") == "exact", let measurements = report["sources"] as? [JSON],
      let failed = measurements.first(where: { $0["matches"] as? Bool == false })
    {
      throw Failure(
        (failed["message"] as? String ?? "Incorrect aspect ratio")
          + " Regenerate at the target ratio or choose an explicit fit.")
    }
  }
  if r.action == "preview" {
    try encode(output) { _ in try preview(r, screens, canvas, plan) }
    return ["file": output.path]
  }
  try need(r.action == "render", "Unsupported action")
  try need(layout != "per-display" || plan == nil, "Use one paired wallpaper per invocation")
  try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
  var files = [String: String]()
  for screen in screens {
    let url = output.appendingPathComponent(
      "display-\(screen.id)." + (plan == nil ? "png" : "heic"))
    try autoreleasepool {
      try encode(url, plan: plan) { index in
        let input = layout == "per-display" ? screen.wallpaper : plan?.inputs[index] ?? r.image
        return try crop(
          read(input), screen, layout == "span" ? canvas : screen.rect,
          contain: layout == "span" && r.fit == "contain")
      }
    }
    files[String(screen.id)] = url.path
  }
  return ["files": files]
}

do {
  let request = try JSONDecoder().decode(
    Request.self, from: FileHandle.standardInput.readDataToEndOfFile())
  let response = try execute(request)
  let data = try JSONSerialization.data(
    withJSONObject: response, options: [.sortedKeys, .withoutEscapingSlashes])
  FileHandle.standardOutput.write(data)
} catch {
  fputs("ERROR \(error)\n", stderr)
  exit(1)
}
