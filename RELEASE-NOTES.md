# ZOE MotionScan v0.1 — experimental pre-release

By Iain Williams, Zenith Obsolete Engineering (ZOE).
License: MIT.

- Native userspace power control and ISCP communication for the scanner in a
  Motion F5m tablet.
- EAN-13 and QR reading, X11 keyboard wedge and audible feedback were
  demonstrated on the original manually installed implementation.
- Debian build 0.1-2 includes the MIT notice, a hardware identity check,
  group-restricted helper permissions, source and protocol notes.
- Eight offline protocol tests pass, including captured EAN-13 and QR data.
- The packaged version itself has not yet been installed on a physical tablet.
  Treat this as a pre-release pending that test.
- This is **not** a kernel module. Linux kernel lockdown denies the raw I/O
  access it needs; do not disable security protections without understanding
  the trade-off. The package does not change security or firmware settings.
- Intended for verified F5m hardware only. No C5m or other model support claimed.
- No proprietary Windows code or firmware is distributed.

Follow README.md for setup and recovery; see PROTOCOL.md for engineering
details.
