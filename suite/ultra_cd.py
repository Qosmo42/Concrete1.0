"""Ultra tier — C. Software: write code and D. Software: find the bug."""
from suite.c_code import code_item, CAT as C_CAT
from suite.d_bugs import CAT as D_CAT

ITEMS = []


def c(*a):
    code_item(ITEMS, C_CAT, *a, tier="ultra")


def d(*a):
    code_item(ITEMS, D_CAT, *a, tier="ultra")


c("C17", "Spreadsheet engine with cycles (Python)", "python", ["def evaluate_sheet"], r"""
Implement in Python, without eval/exec:

  evaluate_sheet(cells: dict[str, str]) -> dict

`cells` maps cell names ("A1", "AB12") to raw text. Return a dict with exactly the same keys and the computed values. Numbers are returned as int or float, text as str, booleans as bool, and errors as one of the strings "#DIV/0!", "#VALUE!", "#NAME?", "#CYCLE!".

Raw text:
- Text starting with "=" is a formula. All formulas given are syntactically valid.
- "" is a blank cell; its returned value is "".
- Text that fully matches -?(\d+(\.\d*)?|\.\d+) is a number. Anything else is text, for example "1,200".

Formula syntax (spaces between tokens are ignored), from loosest to tightest binding:
1. Comparisons: = <> < > <= >=, left-associative.
2. & (joins text), left-associative.
3. Binary + and -, left-associative.
4. * and /, left-associative.
5. Unary minus, which may repeat.
6. ^ (power), right-associative. -2^2 is -4. The right side may start with a minus: 2^-2 is 0.25.
7. Unsigned numbers, "text" in double quotes (no escapes), cell references, parentheses, and calls NAME(arg, ...).

References are uppercase and columns can have several letters (…, Z, AA, AB, …). A range such as A1:B3 appears only as a function argument, and its two corners can be given in any order. Function names are case-insensitive.

Values:
- A reference to a blank cell or to a cell that is not in `cells` gives a blank. A blank counts as 0 in arithmetic and as "" with &. In comparisons it equals both 0 and "": it takes the type of the other side, and two blanks are equal. If a whole formula evaluates to a blank, its value is 0.
- In arithmetic (+ - * / ^ and unary minus), TRUE counts as 1, FALSE as 0, and any text gives #VALUE!, even text that looks like a number.
- & writes whole numbers without decimals (3, not 3.0), other numbers as Python's repr() of the float, and booleans as TRUE or FALSE.
- Comparisons give a boolean. Text is compared case-insensitively. Booleans count as 1 and 0. Between text and a non-text value, = is false, <> is true, and the four ordering comparisons give #VALUE!.
- x/0 gives #DIV/0!. 0 to a negative power gives #DIV/0!. A negative base with a fractional exponent gives #VALUE!. 0^0 is 1.

Functions:
- IF(cond, a) and IF(cond, a, b): cond is converted as in arithmetic; nonzero means true. Only the chosen branch is evaluated. A missing b gives FALSE.
- IFERROR(x, y): x, unless x is an error, in which case y.
- SUM, AVERAGE, MIN, MAX, COUNT take any number of arguments.
  - From a range, only cells whose value is a number are used. Text, blanks and booleans are skipped, but an error in the range is an error of the function.
  - Any other argument, including a single reference, is converted as in arithmetic and is always used. So a blank reference counts as the number 0, and text gives #VALUE!.
  - COUNT gives how many numbers were used. AVERAGE of no numbers gives #DIV/0!. SUM, MIN and MAX of no numbers give 0.
- Any other function name gives #NAME?, without evaluating the arguments.

Errors spread: an operator or function (other than IFERROR and the unchosen branch of IF) that meets an error gives that error. Operands and arguments are evaluated from left to right, and the first error met wins. Range cells are visited row by row, left to right. Both operands of a binary operator are evaluated before either is converted.

Cycles are determined from the text of the formulas, not from what gets evaluated. A formula depends on every cell it mentions anywhere, including cells in ranges, in unchosen IF branches and inside IFERROR. Every cell that depends on itself, directly or through other cells, has the value #CYCLE!, and IFERROR inside such a cell does not change that. A cell that is not on a cycle but refers to one that is just sees an ordinary #CYCLE! error, which spreads (or is caught by IFERROR) by the normal rules.

Chains of 400 dependent cells must work, and cells used many times must not be recomputed exponentially.
""")

