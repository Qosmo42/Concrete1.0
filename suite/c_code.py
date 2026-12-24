"""C. Software: write code (graded by hidden tests in a sandbox)."""
import os

CAT = "C. Software: write code"
ITEMS = []
HERE = os.path.dirname(os.path.abspath(__file__))

FOOTER = {
    "ts": "Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.",
    "js": "Return the complete implementation in a single ```js code block (ES module). Export the required names with `export`. No tests or example usage in that block.",
    "python": "Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == \"__main__\"` block.",
    "cpp": "Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.",
    "sql": "Return only the query in a single ```sql code block. It must be one SQLite SELECT (or WITH ... SELECT) statement.",
}
GOLDEN_EXT = {"ts": "ts", "js": "mjs", "python": "py", "cpp": "hpp", "sql": "sql"}
TEST_EXT = {"ts": "mjs", "js": "mjs", "python": "py", "cpp": "cpp", "sql": "py"}


def code_item(items, cat, id, title, lang, must, prompt, tier="core"):
    with open(os.path.join(HERE, "golden", f"{id}.{GOLDEN_EXT[lang]}")) as f:
        golden = f.read()
    items.append({"id": id, "category": cat, "title": title, "kind": "code", "lang": lang, "tier": tier,
                  "must_contain": must, "test": f"{id}.{TEST_EXT[lang]}",
                  "prompt": prompt.strip() + "\n\n" + FOOTER[lang],
                  "golden": f"```{lang}\n{golden}\n```"})


def add(*a):
    code_item(ITEMS, CAT, *a)


add("C01", "Projectile launch angles (TypeScript)", "ts", ["launchAngles"], """
Implement in TypeScript:

  launchAngles(dx: number, dy: number, speed: number, g: number): number[]

A projectile starts at (0, 0) with launch speed `speed` and constant downward gravity `g`; x points right, y points up; no drag. Return every launch angle, in DEGREES, that makes the trajectory pass through (dx, dy), sorted ascending. Angles may be negative (aiming below horizontal). If the target is unreachable return []. If both solutions coincide return one angle.

Throw RangeError if any argument is not a finite number, or if dx <= 0, speed <= 0 or g <= 0.
""")

add("C02", "Color utilities (TypeScript)", "ts", ["parseHex", "mixHex", "toRgba"], """
Implement in TypeScript:

- parseHex(s: string): [number, number, number]
  Accepts "#RRGGBB" or "#RGB" (hex digits, case-insensitive; "#f80" means "#ff8800"). Anything else, including non-strings, throws TypeError.
- mixHex(a: string, b: string, t: number): string
  Parse both colors (TypeError on bad colors). t must be a finite number in [0, 1], else RangeError. Each channel = Math.round(a + (b - a) × t). Return lowercase "#rrggbb".
- toRgba(hex: string, alpha: number): string
  alpha must be a finite number in [0, 1], else RangeError. Return "rgba(R, G, B, A)" with a comma+space separator, where A = Math.round(alpha × 100) / 100 converted with String() (so 0.5 -> "0.5", 1 -> "1", 0.333 -> "0.33").
""")

add("C03", "Destructible terrain crater (TypeScript)", "ts", ["carveCrater"], """
Implement in TypeScript:

  carveCrater(heights: number[], cx: number, cy: number, r: number): number[]

heights[x] is the terrain height of column x (the column's position is the integer x), measured upward from the world bottom (y = 0). An explosion removes a circle centred at (cx, cy) with radius r. For each column x with |x - cx| < r:
  half = sqrt(r² - (x - cx)²); lo = max(0, cy - half); hi = cy + half
  removed = max(0, min(h, hi) - lo); new height = h - removed
(Terrain above the crater falls down to fill it.) Columns with |x - cx| >= r are unchanged.

Return a NEW array; do not modify the input. Throw RangeError if cx, cy or r is not finite, or r <= 0.
""")

