# .99tape v1 field registry

All type numbers below are hexadecimal. All records are optional and may occur at most once unless marked repeatable. Text values are nonempty UTF-8 with no terminator. LF is the only permitted Unicode control character. Titles and authors exclude LF as well.

## Descriptive records

| Type | Field | Encoding |
| --- | --- | --- |
| 0001 | Complete title | [Title rules](SPEC.md#titles) |
| 0002 | Original title | Text |
| 0003 | Translated title | Text |
| 0004 | Author | One name per record, repeatable |
| 0005 | Publisher | Text |
| 0006 | Publication year | Four ASCII digits |
| 0007 | Copyright | Text |
| 0008 | License | Text, preferably an [SPDX identifier](https://spdx.org/licenses/) |
| 0009 | Language | One well-formed [BCP 47 tag](https://www.rfc-editor.org/rfc/rfc5646.html#section-2.1) per record, repeatable |
| 000A | Category | Text |
| 000B | Description | Text |
| 000C | Instructions | Text |
| 000D | Controls | Text |
| 000E | Player range | ASCII `min-max`, 1 ≤ min ≤ max ≤ 255 |
| 000F | Publication date | Gregorian date in ASCII `YYYY-MM-DD`. Year must agree with 0006 if present |
| 0010 | Additional credits | Text |
| 0011 | Host program or loader | Text |
| 0012 | Notes | Text |

Player and part numbers are unsigned ASCII decimal without leading zeros. A single player is `1-1`.

## Compatibility record 0100

Repeatable up to 128 times. Value length is 3–65 bytes. Offsets are relative to the start of the value.

| Offset | Length | Field | Allowed values |
| ---: | ---: | --- | --- |
| 0 | 1 | State | 1 detected, 2 optional, 3 required, 4 incompatible, 5 works with |
| 1 | 1 | Evidence | 1 code scan, 2 catalog, 3 documentation, 4 emulator test, 5 hardware test, 6 user note |
| 2 | L − 2 | Identifier | ASCII matching `[a-z0-9][a-z0-9./-]{0,62}` in full |

Multiple observations may share an identifier. Preserve each observation. Unknown identifiers matching the syntax are valid. The prefix `x-` is reserved for private use.

### Hardware summary

Bit 0 is the least significant bit. If any records for a given bit exist, they take precedence over the stored bit. Set that bit if any of those records has state 1, 2, 3 or 5. Clear it if all have state 4. With no records for the bit, 1 indicates a reference and 0 means unknown. A set bit alone does not imply a requirement.

| Bit | Capability | Identifiers |
| ---: | --- | --- |
| 0 | 32K expansion | 32k |
| 1 | Assembly support | assembly |
| 2 | DSK file service | disk |
| 3 | Cassette I/O | cassette, cs2 |
| 4 | Speech synthesizer | speech |
| 5 | Joystick | joystick, joystick/1, joystick/2 |
| 6 | Serial | rs232, rs232/1, rs232/2, rs232/3, rs232/4 |
| 7 | Parallel | pio, pio/1, pio/2 |
| 8 | Printer | printer, tp (TI thermal printer) |
| 9 | Modem or acoustic coupler | modem, coupler |
| 10 | SAMS | sams |
| 11 | Disk controller | disk-controller, ti-fdc, corcomp-fdc, myarc-fdc |
| 12 | Companion diskette | diskette |
| 13 | TIPI | tipi |
| 14 | MBX | mbx |
| 15 | P-Code card | p-code |

### Identifiers without a summary bit

| Group | Identifiers |
| --- | --- |
| Console | ti99-4, ti99-4a, rom-2.2, qi |
| Video | ntsc, pal, tms9918, tms9918a, f18a |
| Memory | stock (unexpanded memory of the specified console) |
| Software and cartridges | basic (TI BASIC), extended (TI Extended BASIC), editor-assembler, mini-memory, speech-editor, te2 (Terminal Emulator II), logo, logo-ii, pascal, custom-loader |
| Storage | hard-disk, ramdisk |
| Input | keyboard |

## Preservation and recovery

| Type | Field | Encoding |
| --- | --- | --- |
| 0200 | Source | Text or URI |
| 0201 | Recovery details | Text |
| 0202 | Repairs | Text |
| 0203 | Test results and configuration | Text |

## Relationships and collections

| Type | Field | Encoding |
| --- | --- | --- |
| 0300 | Collection identifier | Text |
| 0301 | Part number | 1–65,535 |
| 0302 | Total parts | 1–65,535 |
| 0303 | Part title | Text |
| 0304 | Parent program | Text |
| 0305 | Related payload CRC-32 | Eight ASCII hexadecimal digits |

When both are present, the part number must not exceed the total. The related CRC covers only the referenced payload.
