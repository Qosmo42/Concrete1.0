# .99tape TXT metadata specification v1

A TXT companion describes one [v1 image](SPEC.md). The payload is supplied separately. A companion paired by filename uses the same directory and stem as its WAV, such as `Hello.wav` and `Hello.txt`.

## Example

The following companion corresponds to [basic.99tape](testdata/basic.99tape).

```text
99tape metadata v1
Title: Hello
Type: basic
Runtime: basic
PayloadBytes: 29
PayloadCRC32: 8805DE36
```

## Syntax

- The file is UTF-8, at most 1,048,576 bytes including line endings and any byte order mark. Writers use LF without a byte order mark. Readers also accept CRLF and one initial UTF-8 byte order mark. Bare CR and NUL are invalid. The last line ending is optional.
- The first line is exactly `99tape metadata v1`. Reject other versions.
- Each field begins at column one with its case-sensitive name, a colon, one ASCII space and the value. Additional spaces belong to the value. Quotes and backslashes are literal.
- Each following line starting with an ASCII space continues that field. Append one LF and the line after removing its first space. A line containing exactly one space adds a blank continuation. The complete value must be nonempty.
- Empty lines separate fields and have no other effect. A continuation without an immediately preceding field or continuation is invalid.
- Fields may appear in any order. Preserve the order of repeated values within each field. Only `Author`, `Language`, `Hardware`, `Compatibility` and `Extension` may repeat. Reject unknown field names, malformed lines, duplicate singletons and invalid values.
- All fields are optional except where a dependency is specified. Apply the size limits and validation rules of the [binary specification](SPEC.md) and [field registry](REGISTRY.md) to the resulting image.

## Payload identity

Writers exporting an image must include both fields. A manually authored companion may omit both. A single field without its partner is invalid.

| Field | Value |
| --- | --- |
| `PayloadBytes` | Logical length N, unsigned decimal 1–16320 without leading zeros |
| `PayloadCRC32` | CRC-32/ISO-HDLC of the first N payload bytes as eight hexadecimal digits |

Readers accept upper- or lowercase hexadecimal. The supplied payload must contain exactly N bytes or exactly N rounded up to the next multiple of 64. Any bytes beyond N must be zero. Verify the length, padding and CRC before retaining the first N bytes. Reject any mismatch. With both fields absent, retain all supplied payload bytes including trailing zeros.

## Image fields

| Field | Value |
| --- | --- |
| `Title` | Complete title. Default empty |
| `ShortTitle` | Header title override. Requires `Title`. Default is the longest complete UTF-8 prefix of the title fitting in 32 bytes |
| `Type` | `unknown`, `basic`, `machine-code`, `binary`, `text`, `graphics`, `audio`, `loader` map to binary values 0–7 respectively. Private values use decimal 128–255. Default `unknown` |
| `Runtime` | `unknown`, `basic`, `extended`, `basic-family` map to values 0–3 respectively. Default `unknown` |

## Registry fields

The names in each row follow consecutive hexadecimal record numbers. Values follow the [registry](REGISTRY.md). Each author or language gets a separate field.

| Record types | TXT names in order |
| --- | --- |
| 0002–0009 | `OriginalTitle`, `Translation`, `Author`, `Publisher`, `Year`, `Copyright`, `License`, `Language` |
| 000A–0012 | `Category`, `Description`, `Load`, `Controls`, `Players`, `Date`, `Credit`, `Host`, `Notes` |
| 0200–0203 | `Source`, `Recovery`, `Repairs`, `Verification` |
| 0300–0305 | `Collection`, `Part`, `Total`, `PartTitle`, `Parent`, `RelatedCRC` |

```text
Author: Zoë
Author: Ada
Load: OLD CS1
 RUN
```

## Compatibility and hardware

Each `Compatibility` value contains an identifier, state and evidence separated by single ASCII spaces. The [registry](REGISTRY.md#compatibility-record-0100) defines identifiers and record limits.

| Component | Tokens in order starting at 1 |
| --- | --- |
| State | `detected`, `optional`, `required`, `incompatible`, `works` |
| Evidence | `scan`, `catalog`, `documentation`, `emulator`, `hardware`, `user` |

Each `Hardware` value sets one summary bit. In bit order from 0 through 15 the permitted values are `32k`, `assembly`, `disk`, `cassette`, `speech`, `joystick`, `rs232`, `pio`, `printer`, `modem`, `sams`, `disk-controller`, `diskette`, `tipi`, `mbx`, `p-code`. Repeating a bit has no additional effect. Detailed records take precedence over that bit. A summary bit alone makes no assertion of necessity.

```text
Hardware: joystick
Compatibility: ti99-4a works hardware
Compatibility: speech optional documentation
Compatibility: 32k required user
```

## Unknown binary records

Each `Extension` value starts with four hexadecimal digits representing the numeric record type, most significant digit first. For a nonempty value append one ASCII space and two hexadecimal digits per byte in original order. For an empty value include only the type. Only unassigned or private record types are permitted.

```text
Extension: 8000 00FF41
Extension: 8001
```

The companion preserves logical values. Encoding an image again may change the ordering of different record types and the resulting header checksum.

## Test vectors

- [basic.txt](testdata/basic.txt) pairs with [basic.99tape](testdata/basic.99tape).
- [metadata.txt](testdata/metadata.txt) pairs with [metadata.99tape](testdata/metadata.99tape).