add("C04", "Cost-band summary with Decimal (Python)", "python", ["def band_for", "def summarize"], """
Implement in Python:

1. band_for(cost) -> str | None
   cost may be a string like "$1,234.50" (strip "$", "," and surrounding spaces), an int, or a decimal.Decimal. Convert to Decimal and round to cents with ROUND_HALF_UP BEFORE banding. Raise ValueError for strings that are not numbers (including ""). Return None for negative costs. Bands (inclusive, after rounding):
   "0-10": 0.00-10.00 | "10.01-50": 10.01-50.00 | "50.01-100": 50.01-100.00 | "100.01-500": 100.01-500.00 | "500.01+": 500.01 and above

2. summarize(rows) -> dict
   rows: list of dicts with string values "cost", "retail" (same currency format, rounded to cents ROUND_HALF_UP) and "qty" (integer string). A row with retail <= 0 is skipped and counted. Each remaining row is assigned to band_for(cost) and contributes retail × qty to "retail" and (retail - cost) × qty to "gp". Return:
   {"bands": {band_name: {"lines": int, "retail": Decimal, "gp": Decimal, "gp_pct": Decimal}}, "skipped": int}
   Only bands with at least one line appear. gp_pct = gp / retail × 100 quantized to 0.01 with ROUND_HALF_UP. All money values are Decimal (never float). summarize([]) == {"bands": {}, "skipped": 0}.
""")

add("C05", "KiCad DRC report summary (Python)", "python", ["def summarize_drc"], """
Implement in Python:

  summarize_drc(report: dict) -> dict

report may contain "violations", "unconnected_items" and "schematic_parity" (lists; a missing key means an empty list). Each violation has "type", "severity" ("error" | "warning" | "ignore"), "description", and "items" (a list of {"description": str}).

Return exactly these keys:
- "errors", "warnings", "ignored": counts of violations by severity
- "unconnected": len(unconnected_items); "parity": len(schematic_parity)
- "by_type": [[type, count], ...] over non-ignored violations, sorted by count descending, then type ascending
- "top_refs": the 3 most frequent component references as [[ref, count], ...]. References are every match of the regex \\b[A-Z]{1,3}[0-9]+\\b in the item descriptions of non-ignored violations (each match counts once). Sort by count descending, then ref ascending (plain string order); return fewer if fewer exist.
- "exit_code": 1 if errors > 0 or unconnected > 0 or parity > 0, else 0 (warnings alone do not fail)
""")

add("C06", "Latest in-stock price per part (SQLite)", "sql", ["SELECT"], """
SQLite schema:

  parts(id INTEGER PRIMARY KEY, name TEXT)
  vendors(id INTEGER PRIMARY KEY, name TEXT)
  listings(id INTEGER PRIMARY KEY, part_id INTEGER REFERENCES parts(id), vendor_id INTEGER REFERENCES vendors(id), url TEXT)
  price_snapshots(id INTEGER PRIMARY KEY, listing_id INTEGER REFERENCES listings(id), captured_at TEXT /* ISO-8601 UTC, sorts lexically */, price_cents INTEGER, in_stock INTEGER /* 0 or 1 */)

Write one query returning, for each part, the cheapest CURRENT in-stock offer:
- A listing's current state is its latest snapshot (greatest captured_at; if two snapshots share the latest captured_at, the one with the higher id).
- Only listings whose current snapshot has in_stock = 1 qualify. Older snapshots must never be used, even if cheaper.
- Per part choose the qualifying listing with the lowest price_cents; ties go to the lower listing id.
- Parts with no qualifying listing are omitted.
- Columns exactly: part_id, part_name, vendor_name, price_cents. Order by part_id ascending.
""")

