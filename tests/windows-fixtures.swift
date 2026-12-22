// Append to windows-native.swift and run with swift -D OFFLINE_TEST -.
// All window and permission observations come from this fake desktop.
#if OFFLINE_TEST
let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
let store = Store(root: directory)
defer { try? FileManager.default.removeItem(at: directory) }
let main = Screen(id: 1, bounds: CGRect(x: 0, y: 0, width: 1201, height: 900),
                  work: CGRect(x: 0, y: 30, width: 1201, height: 820))
let left = Screen(id: 2, bounds: CGRect(x: -1000, y: -300, width: 1000, height: 800),
                  work: CGRect(x: -1000, y: -270, width: 1000, height: 750))
let original = ["A", "B", "C"].enumerated().map { index, id in
    Window(id: id, app: index == 2 ? "notes" : "browser", launch: Date(timeIntervalSince1970: 123.3),
           frame: CGRect(x: 50 + index * 30, y: 40, width: 400, height: 500))
}
var screens = [main, left]
var live = original
var denied = false
var failure = ""
var writes = 0
let fake = Backend(snapshot: { Desktop(screens: screens, windows: live) }, connect: { window in
    if denied { throw Failure("denied") }
    let i = live.firstIndex(where: { $0.id == window.id })!
    return Handle(canMove: true, canResize: true, read: { live[i].frame }, position: {
        writes += 1
        live[i].frame.origin = $0
    }, size: {
        if failure == window.id { throw Failure("injected") }
        writes += 1
        live[i].frame.size = $0
        if failure == "snap" { live[i].frame.size.width += 10 }
    })
})
func test(_ command: String) throws {
    try run(command.split(separator: " ").map(String.init), fake, store)
}
func reject(_ command: String) {
    do { try test(command); fatalError("accepted \(command)") }
    catch { print("Expected failure for \(command)") }
}
try test("status")
try test("tile columns A C --display main --dry-run")
try test("move A --display main")
reject("resize A 0 5")
reject("tile rows A A")
reject("tile left A --display 3")
reject("profile save ../bad A")
denied = true
reject("tile top A")
denied = false
assert(writes == 0 && !FileManager.default.fileExists(atPath: directory.path))
try test("profile save pair A C")
try test("profile list")
reject("profile save pair A")
failure = "C"
reject("tile columns A C")
assert(writes > 0 && live == original)
failure = ""
try test("tile columns A C")
assert(live[0].frame.width == 600 && live[2].frame.width == 601 && live[1] == original[1])
let tiled = live
let prior = writes
try test("tile columns A C")
try test("undo --dry-run")
live[0].frame.origin.x += 5
reject("undo")
live = tiled
screens = [main]
reject("undo")
screens = [main, left]
assert(writes == prior)
try test("undo")
assert(live == original)
reject("undo")
try test("move A --display 2")
assert(live[0].frame == CGRect(x: -700, y: -145, width: 400, height: 500))
reject("tile rows A C")
try test("profile restore pair")
assert(live == original)
try test("resize A 1200 800")
assert(live[0].frame.minX == 1)
try test("undo")
assert(live == original)
try test("tile grid A B C --display 2")
assert(live[2].frame == CGRect(x: -1000, y: 105, width: 500, height: 375))
live.removeLast()
reject("profile restore pair")
reject("undo")
live = original
failure = "snap"
reject("resize A 600 400")
assert(live[0].frame.width == 610)
let pending = try store.read(store.pending)
assert(pending.before == [original[0]] && pending.after[0].frame.width == 600)
let afterSnap = writes
reject("tile fill B")
assert(writes == afterSnap)
print("PASS offline Windows fixtures")
#endif