c("C18", "Recurring schedule expansion (TypeScript)", "ts", ["expandRule"], """
Implement in TypeScript:

  interface Rule {
    start: string;                              // "YYYY-MM-DD"
    freq: "DAILY" | "WEEKLY" | "MONTHLY";
    interval?: number;                          // default 1
    count?: number;
    until?: string;                             // "YYYY-MM-DD"
    byDay?: string[];                           // "MO", "TU", "WE", "TH", "FR", "SA", "SU", or with an ordinal: "1MO", "-1FR"
    byMonthDay?: number[];                      // 1..31 or -1..-31 (-1 is the last day of the month)
    exclude?: string[];                         // "YYYY-MM-DD"
    shift?: "NONE" | "NEXT_WORKDAY";            // default "NONE"
    holidays?: string[];                        // "YYYY-MM-DD"
  }
  expandRule(rule: Rule, from: string, to: string): string[]

The result must not depend on the machine's time zone, and `rule` must not be modified.

Step 1, periods. A period is a day, a week (Monday to Sunday) or a calendar month, according to freq. The period containing `start` is used, then every interval-th period after it.

Step 2, dates in each used period:
- DAILY: the day itself. If byDay is given, only when its weekday is listed.
- WEEKLY: the weekdays in byDay, or the weekday of `start` if byDay is absent.
- MONTHLY with byDay: "MO" means every Monday of the month, "2MO" the second Monday, "-1FR" the last Friday. An ordinal that does not exist in that month is skipped.
- MONTHLY with byMonthDay: those days of the month. Days that do not exist in that month are skipped.
- MONTHLY with neither: the day-of-month of `start`; months without that day are skipped.
- A date produced twice within a period counts once. Dates before `start` are dropped. `start` itself is an occurrence only if the rule produces it.

Step 3, limits. In date order, keep at most `count` dates, or the dates up to and including `until`. Counting always begins at `start`, whatever `from` is.

Step 4, exclusions. Remove dates listed in `exclude`. They have already used up part of `count`.

Step 5, shift. With "NEXT_WORKDAY", a date that falls on a Saturday, a Sunday or a date in `holidays` moves forward to the first day that is none of these. Steps 3 and 4 look only at the dates before shifting.

Step 6, window. Return the dates (after shifting) that lie between `from` and `to`, both inclusive, sorted and without duplicates, as "YYYY-MM-DD". The function must also finish when a rule has no end or never produces a date.

Throw RangeError if:
- interval is not an integer >= 1, or count is given and is not an integer >= 1;
- both count and until are given, or both byDay and byMonthDay are given;
- byMonthDay is given and freq is not MONTHLY;
- a byDay entry is malformed, has an ordinal outside 1..5 and -5..-1, or has an ordinal while freq is not MONTHLY.
""")

c("C19", "Aligned memory pool with resize (C++)", "cpp", ["class Pool"], """
Implement a header-only C++17 class that manages offsets inside a pool of `capacity` bytes. It only does the bookkeeping; there is no real memory behind it.

  class Pool {
   public:
    explicit Pool(int64_t capacity);
    int64_t alloc(int64_t n, int64_t align = 1);
    bool release(int64_t offset);
    int64_t resize(int64_t offset, int64_t n);
    int64_t freeBytes() const;
    int64_t largestFree() const;
    int64_t freeBlocks() const;
  };

Definitions:
- A "gap" is a maximal run of free bytes. Neighbouring free bytes always belong to the same gap.
- A block of n bytes with alignment a "fits" in a gap if there is an offset x that is a multiple of a, with x >= the gap's start and x + n <= the gap's end. When a block is placed in a gap it goes to the LOWEST such x. Bytes skipped before x, and bytes left after the block, stay free and usable.

The constructor throws std::invalid_argument if capacity <= 0.

alloc(n, align):
- Throws std::invalid_argument if align is not a positive power of two.
- Returns -1 if n <= 0.
- Among the gaps in which the block fits, choose the one with the smallest total size (best fit). On a tie choose the lowest offset. Place the block there and return its offset, or return -1 if it fits nowhere.
- The pool remembers each block's alignment.

release(offset): frees the live block that starts exactly at `offset` and returns true. Returns false if there is none.

resize(offset, n): changes the size of the live block starting exactly at `offset`, keeping its alignment. Returns the block's new offset. Apply the first rule that matches:
1. There is no such block: return -1.
2. n <= 0: release the block and return -1.
3. The block can have n bytes without moving, i.e. it shrinks, stays the same, or grows into free bytes directly after it: do that and return `offset`.
4. Take the single region made of the block's own bytes plus the gaps directly before and after it. If n bytes with the block's alignment fit in that region, move the block to the lowest fitting offset in it. (It may overlap its old position.)
5. Otherwise look for a place exactly as alloc(n, alignment) would while the old block is still occupied. If there is one, move the block there and free the old bytes.
6. Otherwise return -1 and change nothing. The old block stays live.

freeBytes(), largestFree() and freeBlocks() return the total number of free bytes, the size of the largest gap (0 if none), and the number of gaps.

Speed matters. The hidden tests do hundreds of thousands of operations with align = 1 while about 100,000 gaps exist, within a few seconds. So every operation with align = 1, and all three query functions, must take at most logarithmic time in the number of gaps and blocks.
""")