add("C07", "Inventory snapshot diff (TypeScript)", "ts", ["diffSnapshots"], """
Implement in TypeScript:

  type Snap = { id: string; priceCents: number | null; inStock: boolean };
  diffSnapshots(prev: Snap[], curr: Snap[], minDropPct: number): Event[]

If an id appears more than once within one array, the last occurrence wins. Events (an object with exactly the listed fields):
- { id, type: "NEW" }: id only in curr.
- { id, type: "REMOVED" }: id only in prev.
- { id, type: "BACK_IN_STOCK" }: in both; prev out of stock, curr in stock.
- { id, type: "SOLD_OUT" }: in both; prev in stock, curr out of stock.
- { id, type: "PRICE_DROP", fromCents, toCents, dropPct }: in both; curr in stock; both prices non-null; prev price > 0; curr price < prev price; dropPct = (prev - curr) / prev × 100 >= minDropPct (compare unrounded). Report dropPct rounded to 2 decimals (Math.round(x × 100) / 100).
A listing can produce more than one event (e.g. BACK_IN_STOCK and PRICE_DROP). Sort by id ascending, then type ascending (plain string comparison). Throw RangeError if minDropPct is not finite or is negative. Do not mutate the inputs.
""")

add("C08", "JWT claim authorization (TypeScript)", "ts", ["authorize"], """
Implement in TypeScript (the token signature has already been verified; you only check claims):

  authorize(claims: unknown, nowSec: number, cfg: { issuer: string; audience: string; leewaySec: number }): { status: 200 | 401 | 403; tier?: "admin" | "staff" | "viewer" }

Return { status: 401 } if any of these fail, checked in this order:
1. claims is a non-null, non-array object.
2. claims.iss === cfg.issuer (exact string match).
3. claims.aud is a string equal to cfg.audience, or an array that includes it.
4. claims.exp is a finite number and nowSec - leewaySec < exp.
5. If claims.nbf is present: it is a number and nowSec + leewaySec >= nbf.

Roles = strings in claims.realm_access.roles plus strings in claims.resource_access[cfg.audience].roles (either may be missing). Roles under other resource_access clients are ignored. Tier precedence: "admin" > "staff" > "viewer". Return { status: 200, tier } for the highest tier present, or { status: 403 } if none of the three roles is present.
""")

add("C09", "Relay bank with interlocks over MCP23017 (C++)", "cpp", ["class RelayBank", "struct I2CBus"], """
Write header-only C++17. Define this interface exactly as given (the tests subclass it):

  struct I2CBus {
    virtual ~I2CBus() = default;
    virtual bool writeReg(uint8_t addr, uint8_t reg, uint8_t value) = 0;  // false = I2C error
  };

Then implement class RelayBank controlling 32 relays through two MCP23017 expanders:
- Relay bits 0-7 = expander 0x20 OLATA (register 0x14); bits 8-15 = 0x20 OLATB (0x15); bits 16-23 = 0x21 OLATA (0x14); bits 24-31 = 0x21 OLATB (0x15). IODIRA = 0x00, IODIRB = 0x01.
- RelayBank(I2CBus& bus, std::vector<std::pair<int,int>> forbidden): forbidden pairs of bits that must never be on together. Throw std::invalid_argument if a pair has a bit outside 0-31 or both bits equal.
- bool begin(): for expander 0x20 then 0x21, write in this order: OLATA = 0, OLATB = 0, IODIRA = 0x00, IODIRB = 0x00 (outputs latched off before they are enabled). Stop and return false at the first failed write. On success the mask is 0 and it returns true.
- bool setMask(uint32_t mask): return false without writing if begin() has not succeeded, or if mask contains both bits of any forbidden pair (current mask unchanged). Otherwise write ONLY the bytes that differ from the current mask, in byte order 0, 1, 2, 3. If any write fails: fail-safe by writing 0 to all four OLAT registers in byte order 0-3 (attempt all four even if some fail), set the mask to 0 and return false. On success store the mask and return true.
- uint32_t mask() const.
""")

