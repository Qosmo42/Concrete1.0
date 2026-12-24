"""Hard tier — C. Software: write code and D. Software: find the bug."""
from suite.c_code import code_item, CAT as C_CAT
from suite.d_bugs import CAT as D_CAT

ITEMS = []


def c(*a):
    code_item(ITEMS, C_CAT, *a, tier="hard")


def d(*a):
    code_item(ITEMS, D_CAT, *a, tier="hard")


c("C13", "Safe formula evaluator (TypeScript)", "ts", ["evaluate"], """
Implement in TypeScript, without eval/Function or any parser library:

  evaluate(expr: string, vars: Record<string, number>): number

Evaluates a pricing/engineering formula.

Lexical rules:
- Whitespace is ignored between tokens.
- Numbers: digits with an optional fraction ("12", "12.5") or a leading-dot fraction (".5"). Something like "1..2" is a SyntaxError.
- Identifiers: [A-Za-z_][A-Za-z0-9_]*.
- Operators: + - * / ^ ( ) and the comma. Any other character is a SyntaxError.

Grammar, from loosest to tightest binding:
1. Binary + and -, left-associative.
2. Binary * and /, left-associative.
3. Unary + and - (prefix, may repeat: "--3" is 3).
4. ^ (power), right-associative. Unary minus binds LOOSER than ^, so "-2 ^ 2" is -4. The right operand of ^ may itself start with a unary sign: "2 ^ -1" is 0.5.
5. Atoms: a number, a variable, a parenthesised expression, or a function call name(arg, arg, ...).

Functions:

| Function | Arguments | Result |
|---|---|---|
| min(...) | 1 or more | Smallest argument |
| max(...) | 1 or more | Largest argument |
| abs(x) | exactly 1 | Absolute value |
| clamp(x, lo, hi) | exactly 3 | min(max(x, lo), hi) |
| round(x) or round(x, d) | 1 or 2 | sign(x) × Math.round(abs(x) × 10^d) / 10^d, with d defaulting to 0 |

Note that round therefore rounds halves away from zero.

Errors (throw the built-in error class named):
- SyntaxError for any malformed input. This includes an empty string, a dangling operator, unbalanced parentheses, two operands in a row such as "2 3", an empty argument as in "min(1,)", and stray commas.
- ReferenceError for a variable that is not an OWN property of `vars`, or an unknown function name. Inherited names such as "toString" or "constructor" are unknown.
- TypeError for a wrong number of arguments to a known function, including zero arguments to min/max.
- RangeError when any operation or function produces a non-finite number. Examples: division by zero, overflow to Infinity, or NaN.
""")

c("C14", "OBD-II ISO-TP response decoder (Python)", "python", ["def decode_obd"], """
Implement in Python:

  decode_obd(frames: list[str]) -> dict

Each frame is a string of hex fields separated by spaces: a CAN ID, then 8 data bytes, e.g. "7E8 06 41 0C 1A F8 0D 32 00". Hex may be upper or lower case. Process frames in order.

- Only IDs 0x7E8–0x7EF are ECU responses; ignore every other ID. Output ECU keys as uppercase 3-digit hex ("7E8").
- ISO-TP framing, using the high nibble of data byte 0:
  - 0 = Single Frame: payload length = low nibble; payload = the next `length` bytes.
  - 1 = First Frame: total length = (low nibble << 8) | byte 1; the first 6 payload bytes are bytes 2–7.
  - 2 = Consecutive Frame: low nibble is a sequence number. The first CF after an FF must be 1, then 2, 3, … 15, 0, 1 … (mod 16). Each CF carries 7 payload bytes (bytes 1–7). Once at least `total length` bytes are collected, truncate to exactly that length and decode.
  - 3 = Flow Control: ignore.
- Errors are strings appended to an `errors` list in the order they occur:
  - "SEQUENCE_ERROR:<ecu>": a CF arrives with the wrong sequence number, or with no multi-frame message in progress for that ECU. Discard that ECU's in-progress message, if any.
  - "INCOMPLETE:<ecu>": an SF or FF arrives for an ECU that still has an unfinished multi-frame message (discard the unfinished one, then process the new frame normally), or the frames run out while a message is unfinished. Report end-of-input ones in the order those messages were started.
- Decoding a completed payload:
  - Ignore it unless payload[0] == 0x41 (mode 01 positive response).
  - Then read repeated (PID, data bytes) pairs until the payload ends.

  | PID | Bytes | Output key | Formula |
  |---|---|---|---|
  | 0x05 | 1 | coolant_c | A − 40 |
  | 0x0C | 2 | rpm | (256A + B) / 4 as a float |
  | 0x0D | 1 | speed_kph | A |
  | 0x11 | 1 | throttle_pct | round(A × 100 / 255, 2) |
  | 0x2F | 1 | fuel_pct | round(A × 100 / 255, 2) |
  | 0x46 | 1 | ambient_c | A − 40 |

  - An unknown PID appends "UNKNOWN_PID:<ecu>:<PID as 2 uppercase hex digits>" and stops decoding the rest of that payload. Values decoded before it are kept.
  - A later value for the same ECU and key overwrites an earlier one.

Return {"ecus": {ecu: {key: value, ...}, ...}, "errors": [...]}. Only ECUs that produced at least one value appear in "ecus".
""")

