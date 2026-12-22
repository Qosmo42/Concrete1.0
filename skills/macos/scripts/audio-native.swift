import Foundation
import CoreAudio
import AudioToolbox

struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ text: String) { description = text }
}

enum Field: String, Codable, CaseIterable {
    case output, input, alerts, volume, gain
    case outputMute = "output-mute", inputMute = "input-mute"
    var route: Bool { self == .output || self == .input || self == .alerts }
    var mute: Bool { self == .outputMute || self == .inputMute }
    var source: Field { self == .inputMute || self == .gain ? .input : .output }
    var scope: UInt32 {
        self == .input || source == .input ? kAudioDevicePropertyScopeInput : kAudioDevicePropertyScopeOutput
    }
    var selector: UInt32 {
        switch self {
        case .output: return kAudioHardwarePropertyDefaultOutputDevice
        case .input: return kAudioHardwarePropertyDefaultInputDevice
        case .alerts: return kAudioHardwarePropertyDefaultSystemOutputDevice
        case .outputMute, .inputMute: return kAudioDevicePropertyMute
        default: return kAudioHardwareServiceDeviceProperty_VirtualMainVolume
        }
    }
}

struct Setting: Codable, Equatable {
    let field: Field
    let uid: String
    var value: Float = 0

    func label(_ snapshot: Snapshot) throws -> String {
        let name = try snapshot.device(uid).name.debugDescription
        if field.route { return name }
        let amount = field.mute ? (value == 1 ? "on" : "off") : String(format: "%.2f%%", value * 100)
        return "\(name) \(amount)"
    }
}

struct Device {
    let id: UInt32
    let uid, name: String
    var roles: Set<Field>
    var controls: [Field: Float]
    var writable: Set<Field>
    var unreadable: Set<Field> = []
}

struct Snapshot {
    var devices: [Device]
    var defaults: [Field: String]
    var writable: Set<Field>

    func device(_ uid: String) throws -> Device {
        let matches = devices.filter { $0.uid == uid }
        guard matches.count == 1 else { throw Failure("Device missing or ambiguous. Refresh status.") }
        return matches[0]
    }

    func current(_ field: Field, on uid: String? = nil) throws -> Setting {
        guard let key = field.route ? defaults[field] : (uid ?? defaults[field.source]) else {
            throw Failure("Default route unavailable for \(field.rawValue).")
        }
        let d = try device(key)
        if field.route { return Setting(field: field, uid: key) }
        guard let number = d.controls[field] else {
            throw Failure("\(field.rawValue) unsupported or unreadable.")
        }
        return Setting(field: field, uid: key, value: number)
    }

    func validate(_ setting: Setting) throws {
        let field = setting.field
        let d = try device(setting.uid)
        if field.route {
            guard d.roles.contains(field), writable.contains(field), setting.value == 0 else {
                throw Failure("Cannot select this device for \(field.rawValue).")
            }
        } else {
            guard d.writable.contains(field), (0...1).contains(setting.value),
                  !field.mute || setting.value == 0 || setting.value == 1 else {
                throw Failure("Invalid or read-only \(field.rawValue).")
            }
        }
    }

    func report() {
        for field in Field.allCases where field.route {
            let name = defaults[field].flatMap { try? device($0).name.debugDescription } ?? "unavailable"
            print("\(field.rawValue): \(name) \(writable.contains(field) ? "" : "(not writable)")")
        }
        for d in devices {
            let roles = Field.allCases.filter { d.roles.contains($0) }.map(\.rawValue)
            print("\(d.name.debugDescription) eligible: \(roles.joined(separator: ", "))")
            for f in Field.allCases where !f.route {
                let text = d.controls[f].map { n in
                    (f.mute ? (n == 1 ? "on" : "off") : String(format: "%.2f%%", n*100)) +
                        (d.writable.contains(f) ? "" : " read-only")
                } ?? (d.unreadable.contains(f) ? "unreadable" : "unsupported")
                print("  \(f.rawValue) \(text)")
            }
        }
    }
}

struct Backend {
    let snapshot: () throws -> Snapshot
    let set: (Setting, Setting) throws -> Void
    var settle: () -> Void = {}
}

let systemObject = AudioObjectID(kAudioObjectSystemObject)