c("C20", "Last-in first-out stock costing (SQL)", "sql", [], """
SQLite 3.40 tables:

  receipts(id INTEGER PRIMARY KEY, sku TEXT NOT NULL, day INTEGER NOT NULL, qty INTEGER NOT NULL, unit_cents INTEGER NOT NULL)
  sales(id INTEGER PRIMARY KEY, sku TEXT NOT NULL, day INTEGER NOT NULL, qty INTEGER NOT NULL)

All quantities are positive, and the tables hold at most a few dozen rows. Window functions, recursive CTEs and SQLite's JSON functions are all available. Write one query that costs every sale using last-in, first-out stock:

- Each sku is independent. Its sales are processed in order of day, then id.
- A sale can use only stock from receipts of the same sku whose day is on or before the sale's day (the same day counts, whatever the ids are).
- A sale uses up the newest remaining stock first: among those receipts, the latest day first, and on the same day the highest id first. What it takes is gone for all later sales; what is left stays available.
- If there is not enough stock, the sale takes what there is. The missing quantity is lost: it is NOT back-ordered, and it does not use up later receipts.

Return one row for every sale, ordered by sale id, with exactly these columns:
- sale_id
- filled_qty: the quantity actually taken from stock (0 if none)
- cost_cents: the sum of quantity taken × unit_cents over the receipts used (0 if none)
""")

d("D10", "Async cache with races (TypeScript)", "ts", ["makeCache"], """
This TypeScript cache sits in front of a slow parts-pricing service. In production it serves stale prices after an invalidation, caches failures, and evicts the wrong entries:

```ts
type Opts<V> = { ttlMs: number; staleMs: number; max: number; now: () => number; load: (key: string) => Promise<V> };
export function makeCache<V>({ ttlMs, staleMs, max, now, load }: Opts<V>) {
  const entries = new Map<string, { promise: Promise<V>; at: number }>();
  return {
    get(key: string): Promise<V> {
      const hit = entries.get(key);
      if (hit && now() - hit.at <= ttlMs + staleMs) {
        if (now() - hit.at > ttlMs) entries.set(key, { promise: load(key), at: now() });
        return hit.promise;
      }
      const promise = load(key);
      entries.set(key, { promise, at: now() });
      if (entries.size > max) entries.delete(entries.keys().next().value as string);
      return promise;
    },
    invalidate(key: string) { entries.delete(key); },
    size: () => entries.size,
  };
}
```

Fix it, keeping the same interface. Required behaviour:
- A value is stored at the moment its load finishes, not when the load starts. Its age is now() minus that time. Reading it does not change its age. Any value can be stored, including undefined, null, 0 and "".
  - It is fresh while its age is LESS than ttlMs.
  - It is stale from then on, while its age is LESS than ttlMs + staleMs.
  - After that it is dead, which is the same as not stored.
- get(key) with a fresh value resolves to that value and loads nothing.
- get(key) with a stale value resolves to the stale value without waiting for any load. If no load is in progress for that key, it also starts one in the background.
  - When a background load succeeds, its result is stored in place of the old value.
  - When it fails, or load throws synchronously, the stale value stays as it was, the next get may start another load, and the failure must not surface as an unhandled promise rejection.
- get(key) with no fresh or stale value joins the load already in progress for that key (including a background one), or starts one if there is none.
  - If that load fails, every caller waiting on it gets the rejection, nothing is stored, and the next get(key) starts a new load. If load throws synchronously, get still returns a promise that rejects with that error.
- Whenever a load is started, load must be called before get returns or in a microtask right after.
- invalidate(key) forgets the stored value and also detaches a load in progress. Callers already waiting on the detached load still get its result or error, but that result is never stored. A get after the invalidate starts a new load of its own. When the detached load finishes, before or after the new one, it must not affect the new load or its stored value.
- At most `max` values are stored (max >= 1). When a value is stored, dead values are removed first. If there are then more than `max`, the least recently used ones are removed. A value is "used" when it is stored and each time get returns it, fresh or stale. Loads in progress are not stored values: they neither count nor cause removals until they finish.
- size() is the number of stored values that are fresh or stale.
""")

