#if OFFLINE_TEST
// Synthetic devices only. No calls to the native backend.
let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
let store = Store(root: root)
defer { try? FileManager.default.removeItem(at: root) }
let speaker = Device(id: 1, uid: "s", name: "Speaker", roles: [.output, .alerts],
                     controls: [.volume: 0.3, .outputMute: 1], writable: [.volume, .outputMute])
let mic = Device(id: 2, uid: "m", name: "Mic", roles: [.input], controls: [.gain: 0.4], writable: [.gain])
let headset = Device(id: 3, uid: "h", name: "Headset", roles: [.input, .output, .alerts],
                     controls: [.volume: 0.2, .inputMute: 0], writable: [.inputMute])
var live = Snapshot(devices: [speaker, mic], defaults: [.output:"s", .alerts:"s", .input:"m"],
                    writable: [.output, .alerts, .input])
var denied = false
var fail: Field?
var rounded = false
var writes = 0
let fake = Backend(snapshot: {
    if denied { throw Failure("denied") }
    return live
}, set: { old, new in
    if fail == new.field { throw Failure("write failed") }
    writes += 1
    if new.field.route { live.defaults[new.field] = new.uid }
    else {
        let i = live.devices.firstIndex(where: { $0.uid == new.uid })!
        live.devices[i].controls[new.field] = rounded ? 0.431 : new.value
    }
})
func test(_ text: String) throws { try run(text.split(separator: " ").map(String.init), fake, store) }
func reject(_ text: String) {
    do { try test(text); fatalError("accepted \(text)") }
    catch { print("Expected failure for \(text)") }
}
try test("status")
reject("route output Headset")
reject("route alerts Mic")
reject("gain -1")
reject("volume 101")
reject("mute input on")
reject("profile save ../bad output")
denied = true
reject("volume 45")
denied = false
live.devices += [headset, headset]
reject("route input Headset")
live.devices.removeLast()
try test("route input Headset --dry-run")
assert(writes == 0 && !FileManager.default.fileExists(atPath: root.path))
try test("profile save desk volume output input gain alerts output-mute")
reject("profile save desk gain")
try test("profile list")
try test("route input Headset")
assert(live.defaults[.input] == "h" && live.defaults[.output] == "s")
try test("mute input on")
try test("mute input on")
try test("undo --dry-run")
try test("undo")
assert(live.devices[2].controls[.inputMute] == 0)
reject("undo")
try test("route alerts Headset")
try test("volume 40")
assert(live.devices[0].controls[.outputMute] == 1)
live.devices[0].controls[.volume] = 0.5
reject("undo")
try test("route output Headset")
reject("volume 55")
let starting = live.defaults
fail = .input
reject("profile restore desk")
assert(live.defaults == starting && live.devices[0].controls[.volume] == 0.5)
fail = nil
try test("profile restore desk")
assert(live.defaults[.output] == "s" && live.devices[0].controls[.volume] == 0.3)
live.devices.removeLast()
reject("undo")
live.devices.append(headset)
try test("undo")
assert(live.defaults == starting && live.devices[0].controls[.volume] == 0.5)
try test("route input Mic")
try test("gain 65")
rounded = true
try test("gain 43")
assert(live.devices[1].controls[.gain] == 0.431)
rounded = false
try test("undo")
assert(live.devices[1].controls[.gain] == 0.65)
rounded = true
reject("gain 44")
assert(live.devices[1].controls[.gain] == 0.431 && FileManager.default.fileExists(atPath: store.pending.path))
reject("route output Speaker")
print("PASS offline Audio fixtures")
#endif
