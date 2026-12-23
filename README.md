# MapForce Mapping Project: 12 User-Defined Functions

![Verify transformations](https://github.com/ahsantanveer64/mapforce-mapping-project/actions/workflows/verify.yml/badge.svg)

An XML to XML mapping in **Altova MapForce** that applies 12 different transformations to one input file. Each transformation is its own **user-defined function (UDF)**: string handling, aggregation, date formatting, regex filtering, sorting and recursion. The output is checked automatically against the expected result on every push.

Built as a take-home assessment for an EDI mapping role, in MapForce Enterprise 2026 r2.

![Mapping overview](docs/images/mapping-overview.png)

*Main mapping: the input file on the left, one user-defined function per transformation in the middle, all results merged into one output file on the right.*

## Transformations

| # | Function | Input | Output | MapForce approach |
|---|---|---|---|---|
| 0 | SubString | `ABCDEFGHIJKLM` | `BCDEFG` | `substring(Value, 2, 6)` (example given with the task) |
| 1 | CountValues | 3 values | `3` | `count()` on the filtered values |
| 2 | Splitting | `Only one word per value.` | 5 values | `tokenize(Value, " ")` |
| 3 | CountAllUppercaseCharacters | `5 Sheep are more than 4 sheep.` | `1` | `tokenize-regexp(Value, "[^A-Z]+")`, `string-length()` per chunk, `sum()` |
| 4 | DuplicateEntry | 1 entry | 2 identical entries | `replicate-item(Entry, 2)`, non-inlined UDF |
| 5 | FormatDate | `20.07.2023` | `07/20/2023` | 3 × `substring()` + `concat()` |
| 6 | Sum | 4 entries: 3, 6, 2, 9 | 1 entry: `20` | `sum()`, key from a constant |
| 7 | RemoveLeadingZeros | `0000.010` | `0.010` | split at ".", integer part through `number()`, decimal part kept as text |
| 8 | Pattern | 5 codes | `B43252`, `C1244` | two chained filters, `match-pattern(".*[0-9]{4,}.*")` |
| 9 | SortNumericValues | `14, 6, 3, 532, 99, 4, 6` | `3, 4, 6, 6, 14, 99, 532` | Sort component with numeric key |
| 10 | Endboss_Test_1 | `(3)` | `(((1)(1))((1)(1)))` | recursive UDF `Expand(n)` + `ProcessChar(c)` per character |
| 11 | Endboss_Test_2 | `((4)(2))` | nested expansion | same functions, different key |

All 12 outputs match `OutputFile/Expected_Output_Entries.xml` exactly.

**[Function wiring](docs/function-wiring.md):** the complete wiring of every function, drawn from `Mapping.mfd`: all components, ports and connections.

The full reasoning for each function, including wrong turns and how they were found, is in **[docs/approach-notes.md](docs/approach-notes.md)**. The same notes sit as comments next to each function inside the mapping.

## Repository structure

```
Mapping/Mapping.mfd                     MapForce mapping with all 12 UDFs and comments
InputFile/Input_Entries.xml             input data
OutputFile/Expected_Output_Entries.xml  expected result
Schemas/Entries/Entries.xsd             XML schema for input and output
python_reference/transform.py           Python reference: one function per MapForce UDF
python_reference/test_transform.py      unit tests, including edge cases
docs/approach-notes.md                  how each function was built
docs/function-wiring.md                 wiring of every function, drawn from the .mfd
docs/wiring-diagrams/                   the wiring drawings (SVG)
tools/render_mfd.py                     script that draws the wiring from Mapping.mfd
docs/edi-fundamentals.md                XSD, EDIFACT ORDERS, invoice content, reading function chains
.github/workflows/verify.yml            runs the tests and the output check on every push
```

## How to run

**MapForce:** open `Mapping/Mapping.mfd` and click **Output**. The relative paths to input, output and schema are already set.

To check the result without MapForce, see [Automated verification](#automated-verification) below.

## Techniques used

- Gating each function with a key filter, so data from other entries never leaks into the output
- Regex functions (`tokenize-regexp`, `match-pattern`) instead of hand-written character lists
- Aggregation across entries (`count`, `sum`) and creating entries from constants
- Non-inlined and recursive user-defined functions
- The Sort component with a numeric key
- Testing each function in isolation with hardcoded inputs before wiring it into the full mapping

## Known limitations and what I would change

Reviewing the mapping afterwards, three functions solve the given data correctly but are narrower than they should be:

| Function | Limitation in the MapForce version | Better approach |
|---|---|---|
| RemoveLeadingZeros | The gate uses an exact key match, while the task asked for every key **starting with** "RemoveLeadingZeros". A value without a decimal point (`00042`) would fail. | Gate with `starts-with()`, and handle values with and without a decimal point |
| Endboss | `ProcessChar` works one character at a time, so `(12)` would be read as 1 and 2. | Tokenize on digit runs (`[0-9]+`) instead of single characters |
| SortNumericValues | Uses the built-in Sort component. A recursive sort was built first but crashed MapForce three times, so the stable built-in option was chosen. | Fine for production. A recursive version would only be worth it to show recursion |
| FormatDate | Three substrings and a concat work, but depend on the exact input layout. | `parse-date()` and `format-date()` with explicit patterns |

The Python reference (see Automated verification) already includes the first two fixes, so it handles `00042` and `(12)` correctly.

## Automated verification

The mapping is the main work. To make the result checkable by anyone without a MapForce licence, a small Python script applies the same rules and compares its output with the expected file. It doubles as a regression test.

```bash
python python_reference/transform.py      # full mapping, compared with the expected output
python -m pytest python_reference         # unit tests
```

`transform.py` mirrors the MapForce mapping: one function per user-defined function, and a routing table (`RULES`) that sends each key to its function, like the key filter at the start of each UDF. It writes `OutputFile/Python_Output_Entries.xml` and prints OK or FAIL per entry, with exit code 0 when all entries match.

`test_transform.py` has 28 tests: each transformation on the task data, plus edge cases the input file does not contain, such as `00042`, `(12)`, an invalid date (`31.02.2023`), German umlauts in the uppercase count, and duplicate values in the sort. GitHub Actions runs both on every push.

## Related

- [EDI fundamentals](docs/edi-fundamentals.md): Party XSD, EDIFACT ORDERS D.96A in readable form, invoice content, reading MapForce function chains

## Author

Muhammad Ahsan Tanveer · [LinkedIn](https://www.linkedin.com/in/ahsan-tanveer) · [German learning platform](https://ahsantanveer.vercel.app/)
