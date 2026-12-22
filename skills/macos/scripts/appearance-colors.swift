// Archive Apple Terminal colors through AppKit to preserve the intended sRGB space.
import AppKit

struct Profile: Decodable {
  let fields: [String: String]
  let opacity: Int
}

let input = try JSONDecoder().decode(
  Profile.self, from: FileHandle.standardInput.readDataToEndOfFile())
var result: [String: Data] = [:]
guard (0...100).contains(input.opacity) else { exit(2) }
for (field, hex) in input.fields {
  let alpha: CGFloat = field == "BackgroundColor" ? CGFloat(input.opacity) / 100 : 1
  guard hex.count == 7, hex.first == "#", let value = UInt32(hex.dropFirst(), radix: 16) else {
    exit(2)
  }
  let color = NSColor(
    srgbRed: CGFloat(value >> 16) / 255,
    green: CGFloat((value >> 8) & 255) / 255,
    blue: CGFloat(value & 255) / 255, alpha: alpha)
  let data = try NSKeyedArchiver.archivedData(withRootObject: color, requiringSecureCoding: true)
  guard
    let copy = try NSKeyedUnarchiver.unarchivedObject(ofClass: NSColor.self, from: data)?
      .usingColorSpace(.sRGB),
    abs(copy.redComponent - color.redComponent) < 0.0001,
    abs(copy.greenComponent - color.greenComponent) < 0.0001,
    abs(copy.alphaComponent - alpha) < 0.0001,
    abs(copy.blueComponent - color.blueComponent) < 0.0001
  else { exit(3) }
  result[field] = data
}
FileHandle.standardOutput.write(try JSONEncoder().encode(result))
