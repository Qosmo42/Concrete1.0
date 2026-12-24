# .99tape file format v1

## Binary layout

Offsets are zero-based. Lengths are in bytes. All multi-byte integers are unsigned little-endian. Fields are contiguous. The file length must equal `H + N`, from 65 through 81,855 bytes. Length arithmetic must accommodate that maximum.

| Offset | Length | Field | Value |
| ---: | ---: | --- | --- |
| 0 | 4 | Signature | ASCII `99TP` (hex `39 39 54 50`) |
| 4 | 1 | Version | 1 |
| 5 | 1 | Flags | 0 |
| 6 | 2 | Header length `H` | 64–65,535 |
| 8 | 4 | Payload length `N` | 1–16,320 |
| 12 | 4 | Payload CRC-32 | Bytes `[H, H + N)` |
| 16 | 32 | Short title | UTF-8, right-padded with zero bytes |
| 48 | 1 | Runtime | 0 unknown, 1 TI BASIC, 2 Extended BASIC, 3 unspecified BASIC dialect |
| 49 | 1 | Payload type | See below |
| 50 | 2 | Hardware summary | [16-bit mask](REGISTRY.md#hardware-summary) |
| 52 | 8 | Reserved | All zero |
| 60 | 4 | Header CRC-32 | Bytes `[0, 60)` followed by `[64, H)` |
| 64 | H − 64 | Extension | Zero or more records |
| H | N | Payload | Exact logical file bytes |

Both CRCs use CRC-32/ISO-HDLC (IEEE). The check value for ASCII `123456789` is `0xCBF43926`. Range ends are exclusive. Both stored CRCs must match. Unsupported version numbers, reserved values, invalid lengths, invalid field encodings and trailing bytes invalidate the file.

## Payload

The payload contains the data bytes of exactly one logical cassette file in their original order. Exclude leaders, synchronization bytes, block counts, redundant record copies, record checksums and outer file wrappers.

If the logical length is known, store exactly that many bytes. If only whole records are available, concatenate all 64 data bytes of each record, including the final record. Preserve all trailing zeros. No additional alignment or padding applies.

| Value | Payload type |
| ---: | --- |
| 0 | Unknown |
| 1 | Tokenized BASIC program |
| 2 | Machine code |
| 3 | Binary data |
| 4 | Text data |
| 5 | Graphics data |
| 6 | Audio or speech data |
| 7 | Custom loader |
| 8–127 | Reserved |
| 128–255 | Private use |

Runtime and payload type are independent. Neither field changes the payload encoding.

## Titles

The short title is independently valid UTF-8 of 0–32 bytes. Only trailing zero padding is permitted. A full 32-byte title has no terminator. Record type 1, when present, contains the complete title in 1–1,024 UTF-8 bytes and requires a nonempty short title. Without this record the short title is the complete title. Both titles exclude Unicode control characters (category `Cc`).

## Extension records

Each record occupies exactly `4 + L` bytes. Records fill `[64, H)` with no padding or terminator. The maximum combined length is 65,471 bytes. Record offsets are relative to each record.

| Offset | Length | Field |
| ---: | ---: | --- |
| 0 | 2 | Type |
| 2 | 2 | Value length `L` |
| 4 | L | Value |

| Type range | Allocation |
| --- | --- |
| 0x0000 | Invalid |
| 0x0001–0x00FF | Descriptive metadata |
| 0x0100–0x01FF | Compatibility |
| 0x0200–0x02FF | Preservation and recovery |
| 0x0300–0x03FF | Relationships and collections |
| 0x0400–0x7FFF | Future standard records |
| 0x8000–0xFFFE | Private extensions |
| 0xFFFF | Invalid |

The [field registry](REGISTRY.md) defines assigned types, permitted values and multiplicity. Record order carries no precedence. Unassigned and private types may repeat, including with zero-length values. Skip unknown records by length and preserve each type and value when rewriting. Duplicate singleton records and any record extending beyond `H` are invalid.

## Test vectors

All CRCs are hexadecimal. Whole-file CRCs are external checks on the test vectors.

| File | H | N | Header CRC | Payload CRC | File CRC |
| --- | ---: | ---: | --- | --- | --- |
| [minimal.99tape](testdata/minimal.99tape) | 64 | 1 | `013F0DAF` | `D202EF8D` | `C622F71D` |
| [basic.99tape](testdata/basic.99tape) | 64 | 29 | `B394F992` | `8805DE36` | `F92D219D` |
| [binary.99tape](testdata/binary.99tape) | 64 | 258 | `592DDA99` | `A1C5DEC4` | `B74658AE` |
| [metadata.99tape](testdata/metadata.99tape) | 173 | 4 | `1E122744` | `D358432C` | `12DAF201` |
| [unicode.99tape](testdata/unicode.99tape) | 112 | 3 | `5D49FB82` | `A3830348` | `129FB990` |
| [maximum.99tape](testdata/maximum.99tape) | 65535 | 16320 | `12FB75D9` | `5BF32337` | `EA5EEC94` |
| [unknown-extension.99tape](testdata/unknown-extension.99tape) | 74 | 1 | `4FED1939` | `FF000000` | `CA45DE93` |

[Invalid vectors](testdata/invalid/) cover version, checksum, duplicate singleton, truncation, forbidden type and UTF-8 errors.
