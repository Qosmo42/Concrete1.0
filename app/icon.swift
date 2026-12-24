import AppKit
func png(_ s: Int, _ path: String) {
  let img = NSImage(size: NSSize(width: s, height: s)); img.lockFocus()
  let r = NSRect(x: 0, y: 0, width: s, height: s).insetBy(dx: CGFloat(s)*0.06, dy: CGFloat(s)*0.06)
  let p = NSBezierPath(roundedRect: r, xRadius: CGFloat(s)*0.22, yRadius: CGFloat(s)*0.22)
  NSGradient(colors: [NSColor(red:0.10,green:0.11,blue:0.15,alpha:1), NSColor(red:0.03,green:0.03,blue:0.05,alpha:1)])!.draw(in: p, angle: -90)
  NSColor(red:0.23,green:0.51,blue:0.96,alpha:1).setStroke(); p.lineWidth = CGFloat(s)*0.012; p.stroke()
  let a: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: CGFloat(s)*0.56, weight: .heavy), .foregroundColor: NSColor(red:0.23,green:0.51,blue:0.96,alpha:1)]
  let t = NSAttributedString(string: "N", attributes: a); let z = t.size()
  t.draw(at: NSPoint(x: (CGFloat(s)-z.width)/2, y: (CGFloat(s)-z.height)/2))
  img.unlockFocus()
  let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!; try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}
for s in [16,32,64,128,256,512,1024] { png(s, "/tmp/narr_\(s).png") }