struct Property {
    let object: UInt32
    var address: AudioObjectPropertyAddress
    init(_ object: UInt32, _ selector: UInt32, _ scope: UInt32 = kAudioObjectPropertyScopeGlobal) {
        self.object = object
        address = AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }
    init(_ device: UInt32, field: Field) {
        if field.route { self.init(systemObject, field.selector); return }
        self.init(device, field.selector, field.scope)
        if !exists && !field.mute { address.mSelector = kAudioDevicePropertyVolumeScalar }
    }
    var exists: Bool {
        var a = address
        return AudioObjectHasProperty(object, &a)
    }
    var writable: Bool {
        var a = address
        var flag = DarwinBoolean(false)
        return AudioObjectIsPropertySettable(object, &a, &flag) == noErr && flag.boolValue
    }
    func bits() -> UInt32? {
        var a = address, count: UInt32 = 4, number: UInt32 = 0
        guard AudioObjectGetPropertyData(object, &a, 0, nil, &count, &number) == noErr, count == 4 else { return nil }
        return number
    }
    func string() throws -> String {
        var a = address, text: Unmanaged<CFString>?
        var count = UInt32(MemoryLayout.size(ofValue: text))
        guard AudioObjectGetPropertyData(object, &a, 0, nil, &count, &text) == noErr,
              let name = text?.takeRetainedValue() as String?, !name.isEmpty else {
            throw Failure("Incomplete device identity. Inspect Sound settings.")
        }
        return name
    }
}

func inventory() throws -> Snapshot {
    var list = Property(systemObject, kAudioHardwarePropertyDevices).address
    var count: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(systemObject, &list, 0, nil, &count) == noErr,
          count > 0, count % 4 == 0 else { throw Failure("No readable audio inventory.") }
    var ids = [UInt32](repeating: 0, count: Int(count/4))
    guard AudioObjectGetPropertyData(systemObject, &list, 0, nil, &count, &ids) == noErr,
          Int(count) == ids.count * 4 else { throw Failure("Device list changed. Refresh status.") }
    var state = Snapshot(devices: [], defaults: [:], writable: [])
    for id in ids {
        guard let alive = Property(id, kAudioDevicePropertyDeviceIsAlive).bits() else {
            throw Failure("Cannot establish device availability.")
        }
        if alive != 1 { continue }
        let uid = try Property(id, kAudioDevicePropertyDeviceUID).string()
        let name = try Property(id, kAudioObjectPropertyName).string()
        var d = Device(id: id, uid: uid, name: name, roles: [], controls: [:], writable: [])
        for f in Field.allCases {
            if f.route {
                let selector = f == .alerts ? kAudioDevicePropertyDeviceCanBeDefaultSystemDevice :
                    kAudioDevicePropertyDeviceCanBeDefaultDevice
                if Property(id, selector, f.scope).bits() == 1 { d.roles.insert(f) }
                continue
            }
            let p = Property(id, field: f)
            guard p.exists else { continue }
            guard let bits = p.bits() else { d.unreadable.insert(f); continue }
            let value = f.mute ? Float(bits) : Float(bitPattern: bits)
            guard (0...1).contains(value) else { d.unreadable.insert(f); continue }
            d.controls[f] = value
            if p.writable { d.writable.insert(f) }
        }
        state.devices.append(d)
    }
    for f in Field.allCases where f.route {
        let p = Property(systemObject, field: f)
        if let id = p.bits() { state.defaults[f] = state.devices.first(where: { $0.id == id })?.uid }
        if p.writable { state.writable.insert(f) }
    }
    return state
}

func nativeSet(_ from: Setting, _ to: Setting) throws {
    let state = try inventory()
    guard try state.current(from.field, on: from.uid) == from else { throw Failure("Changed before write.") }
    try state.validate(to)
    let id = try state.device(to.uid).id
    var p = Property(id, field: to.field)
    var bits = to.field.route ? id : to.field.mute ? UInt32(to.value) : to.value.bitPattern
    guard AudioObjectSetPropertyData(p.object, &p.address, 0, nil, 4, &bits) == noErr else {
        throw Failure("Core Audio rejected \(to.field.rawValue).")
    }
}

struct Change: Codable {
    let before, after: Setting
}

