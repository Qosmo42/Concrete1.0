# Motion F5m scanner interface — engineering notes

## Verified on Sandra (20 December 2026)

- Tablet: Motion F5m, Lubuntu, X11.
- Embedded controller identified as ACPI MCO0107:00, I/O resources 0x68 and
  0x6c. The Linux ACPI device had no bound platform driver.
- Scanner identified from product response as Intermec ED30/EA11, firmware
  identifier text BF3_220_ (0x68 following the 18-byte string is a packet flag).
- UART: COM3 in Windows WedgeLite configuration; /dev/ttyS2, 0x3e8 IRQ7 in
  Linux. 57600 baud, raw 8-bit serial settings as implemented.
- Scanner button: X11 XF86Launch5, keycode 192.
- Secure Boot lockdown prevented access to /dev/port; the actual tests used
  lockdown none. No raw writes to normal ACPI EC ports 0x62/0x66.

## Controller commands

Command/status port 0x6c; data port 0x68. Check status bit 0x02 clear before
each write (bounded 1-second wait); refuse an initially pending response
(status bit 0x01). The proven power sequence is:

| Operation | Write 0x6c | Write 0x68 |
|---|---|---|
| Scanner on | 0x45 | 0x62 |
| Scanner off | 0x45 | 0x63 |

Allow one second after power-on. Always attempt power-off after use.
A previous controller query (0x54 to command, 0x5d to data) returned 0xf1;
its full semantics remain unverified and it is not used in the utility.

## ISCP packet format (observed subset)

Wire delimiter 0x02 (start) and 0x03 (end). Within the body escape 0x02,
0x03, 0x10 as 0x10 followed by 0x42, 0x43, 0x50 respectively.
Long body: identifier, type, payload, flags, big-endian 16-bit checksum.
For each byte before the checksum, update a=(a+byte) mod 65536,
b=(b+a) mod 65536, initialized to zero; checksum is b.
Short ACK body: identifier, 0x06, 0x00 (no checksum). Do not ACK an ACK.
For a valid long packet send an escaped short ACK with its identifier.

Captured host wire packets:

    Product query: 02 00 43 30 c0 68 10 43 84 03
    Start decode:  02 00 42 20 40 01 68 10 42 f4 03
    Stop decode:   02 01 42 20 40 00 61 10 42 f1 03

Captured decoded scanner bodies (delimiters/escapes removed):

    ACK:         00 06 00
    Start event: 00 61 20 21 68 02 8e
    Response:    00 51 00 61 01 54
    EAN-13 data: 00 60 00 0d 35 30 30 30 33 39 34 32 30 33 38 32 32 62 1c 21
    Stop event:  00 61 20 22 63 02 8b

The event interpretations are inferred from timing, not an authoritative
protocol specification. Data type 0x60 contains a two-byte big-endian length
and the decoded payload; confirmed on both EAN-13 and QR captures.
Example EAN-13: 5000394203822. QR packet length 0x005b (91 bytes) and payload
was a Plytix product URL. QR decoding was already enabled; there was no
need for EasySet or a persistent configuration change.

## Evidence and limitations

Original working utility was installed on Sandra by shell script.
The user demonstrated raw QR output and keyboard wedge output for
5010038593370 and the product QR URL; the audible completion sound was
confirmed. Tests in the recovery archive replay the captured bytes without
touching hardware. The packaged revision has not yet been physically tested.
This is a fixed-function userspace helper rather than a Linux kernel driver.
No C5m or other hardware compatibility has been established.
