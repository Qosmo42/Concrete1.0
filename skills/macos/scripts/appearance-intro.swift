import AVFoundation
// Finite desktop effect. Never captures the screen or handles keyboard/mouse events.
import AppKit
import ImageIO

struct Screen: Decodable {
  let id: UInt32
  let x, y, width, height: CGFloat
  let wallpaper: String?
  var rect: CGRect { CGRect(x: x, y: y, width: width, height: height) }
}
struct Request: Decodable {
  let screens: [Screen]
  let style: String
  let duration: Double
  let output: String?
}
struct Failure: Error, CustomStringConvertible {
  let description: String
  init(_ message: String) { description = message }
}
func smooth(_ x: CGFloat) -> CGFloat {
  let u = max(0, min(1, x))
  return u * u * (3 - 2 * u)
}
func fract(_ x: CGFloat) -> CGFloat { x - floor(x) }
struct Drop {
  let x, y, speed, length, opacity: CGFloat
}
struct Scene {
  let request: Request
  let rect: CGRect
  let drops: [Drop]
  init(_ req: Request) throws {
    request = req
    let bounds = req.screens.reduce(CGRect.null) { $0.union($1.rect) }
    guard (1...32).contains(req.screens.count),
      Set(req.screens.map(\.id)).count == req.screens.count,
      req.screens.allSatisfy({ $0.width > 0 && $0.height > 0 }), bounds.width / bounds.height < 32,
      bounds.height / bounds.width < 32, (2...15).contains(req.duration),
      ["snow", "sunrise", "rain", "reveal"].contains(req.style)
    else { throw Failure("Invalid intro layout or options") }
    rect = bounds
    var seed: UInt64 = 723
    func random() -> CGFloat {
      seed = seed &* 6_364_136_223_846_793_005 &+ 1
      return CGFloat(seed >> 40) / 16_777_216
    }
    var particles = [Drop]()
    if req.style == "rain" {
      for _ in 0..<min(6000, Int(500 * bounds.width / bounds.height)) {
        let depth = random()
        particles.append(
          Drop(
            x: random(), y: random(), speed: 0.74 + 1.25 * depth,
            length: 0.009 + 0.035 * depth * depth, opacity: 0.10 + 0.38 * depth * depth))
      }
    }
    if req.style == "snow" {
      for _ in 0..<min(3200, Int(280 * bounds.width / bounds.height)) {
        let depth = random()
        particles.append(
          Drop(
            x: random(), y: random(), speed: 0.035 + 0.135 * depth,
            length: 0.0007 + 0.0025 * depth * depth, opacity: 0.25 + 0.60 * depth))
      }
    }
    drops = particles
  }
  // Drifting layers share a world clock and wrap at the panorama edges, never at bezels.
  func snow(_ c: CGContext, _ elapsed: CGFloat, _ region: CGRect, _ alpha: CGFloat) {
    let h = rect.height
    let gust = 0.22 * elapsed + 0.13 * sin(elapsed * 1.15)
    for flake in drops {
      let phase = flake.x * 47 + flake.y * 19 + elapsed * (1.3 + flake.speed * 6)
      let drift = h * (gust * flake.speed + 0.009 * sin(phase))
      let x = rect.minX + rect.width * fract(flake.x + drift / rect.width)
      let y = rect.minY + h * fract(flake.y + flake.speed * elapsed)
      let r = flake.length * h
      let core = CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)
      let halo = core.insetBy(dx: -r, dy: -r)
      if !region.intersects(halo) { continue }
      let light = flake.opacity * alpha * (0.87 + 0.13 * cos(phase))
      c.setFillColor(red: 0.77, green: 0.89, blue: 1, alpha: light * 0.16)
      c.fillEllipse(in: halo)
      c.setFillColor(red: 0.93, green: 0.97, blue: 1, alpha: light)
      c.fillEllipse(in: core)
    }
  }

  // A rising pool of light works even when the image already contains a sun.
  func sunrise(_ c: CGContext, _ t: CGFloat) {
    let rise = smooth(t / 0.8)
    let light = smooth(t / 0.37) * (1 - smooth((t - 0.4) / 0.6))
    let colors = [
      CGColor(srgbRed: 1, green: 0.95, blue: 0.72, alpha: 0.85 * light),
      CGColor(srgbRed: 1, green: 0.65, blue: 0.28, alpha: 0.56 * light),
      CGColor(srgbRed: 1, green: 0.32, blue: 0.31, alpha: 0.29 * light),
      CGColor(srgbRed: 0.68, green: 0.37, blue: 0.68, alpha: 0),
    ] as CFArray
    guard let dawn = CGGradient(
      colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: colors,
      locations: [0, 0.13, 0.43, 1]) else { return }
    c.setBlendMode(.screen)
    c.translateBy(x: rect.midX, y: rect.maxY - rect.height * (0.12 + 0.47 * rise))
    c.scaleBy(x: rect.width * (0.48 + 0.48 * rise), y: rect.height * (0.24 + 0.82 * rise))
    c.drawRadialGradient(
      dawn, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 1, options: [])
  }

  // Coordinates use Quartz display points with a downward y axis.
  func draw(_ c: CGContext, _ elapsed: CGFloat, _ region: CGRect) {
    let t = elapsed / request.duration
    if t >= 1 { return }
    c.saveGState()
    defer { c.restoreGState() }
    c.clip(to: region)
    let w = rect.width
    let h = rect.height
    let daylight = smooth(t / 0.55)
    let alpha = (1 - smooth((t - 0.60) / 0.40))
    c.setFillColor(red: 0.015, green: 0.038, blue: 0.08, alpha: (0.9 - 0.78 * daylight) * alpha)
    c.fill(region)
    if request.style == "sunrise" { return sunrise(c, t) }
    if request.style == "snow" { return snow(c, elapsed, region, alpha) }
    let center = CGPoint(x: rect.midX, y: rect.midY)
    let r = max(w, h) * (0.06 + 0.86 * smooth(t / 0.75))
    let intensity = 0.16 * sin(.pi * min(t / 0.78, 1))
    let colors =
      [
        CGColor(srgbRed: 0.99, green: 0.79, blue: 0.53, alpha: intensity),
        CGColor(srgbRed: 0.38, green: 0.72, blue: 1, alpha: 0),
      ] as CFArray
    if let glow = CGGradient(
      colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: colors, locations: nil)
    {
      c.setBlendMode(.screen)
      c.drawRadialGradient(
        glow, startCenter: center, startRadius: 0, endCenter: center, endRadius: r, options: [])
    }
    guard request.style == "rain" else { return }
    let wind = 0.074 + 0.018 * cos(elapsed * 1.7)
    for drop in drops {
      let y = fract(drop.y + drop.speed * elapsed)
      let x = fract(drop.x + (0.074 * elapsed + 0.01059 * sin(elapsed * 1.7)) * drop.speed * h / w)
      let p = CGPoint(x: rect.minX + w * x, y: rect.minY + h * y)
      let len = drop.length * h
      if !region.insetBy(dx: -len, dy: -len).contains(p) { continue }
      let bright = drop.opacity * alpha * (0.6 + 0.4 * daylight)
      c.setStrokeColor(red: 0.64, green: 0.86, blue: 1, alpha: bright)
      c.setLineWidth(h * (0.0007 + drop.length * 0.022))
      c.move(to: p)
      c.addLine(to: CGPoint(x: p.x - wind * len, y: p.y - len))
      c.strokePath()
    }
  }
}