struct Store {
    let root: URL
    var undo: URL { root.appendingPathComponent("undo.json") }
    var pending: URL { root.appendingPathComponent("pending.json") }
    func profile(_ name: String) throws -> URL {
        guard name.range(of: #"\A[A-Za-z0-9][A-Za-z0-9_-]{0,47}\z"#, options: .regularExpression) != nil
        else { throw Failure("Use 1–48 letters, digits, hyphens or underscores, starting with a letter or digit.") }
        return root.appendingPathComponent("profile-\(name).json")
    }
    func save<T: Encodable>(_ data: T, _ url: URL, new: Bool) throws {
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        try JSONEncoder().encode(data).write(to: url, options: new ? .withoutOverwriting : .atomic)
    }
}

func apply(_ targets: [Setting], undo: [Change]?, state: Snapshot, store: Store, backend: Backend, dry: Bool) throws {
    let fm = FileManager.default
    guard !targets.isEmpty, Set(targets.map(\.field)).count == targets.count else {
        throw Failure("Select distinct fields.")
    }
    var changes: [Change] = []
    for target in targets {
        let f = target.field
        let now = try state.current(f, on: target.uid)
        if let undo, undo.first(where: { $0.before == target })?.after != now {
            throw Failure("Changed since last edit. Undo stopped.")
        }
        if !f.route && undo == nil {
            let route = targets.first(where: { $0.field == f.source })?.uid ?? state.defaults[f.source]
            guard route == target.uid else { throw Failure("Wrong active device for saved \(f.rawValue).") }
        }
        print("\(f.rawValue): \(try now.label(state)) → \(try target.label(state))")
        if now != target {
            try state.validate(now)
            try state.validate(target)
            changes.append(Change(before: now, after: target))
        }
    }
    guard !changes.isEmpty else { print("UNCHANGED"); return }
    // Set device levels before routing to them. Defer explicit unmuting until last.
    func rank(_ s: Setting) -> Int {
        if s.field.mute { return s.value == 1 ? 0 : 3 }
        return s.field.route ? 2 : 1
    }
    changes.sort { rank($0.after) < rank($1.after) }
    guard !fm.fileExists(atPath: store.pending.path) else { throw Failure("Check pending.json before further changes.") }
    if dry { print("DRY RUN"); return }
    try store.save(changes, store.pending, new: true)
    var done: [Change] = []
    var expected = state.defaults
    var uncertain = Set<String>()
    func verify(_ s: Setting) throws {
        let actual = try backend.snapshot().current(s.field, on: s.uid)
        guard actual == s else { throw Failure("\(s.field.rawValue) did not match.") }
    }
    func write(_ old: Setting, _ new: Setting, allowRounding: Bool) throws -> Setting {
        try verify(old)
        try backend.set(old, new)
        backend.settle()
        let actual = try backend.snapshot().current(new.field, on: new.uid)
        if actual == new { return actual }
        guard allowRounding, !new.field.route, !new.field.mute, actual != old,
              abs(actual.value - new.value) <= 0.005 else {
            throw Failure("Unexpected \(new.field.rawValue) read-back.")
        }
        print("Observed \(try actual.label(state))")
        return actual
    }
    func checkRoutes() throws {
        guard try backend.snapshot().defaults == expected else {
            throw Failure("Audio routes changed unexpectedly. Inspect Sound.")
        }
    }
    func checkMute() throws {
        for edit in changes where !edit.after.field.route && !edit.after.field.mute {
            let mute: Field = edit.after.field == .gain ? .inputMute : .outputMute
            if let original = try? state.current(mute, on: edit.after.uid) {
                try verify(done.first(where: { $0.after.field == mute && $0.after.uid == original.uid })?.after ?? original)
            }
        }
    }
    do {
        for edit in changes {
            try checkRoutes()
            try checkMute()
            do {
                let observed = try write(edit.before, edit.after, allowRounding: undo == nil)
                done.append(Change(before: edit.before, after: observed))
            } catch {
                if (try? verify(edit.before)) == nil { uncertain.insert(edit.after.field.rawValue) }
                throw error
            }
            if edit.after.field.route { expected[edit.after.field] = edit.after.uid }
        }
        try checkRoutes()
        try checkMute()
        for target in targets {
            try verify(done.first(where: { $0.after.field == target.field })?.after ?? target)
        }
        if undo != nil { try fm.removeItem(at: store.undo) }
        else { try store.save(done, store.undo, new: false) }
    } catch {
        for edit in done.reversed() {
            do {
                _ = try write(edit.after, edit.before, allowRounding: false)
                print("Restored \(edit.before.field.rawValue)")
            } catch { uncertain.insert(edit.before.field.rawValue) }
        }
        expected = state.defaults
        done.removeAll()
        if (try? checkRoutes()) == nil { uncertain.insert("routes") }
        if (try? checkMute()) == nil { uncertain.insert("mute") }
        if uncertain.isEmpty {
            try fm.removeItem(at: store.pending)
            throw error
        }
        throw Failure("\(error) Check \(uncertain.sorted()) against pending.json before continuing.")
    }
    try fm.removeItem(at: store.pending)
    print("PASS verified \(done.count) change(s)")
}

let usage = """
macos-audio status | capabilities
macos-audio route output|input|alerts 'Exact device name'
macos-audio volume PERCENT | gain PERCENT
macos-audio mute output|input on|off
macos-audio profile save NAME FIELD... | profile list | profile restore NAME
macos-audio undo
Fields: output input alerts volume gain output-mute input-mute
Append --dry-run to preview route, volume, gain, mute, profile restore or undo.
"""

func run(_ args: [String], _ backend: Backend, _ store: Store) throws {
    if args.isEmpty || args == ["--help"] { print(usage); return }
    let fm = FileManager.default
    if args == ["profile", "list"] {
        guard fm.fileExists(atPath: store.root.path) else { print("No profiles"); return }
        for name in try fm.contentsOfDirectory(atPath: store.root.path).sorted()
            where name.hasPrefix("profile-") && name.hasSuffix(".json") {
            print(name.dropFirst(8).dropLast(5))
        }
        return
    }
    let state = try backend.snapshot()
    if args == ["status"] || args == ["capabilities"] {
        if args == ["capabilities"] { print(usage) }
        state.report()
        if fm.fileExists(atPath: store.pending.path) { print("Check pending.json for incomplete work.") }
        return
    }
    if args.starts(with: ["profile", "save"]), args.count >= 4 {
        let fields = args.dropFirst(3).compactMap(Field.init(rawValue:))
        guard Set(fields).count == args.count - 3 else { throw Failure(usage) }
        let values = try fields.map { try state.current($0) }
        try store.save(values, store.profile(args[2]), new: true)
        print("Saved \(values.count) field(s)")
        return
    }
    var cmd = args
    let dry = cmd.last == "--dry-run"
    if dry { cmd.removeLast() }
    let targets: [Setting]
    var undo: [Change]?
    if cmd == ["undo"] {
        let record = try JSONDecoder().decode([Change].self, from: Data(contentsOf: store.undo))
        undo = record
        targets = record.map(\.before)
    } else if cmd.count == 3 && cmd.starts(with: ["profile", "restore"]) {
        targets = try JSONDecoder().decode([Setting].self, from: Data(contentsOf: store.profile(cmd[2])))
    } else if cmd.count == 3, cmd[0] == "route", let field = Field(rawValue: cmd[1]), field.route {
        let matches = state.devices.filter { $0.name == cmd[2] }
        guard matches.count == 1 else { throw Failure("Device missing or ambiguous. Inspect Sound.") }
        targets = [Setting(field: field, uid: matches[0].uid)]
    } else if cmd.count == 2, ["volume", "gain"].contains(cmd[0]),
              let n = Int(cmd[1]), (0...100).contains(n) {
        var setting = try state.current(cmd[0] == "volume" ? .volume : .gain)
        setting.value = Float(n)/100
        targets = [setting]
    } else if cmd.count == 3, cmd[0] == "mute", ["input", "output"].contains(cmd[1]),
              ["on", "off"].contains(cmd[2]) {
        var setting = try state.current(cmd[1] == "input" ? .inputMute : .outputMute)
        setting.value = cmd[2] == "on" ? 1 : 0
        targets = [setting]
    } else { throw Failure(usage) }
    try apply(targets, undo: undo, state: state, store: store, backend: backend, dry: dry)
}

#if !OFFLINE_TEST
do {
    umask(0o077)
    let home = ProcessInfo.processInfo.environment["MACOS_AUDIO_HOME"] ??
        NSHomeDirectory() + "/Library/Application Support/macos-audio"
    guard home.hasPrefix("/") else { throw Failure("Require absolute MACOS_AUDIO_HOME.") }
    let backend = Backend(snapshot: inventory, set: nativeSet, settle: { Thread.sleep(forTimeInterval: 0.25) })
    try run(Array(CommandLine.arguments.dropFirst()), backend, Store(root: URL(fileURLWithPath: home)))
} catch {
    let text = (error as? Failure)?.description ?? "Check store access, profile name and recovery files."
    fputs("FAIL \(text)\n", stderr)
    exit(1)
}
#endif