add("C10", "Non-blocking intermittent fault timer (C++)", "cpp", ["class IntermittentFault", "FaultState"], """
Write header-only C++17 for a millis()-style intermittent fault generator (no delay(), no blocking, time is passed in):

  enum class FaultState { IDLE, ACTIVE };
  class IntermittentFault {
   public:
    IntermittentFault(uint32_t minMs, uint32_t maxMs, std::function<uint32_t(uint32_t lo, uint32_t hi)> rand);
    void start(uint32_t now);
    void stop();
    void update(uint32_t now);
    bool output() const;
    FaultState state() const;
  };

Behaviour:
- Constructor throws std::invalid_argument if minMs == 0 or minMs > maxMs. Initial state IDLE, output false.
- Each new interval = rand(minMs, maxMs), clamped into [minMs, maxMs] if rand returns something outside it.
- start(now): ignored if already ACTIVE. Otherwise state ACTIVE, output true, interval start = now, draw an interval.
- update(now): only when ACTIVE. If (uint32_t)(now - intervalStart) >= interval: toggle output, advance intervalStart by interval (intervalStart += interval, NOT = now, so there is no drift), draw a new interval. At most one toggle per update call. Must work across uint32_t wrap-around.
- stop(): state IDLE and output false immediately.
""")

add("C11", "Notification retry and duration formatting (Python)", "python", ["def send_with_retry", "def format_duration"], """
Implement in Python:

1. send_with_retry(send, message, retries=3, base_delay=0.5, sleep=time.sleep) -> bool
   Calls send(message). An attempt succeeds only if send returns exactly True (`is True`); returning anything else or raising any Exception is a failure. Make at most retries + 1 attempts. Between attempts (not after the last) call sleep(base_delay * 2 ** k) for k = 0, 1, 2, .... Return True on success, False after the final failure. Never raise because of send. Raise ValueError (before calling send) if retries < 0.

2. format_duration(ms: int) -> str
   Raise TypeError if ms is not an int (bool is not accepted), ValueError if negative.
   - ms < 1000: "{ms}ms" (e.g. "999ms")
   - ms < 60000: seconds with one decimal, TRUNCATED: 12399 -> "12.3s", 1000 -> "1.0s"
   - ms < 3600000: "{m}m {ss}s" with whole seconds truncated and ss zero-padded: 754999 -> "12m 34s"
   - otherwise: "{h}h {mm}m {ss}s": 3723000 -> "1h 02m 03s" (hours are not capped: 90061000 -> "25h 01m 01s")
""")

add("C12", "Rocket part validation (Python)", "python", ["def validate_rocket"], """
Implement in Python:

  validate_rocket(parts: list[dict]) -> dict

Each part: {"id": str, "kind": "capsule"|"tank"|"engine"|"fin", "x": int, "y": int, "w": int, "h": int, "mass": float, "thrust": float}. A part covers the rectangle [x, x + w) × [y, y + h); y increases downward.

Return {"connected", "center_of_mass", "total_thrust", "twr", "can_lift_off", "errors"}:
- Empty list: {"connected": False, "center_of_mass": None, "total_thrust": 0.0, "twr": None, "can_lift_off": False, "errors": ["EMPTY"]}.
- If any part has w <= 0, h <= 0, mass < 0 or thrust < 0: errors = sorted "INVALID:{id}" entries only; connected False; center_of_mass, total_thrust and twr None; can_lift_off False.
- Otherwise:
  - Two parts are joined if their rectangles overlap with positive area, or share an edge segment of positive length. Touching only at a corner does NOT join.
  - "OVERLAP:{a}:{b}" for every pair overlapping with positive area (a < b by string order).
  - "DETACHED:{id}" for every part not joined (directly or through other parts) to the FIRST part in the list.
  - "NO_ENGINE" if no part has kind "engine".
  - errors sorted ascending (plain string order).
  - connected: every part is joined to the first part.
  - center_of_mass: [x, y] mass-weighted average of rectangle centres (x + w/2, y + h/2); None if total mass is 0.
  - total_thrust: float sum of thrust. twr = total_thrust / (total_mass × 9.81); None if total mass is 0.
  - can_lift_off: connected and no OVERLAP errors and twr is not None and twr > 1.
""")