final class Curtain: NSView {
  var scene: Scene!
  var region = CGRect.zero
  var time: CGFloat = 0
  override var isOpaque: Bool { false }
  override var isFlipped: Bool { true }
  override func draw(_ dirtyRect: NSRect) {
    guard let c = NSGraphicsContext.current?.cgContext else { return }
    c.clear(bounds)
    c.translateBy(x: -region.minX, y: -region.minY)
    scene.draw(c, time, region)
  }
}
func play(_ scene: Scene) throws {
  if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
    throw Failure("Reduce Motion is enabled. Intro skipped.")
  }
  let app = NSApplication.shared
  app.setActivationPolicy(.prohibited)
  app.finishLaunching()
  var windows = [NSPanel]()
  var views = [Curtain]()
  defer { for panel in windows { panel.orderOut(nil) } }
  for s in scene.request.screens {
    guard
      let screen = NSScreen.screens.first(where: {
        ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value
          == s.id
      }),
      CGDisplayBounds(s.id) == s.rect
    else { throw Failure("Display layout changed") }
    let panel = NSPanel(
      contentRect: screen.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered,
      defer: false)
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = false
    panel.ignoresMouseEvents = true
    panel.hidesOnDeactivate = false
    panel.isReleasedWhenClosed = false
    panel.collectionBehavior = [.stationary, .ignoresCycle, .canJoinAllSpaces]
    let level = CGWindowLevelForKey(.desktopWindow) + 1
    guard level < CGWindowLevelForKey(.desktopIconWindow) else {
      throw Failure("No safe desktop window level")
    }
    panel.level = NSWindow.Level(rawValue: Int(level))
    panel.setFrame(screen.frame, display: false)
    let view = Curtain(frame: NSRect(origin: .zero, size: screen.frame.size))
    view.scene = scene
    view.region = s.rect
    panel.contentView = view
    windows.append(panel)
    views.append(view)
  }
  for panel in windows { panel.orderFrontRegardless() }
  let start = CACurrentMediaTime()
  while true {
    let now = CACurrentMediaTime() - start
    if now >= scene.request.duration { break }
    if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
      || scene.request.screens.contains(where: { CGDisplayBounds($0.id) != $0.rect })
    {
      break
    }
    autoreleasepool {
      for view in views {
        view.time = now
        view.needsDisplay = true
      }
      RunLoop.current.run(until: Date(timeIntervalSinceNow: 1.0 / 30))
    }
  }
}

