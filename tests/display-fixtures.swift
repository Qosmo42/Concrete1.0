// Append to the helper and run with -D OFFLINE_TEST. No real display calls.
func fixture(
  _ id: ID, source: ID = 0, grouped: Bool = false,
  active: Bool = true, x: Int = 0, hz: Double = 60
) -> Screen {
  Screen(
    id: id, identity: "fixture-\(id)", bounds: CGRect(x: x, y: 0, width: 1440, height: 900),
    mode: 42, rotation: 0, refresh: hz, pixels: CGSize(width: 2880, height: 1800),
    active: active, mirrored: grouped, source: source)
}
let left = fixture(1, x: -1440)
let center = fixture(2)
let right = fixture(3, x: 1440)
let normal = Layout(main: 2, screens: [left, center, right])
let pair = Layout(main: 2, screens: [left, center])
let all = Layout(
  main: 2,
  screens: [
    fixture(1, source: 2, grouped: true),
    fixture(2, grouped: true), fixture(3, source: 2, grouped: true),
  ])
precondition(normal.ready && all.mirrors(normal) && !all.ready)
precondition(!Layout(main: 1, screens: all.screens).mirrors(normal))
precondition(!Layout(main: 2, screens: [all.screens[0], all.screens[1], right]).mirrors(normal))
let decoded = try JSONDecoder().decode(Layout.self, from: JSONEncoder().encode(normal))
precondition(decoded == normal)
func expect(_ outcome: String, _ start: Layout, _ childOK: Bool, _ samples: [Layout?]) {
  var count = 0
  var started = false
  do {
    try roundTrip(
      before: start,
      runChild: { _ in
        started = true
        return childOK
      },
      sample: {
        defer { count += 1 }
        return count < samples.count ? samples[count] : nil
      })
    precondition(outcome == "PASS" && count == samples.count)
  } catch Problem.reason(let message) {
    precondition(message.hasPrefix(outcome), message)
  } catch { fatalError("Unexpected failure") }
  precondition(started == (outcome != "NOT_READY"))
}
for initial in [
  Layout(main: 2, screens: [center]), all, Layout(main: 0, screens: []),
  Layout(main: 2, screens: [left, center, center]),
  Layout(main: 2, screens: [left, center, fixture(3, active: false)]),
] {
  expect("NOT_READY", initial, false, [])
}
expect("PASS", normal, true, [all, nil, normal, nil, normal, normal])
expect("MIRROR_FAILED", normal, false, [normal, normal])
expect("RESTORE_UNVERIFIED", normal, true, [normal, pair])
expect("RESTORE_UNVERIFIED", normal, false, [nil])
for changed in [
  Layout(main: 1, screens: normal.screens),
  Layout(main: 2, screens: [left, center, fixture(3, x: 1450)]),
  Layout(main: 2, screens: [left, center, fixture(3, x: 1440, hz: 30)]),
] {
  expect("RESTORE_UNVERIFIED", normal, true, [changed, changed])
}
for n in [2, 3, 4, 6, 8] {
  let displays = (1...n).map { fixture(ID($0), x: ($0 - 2) * 1440) }
  let original = Layout(main: 2, screens: displays)
  precondition(original.ready)
  let row = try original.horizontal()
  precondition(row == original)
  let batch = Layout(
    main: 2,
    screens: displays.map {
      fixture($0.id, source: $0.id == 2 ? 0 : 2, grouped: true, active: $0.id == 2)
    })
  precondition(Target.mirror.matches(batch, from: original))
  precondition(Target.extend.matches(original, from: batch))
  precondition(!Target.extend.matches(batch, from: original))
  let swapped = Layout(
    main: 2,
    screens: displays.map { s -> Screen in
      var item = s
      if s.id != 2 { item.id += 20 }
      return item
    }.sorted { $0.id < $1.id })
  let remapped = try original.mapped(to: swapped)
  precondition(remapped == swapped)
}
var duplicate = right
duplicate.identity = left.identity
let ambiguous = Layout(main: 2, screens: [left, center, duplicate])
precondition((try? normal.mapped(to: ambiguous)) == nil)
precondition((try? normal.mapped(to: pair)) == nil)
precondition((try? all.horizontal()) == nil)
let staggered = Layout(main: 2, screens: [fixture(1, x: -1440), center, fixture(3, x: 1440)])
var high = staggered.screens[0]
high.bounds.origin.y = -10
let aligned = try Layout(main: 2, screens: [high, center, right]).horizontal()
precondition(aligned == normal)
for invalid in ["", "a/b", "../escape", "-flag", "a\n", String(repeating: "x", count: 65)] {
  precondition((try? profileName(invalid)) == nil)
}
print("Offline display fixtures passed.")