c("C15", "Service-bay scheduler simulation (Python)", "python", ["def schedule"], """
Implement in Python:

  schedule(jobs: list[dict], bays: list[dict]) -> dict

Inputs:
- Each job is {"id": str, "hours": int > 0, "priority": int, "release": int >= 0, "needs": str}.
- Each bay is {"id": str, "caps": list[str]}. A bay can run a job only if job["needs"] is in that bay's caps.

Simulate integer time with an event-driven loop starting at t = 0:
- At each decision time t, visit the bays in ascending id order. If a bay is free at t (it has no job, or its job ended at or before t), give it the best waiting job it can run.
  - A job is waiting if it has been released (release <= t) and not started yet.
  - "Best" means highest priority first, then earliest release, then smallest id.
  - Each assignment removes the job before the next bay is considered.
- Then advance t to the next time something can change: the earliest future bay-free time or job release time. Stop when no jobs remain or no such time exists.
- Jobs whose `needs` no bay offers at all are "unschedulable". Never schedule them.

Return:
- "assignments": a list of {"id", "bay", "start", "end"} sorted by start, then bay id.
- "makespan": the latest end, or 0 if nothing ran.
- "unschedulable": a sorted list of job ids.
- "utilization": {bay_id: busy_hours / makespan × 100 rounded to 1 decimal} for every bay, or 0.0 for every bay when the makespan is 0.
""")

c("C16", "Fixed-point PID controller (C++)", "cpp", ["PidQ8"], """
Implement a header-only C++17 class for a microcontroller (no floating point anywhere):

  class PidQ8 {
   public:
    PidQ8(int32_t kp, int32_t ki, int32_t kd, int32_t outMin, int32_t outMax);
    int32_t step(int32_t setpoint, int32_t measured);
    void reset();
    int64_t integral() const;
  };

Gains are Q8 fixed point: 256 means 1.0.

The constructor throws std::invalid_argument if outMin > outMax.

step() does the following:
- e = setpoint − measured, computed in 64-bit.
- P = floorDiv(kp × e, 256).
- integral = clamp(integral + floorDiv(ki × e, 256), outMin, outMax). This is anti-windup.
- D = floorDiv(kd × (e − previous e), 256). D is 0 on the first step after construction or reset().
- Remember e as the previous error.
- Return clamp(P + integral + D, outMin, outMax).

Rules for the arithmetic:
- floorDiv rounds toward negative infinity: floorDiv(−7×100, 256) = −3.
- All products and sums are 64-bit, so they must not overflow when the inputs span the full int32 range.

reset() zeroes the integral and the previous error and makes the next D zero.

integral() returns the current integral accumulator.
""")

d("D07", "Shift hours across DST (Python)", "python", ["def shift_hours"], """
Our timeclock reports technicians as working 8 hours across the DST change. It returns 0 for a 47-hour road-call shift and accepts clock-outs before clock-ins:

```python
from datetime import datetime
FMT = "%Y-%m-%d %H:%M"
def shift_hours(clock_in, clock_out):
    a = datetime.strptime(clock_in, FMT)
    b = datetime.strptime(clock_out, FMT)
    h = (b - a).seconds / 3600
    return round(h, 2)
```

Fix it. Required behaviour of `shift_hours(clock_in, clock_out)`:
- Both inputs are wall-clock local times in America/Chicago, formatted "YYYY-MM-DD HH:MM". Use zoneinfo.
- Return the real elapsed hours, rounded to 2 decimals, and correct across DST changes and multiple days.
- An ambiguous local time (during the fall-back hour) means its FIRST occurrence, i.e. fold=0, daylight time.
- A local time that does not exist (inside the spring-forward gap) raises ValueError.
- If clock_out is not strictly after clock_in, raise ValueError.
""")

d("D08", "Splitting a payment by weight (TypeScript)", "ts", ["allocate"], """
This TypeScript function splits a payment across invoice lines in proportion to weights. The parts often don't add up to the total, and it accepts garbage input:

```ts
export function allocate(totalCents: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map(w => Math.round((totalCents * w) / sum));
}
```

Fix it. Required behaviour:
- totalCents must be a safe integer (it may be negative or zero), else RangeError.
- weights must be a non-empty array of finite numbers >= 0 with a positive sum, else RangeError.
- Use the largest-remainder method on |totalCents|:
  - Each part starts as floor(|total| × w / sum).
  - The leftover cents go one each to the parts with the largest fractional remainders. Ties go to the lower index.
- For a negative total, negate every part. Never return -0.
- The parts must always sum exactly to totalCents.
""")

d("D09", "Moving-average filter (C++)", "cpp", ["MovingAvg"], """
This header-only C++ moving-average filter for 16-bit ADC readings has several bugs. Its averages drift upward forever, it overflows with real sensor values, it crashes when asked for an average before any sample, it truncates instead of rounding, and clear() doesn't fully reset it:

```cpp
#pragma once
#include <cstdint>
template <int N>
class MovingAvg {
 public:
  int16_t push(int16_t x) {
    sum_ += x;
    buf_[idx_] = x;
    idx_ = (idx_ + 1) % N;
    if (count_ < N) count_++;
    return sum_ / count_;
  }
  int16_t avg() const { return sum_ / count_; }
  int size() const { return count_; }
  void clear() { idx_ = 0; count_ = 0; }
 private:
  int16_t buf_[N] = {};
  int16_t sum_ = 0;
  int idx_ = 0, count_ = 0;
};
```

Fix it, keeping the same interface. Required behaviour:
- The window holds the last N samples; when full, the oldest sample leaves the sum.
- The sum must not overflow for any int16 inputs.
- push() returns the new average.
- avg() is the mean of the samples currently in the window, rounded half away from zero (1.5 → 2, −1.5 → −2), and 0 when empty.
- size() is the number of samples in the window.
- clear() empties the filter completely.
""")
