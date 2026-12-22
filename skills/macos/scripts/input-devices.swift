// Count HID functions only. No event monitoring, device opens, names or identifiers.
import Foundation
import IOKit.hid

struct InputFunction {
    let kind: String
    let builtIn: Bool?
    let transport: String?
}

func summarize(_ functions: [InputFunction]?) throws -> Data {
    guard let functions, !functions.isEmpty else {
        throw NSError(domain: "Inventory unavailable", code: 1)
    }
    var counts = [String: Int]()
    for entry in functions {
        let location = entry.builtIn.map { $0 ? "built-in" : "external" } ?? "unknown"
        let transport: String
        switch entry.transport?.lowercased() {
        case "usb": transport = "USB"
        case "bluetooth", "bluetooth low energy", "ble": transport = "Bluetooth"
        case "spi", "i2c": transport = "internal bus"
        default: transport = "other or unknown"
        }
        counts["\(entry.kind) / \(location) / \(transport)", default: 0] += 1
    }
    return try JSONSerialization.data(withJSONObject: [
        "functions": counts,
        "scope": "Visible HID functions only. Composite and virtual devices can affect counts."
    ], options: [.sortedKeys, .prettyPrinted])
}

func inventory() -> [InputFunction]? {
    let manager = IOHIDManagerCreate(kCFAllocatorDefault, 0)
    IOHIDManagerSetDeviceMatching(manager, nil)
    guard let devices = IOHIDManagerCopyDevices(manager) as? Set<IOHIDDevice> else { return nil }
    var result = [InputFunction]()
    for device in devices {
        func conforms(_ page: Int, _ usage: Int) -> Bool {
            IOHIDDeviceConformsTo(device, UInt32(page), UInt32(usage))
        }
        var kinds = [String]()
        if conforms(kHIDPage_GenericDesktop, kHIDUsage_GD_Keyboard) ||
           conforms(kHIDPage_GenericDesktop, kHIDUsage_GD_Keypad) {
            kinds.append("keyboard")
        }
        if conforms(kHIDPage_Digitizer, kHIDUsage_Dig_TouchPad) {
            kinds.append("touchpad")
        } else if conforms(kHIDPage_GenericDesktop, kHIDUsage_GD_Mouse) ||
                  conforms(kHIDPage_GenericDesktop, kHIDUsage_GD_Pointer) {
            kinds.append("pointer")
        }
        for kind in kinds {
            result.append(InputFunction(kind: kind,
                builtIn: IOHIDDeviceGetProperty(device, kIOHIDBuiltInKey as CFString) as? Bool,
                transport: IOHIDDeviceGetProperty(device, kIOHIDTransportKey as CFString) as? String))
        }
    }
    return result
}

#if !OFFLINE_TEST
do {
    let data = try summarize(inventory())
    FileHandle.standardOutput.write(data)
    print()
} catch {
    fputs("Input inventory unavailable or empty. Check connected devices in System Settings.\n", stderr)
    exit(1)
}
#endif