d("D11", "Streaming CSV parser (Python)", "python", ["class CsvFeeder"], r'''
This Python class parses CSV that arrives in chunks of arbitrary size. It works when the whole file is fed at once, but rows get corrupted at random when the data comes from a socket:

```python
class CsvFeeder:
    def __init__(self):
        self.rest = ""

    def feed(self, chunk):
        self.rest += chunk
        rows, row, field, quoted, i, start = [], [], "", False, 0, 0
        s = self.rest
        while i < len(s):
            ch = s[i]
            if quoted:
                if ch == '"' and s[i + 1:i + 2] == '"':
                    field += '"'
                    i += 1
                elif ch == '"':
                    quoted = False
                else:
                    field += ch
            elif ch == '"':
                quoted = True
            elif ch == ",":
                row.append(field)
                field = ""
            elif ch in "\r\n":
                if ch == "\r" and s[i + 1:i + 2] == "\n":
                    i += 1
                row.append(field)
                if row != [""]:
                    rows.append(row)
                row, field, start = [], "", i + 1
            else:
                field += ch
            i += 1
        self.rest = s[start:]
        return rows

    def finish(self):
        return self.feed("\n") if self.rest else []
```

Fix it, keeping the same interface. Required behaviour:
- feed(chunk: str) returns the list of rows (each a list of str) completed by this chunk. finish() ends the input and returns the last row if it was not ended by a line break, as a list with one row, or []. The rows obtained overall must be the same however the text is cut into chunks, including empty chunks.
- A row ends at "\n", "\r\n" or a lone "\r". A row is returned as soon as it has ended: a "\r" at the end of a chunk completes the row at once, and if the next character turns out to be "\n" it belongs to the same line break.
- A line with no characters at all is skipped. A line containing only "" (two quotes) is a row with one empty field, and a line containing only a comma is a row with two empty fields.
- A field is quoted only if its very first character is a double quote. Inside it, commas and line breaks are kept exactly as they are, and "" stands for one double quote. In a field that does not start with a quote, double quotes are ordinary characters: 5" pipe stays 5" pipe. Spaces are always kept.
- After the closing quote of a quoted field only a comma, a line break or the end of the input may follow. Anything else raises ValueError.
- If the input ends inside a quoted field, finish() raises ValueError.
- If the very first character of the whole input is a byte order mark ("\ufeff"), it is dropped, and a field can start right after it. Anywhere else it is an ordinary character.
- Calling feed() or finish() after finish() raises ValueError.
''')

d("D12", "Serial packet decoder that loses sync (C++)", "cpp", ["class PacketDecoder"], """
This header-only C++ class extracts packets from a noisy serial line. After line noise it swallows good packets, and sometimes it hangs waiting forever:

```cpp
#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>
class PacketDecoder {
 public:
  std::vector<std::vector<uint8_t>> feed(const uint8_t* data, size_t n) {
    std::vector<std::vector<uint8_t>> out;
    for (size_t i = 0; i < n; ++i) {
      uint8_t b = data[i];
      if (state_ == 0) {
        if (b == 0xAA) state_ = 1; else ++dropped_;
      } else if (state_ == 1) {
        len_ = (int8_t)b;
        crc_ = update(0, b);
        payload_.clear();
        state_ = 2;
      } else if (state_ == 2) {
        payload_.push_back(b);
        crc_ = update(crc_, b);
        if ((int)payload_.size() == len_) state_ = 3;
      } else {
        if (b == crc_) out.push_back(payload_); else dropped_ += payload_.size();
        state_ = 0;
      }
    }
    return out;
  }
  size_t dropped() const { return dropped_; }
 private:
  static uint8_t update(uint8_t c, uint8_t b) {
    c ^= b;
    for (int k = 0; k < 8; ++k) c = (c & 0x80) ? (c << 1) ^ 0x07 : c << 1;
    return c;
  }
  int state_ = 0, len_ = 0;
  uint8_t crc_ = 0;
  std::vector<uint8_t> payload_;
  size_t dropped_ = 0;
};
```

Fix it, keeping the same interface. Required behaviour:
- A packet is: the start byte 0xAA, a length byte L from 1 to 200, L payload bytes, and one CRC byte. The CRC is CRC-8 with polynomial 0x07, initial value 0, no reflection and no final XOR, computed over the length byte and the payload. The payload can contain any bytes, including 0xAA.
- Decoding works on the byte stream as a whole, from the first undecided byte:
  - If that byte is not 0xAA, it is dropped.
  - If it is 0xAA but the length after it is outside 1..200, or the packet is complete and its CRC is wrong, then ONLY that 0xAA byte is dropped. Decoding continues with the very next byte, so a good packet hidden inside a false one is still found.
  - If it starts a complete packet with a correct CRC, the payload is output and all bytes of the packet are used up.
  - If more bytes are needed to decide, decoding waits for the next feed().
- feed() returns the payloads of all packets that can be decided with the bytes received so far, in order. One feed() can release several packets. The result must not depend on how the stream is cut into feeds.
- dropped() is the total number of bytes dropped so far, counted as soon as each is decided. Bytes still waiting are not counted.
- feed(nullptr, 0) is allowed and returns nothing.
""")