// Movie previews use only the selected wallpaper files, never a desktop screenshot.
func movie(_ scene: Scene, _ url: URL) throws {
  guard url.pathExtension.lowercased() == "mp4", !FileManager.default.fileExists(atPath: url.path)
  else { throw Failure("Choose a new .mp4 path") }
  let ratio = scene.rect.width / scene.rect.height
  let width = min(3072, max(64, Int(1080 * ratio) / 2 * 2))
  let height = min(1080, max(64, Int(CGFloat(width) / ratio) / 2 * 2))
  let space = CGColorSpace(name: CGColorSpace.sRGB)!
  let info = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
  guard
    let base = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
      space: space, bitmapInfo: info)
  else { throw Failure("No movie buffer") }
  base.setFillColor(gray: 0, alpha: 1)
  base.fill(CGRect(x: 0, y: 0, width: width, height: height))
  let sx = CGFloat(width) / scene.rect.width
  let sy = CGFloat(height) / scene.rect.height
  for s in scene.request.screens {
    guard let path = s.wallpaper,
      let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(
        source, 0,
        [
          kCGImageSourceCreateThumbnailFromImageAlways: true,
          kCGImageSourceCreateThumbnailWithTransform: true,
          kCGImageSourceThumbnailMaxPixelSize: max(width, height),
        ] as CFDictionary)
    else { throw Failure("Missing desktop image") }
    let target = CGRect(
      x: (s.x - scene.rect.minX) * sx, y: (scene.rect.maxY - s.rect.maxY) * sy, width: s.width * sx,
      height: s.height * sy)
    let factor = max(target.width / CGFloat(image.width), target.height / CGFloat(image.height))
    let w = CGFloat(image.width) * factor
    let h = CGFloat(image.height) * factor
    base.saveGState()
    base.clip(to: target)
    base.draw(
      image, in: CGRect(x: target.midX - w / 2, y: target.midY - h / 2, width: w, height: h))
    base.restoreGState()
  }
  guard let image = base.makeImage() else { throw Failure("No background") }
  let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
  let input = AVAssetWriterInput(
    mediaType: .video,
    outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 12_000_000],
    ])
  let adapter = AVAssetWriterInputPixelBufferAdaptor(
    assetWriterInput: input,
    sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
    ])
  guard writer.canAdd(input) else { throw Failure("Encoder unavailable") }
  writer.add(input)
  guard writer.startWriting() else { throw Failure("Movie start failed") }
  writer.startSession(atSourceTime: .zero)
  let fps: Int32 = 30
  for n in 0...Int(scene.request.duration * Double(fps)) {
    let deadline = CACurrentMediaTime() + 10
    while !input.isReadyForMoreMediaData {
      guard writer.status == .writing && CACurrentMediaTime() < deadline else {
        throw Failure("Movie write timeout")
      }
      Thread.sleep(forTimeInterval: 0.002)
    }
    try autoreleasepool {
      var pixel: CVPixelBuffer?
      guard let pool = adapter.pixelBufferPool,
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixel) == kCVReturnSuccess, let b = pixel
      else { throw Failure("Movie allocation failed") }
      CVPixelBufferLockBaseAddress(b, [])
      let c = CGContext(
        data: CVPixelBufferGetBaseAddress(b), width: width, height: height, bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(b), space: space, bitmapInfo: info)!
      c.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
      c.translateBy(x: 0, y: CGFloat(height))
      c.scaleBy(x: sx, y: -sy)
      c.translateBy(x: -scene.rect.minX, y: -scene.rect.minY)
      scene.draw(c, CGFloat(n) / CGFloat(fps), scene.rect)
      CVPixelBufferUnlockBaseAddress(b, [])
      guard adapter.append(b, withPresentationTime: CMTime(value: Int64(n), timescale: fps)) else {
        throw Failure("Movie frame failed")
      }
    }
  }
  input.markAsFinished()
  let finished = DispatchSemaphore(value: 0)
  writer.finishWriting { finished.signal() }
  guard finished.wait(timeout: .now() + 20) == .success && writer.status == .completed else {
    throw Failure("Movie export failed")
  }
}
do {
  let request = try JSONDecoder().decode(
    Request.self, from: FileHandle.standardInput.readDataToEndOfFile())
  let scene = try Scene(request)
  if let output = request.output {
    try movie(scene, URL(fileURLWithPath: output))
  } else {
    try play(scene)
  }
  print("{\"ok\":true}")
} catch {
  fputs("Intro failed: \\(error)\n", stderr)
  exit(1)
}
