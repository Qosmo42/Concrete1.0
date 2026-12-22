#if OFFLINE_TEST
assert((try? summarize(nil)) == nil)
assert((try? summarize([])) == nil)
let keyboard = InputFunction(kind: "keyboard", builtIn: false, transport: "USB")
let summary = try summarize([keyboard, keyboard,
    InputFunction(kind: "pointer", builtIn: nil, transport: "private identifier"),
    InputFunction(kind: "touchpad", builtIn: true, transport: "SPI")])
let report = try JSONSerialization.jsonObject(with: summary) as! [String: Any]
let counts = report["functions"] as! [String: Int]
assert(counts == ["keyboard / external / USB": 2, "pointer / unknown / other or unknown": 1,
                  "touchpad / built-in / internal bus": 1])
print("PASS offline HID summary")
#endif
