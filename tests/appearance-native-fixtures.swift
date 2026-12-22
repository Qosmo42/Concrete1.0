// cat skills/macos/scripts/appearance-native.swift tests/appearance-native-fixtures.swift | swift -D OFFLINE_TEST -
// Pure preference conversion and validation. No real defaults writes or wallpaper changes.
let original: Object = [
  "mode": ["style": "Dark", "automatic": true] as Object,
  "accent": null, "highlight": null, "wallpaperTint": null, "glass": false,
  "dockSize": 63.5, "dockAutohide": false, "dockPosition": null,
  "screenSaverSeconds": 300,
]
let writable = Array(original.keys)
let requested: Object = [
  "mode": "light", "accent": "red", "highlight": "purple", "glass": "tinted",
  "wallpaperTint": true, "dockSize": 40, "dockPosition": "left", "dockAutohide": true,
  "screenSaverSeconds": 600,
]
let encoded = try JSONSerialization.data(withJSONObject: requested)
let changes = try plan(
  try JSONSerialization.jsonObject(with: encoded) as! Object, [:], original, writable)
let selected = changes["mode"] as! Object
precondition(selected["style"] is NSNull && selected["automatic"] as? Bool == false)
precondition(changes["accent"] as? Int == 0 && changes["wallpaperTint"] as? Bool == false)
precondition(changes["glass"] as? Bool == true && changes["dockSize"] as? Int == 40)
let restored = try plan([:], original, changes, writable)
precondition(NSDictionary(dictionary: restored).isEqual(to: original))
let absent = try plan(["dockPosition": "bottom"], ["dockPosition": null], changes, writable)
precondition(absent["dockPosition"] is NSNull)
let restoredAuto = try plan(["mode": "auto"], [:], original, writable)
precondition((restoredAuto["mode"] as? Object)?["style"] as? String == "Dark")
let invalid: [Object] = [
  ["icons": "unknown"], ["mode": "sepia"], ["dockSize": 256], ["dockSize": true],
  ["dockPosition": "top"], ["dockAutohide": 1], ["accent": "neon"],
  ["glass": false], ["screenSaverSeconds": -1], ["screenSaverSeconds": 0.5],
]
for item in invalid {
  precondition((try? plan(item, [:], original, writable)) == nil)
}
precondition((try? plan(["mode": "dark"], [:], original, [])) == nil)
precondition((try? plan([:], ["mode": ["style": "Dark"]], original, writable)) == nil)
let good = try decodeOptions(["fillColor": [0, 0.5, 1, 1], "allowClipping": false, "scaling": 3])
precondition(good.count == 3)
for value: Object in [
  ["scaling": 4], ["allowClipping": 1], ["fillColor": [0, 0, 9, 0]], ["injected": 1],
] {
  precondition((try? decodeOptions(value)) == nil)
}
print("Appearance native offline fixtures passed")
