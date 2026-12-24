# stock/ (AVATTO TRV06)

Put the 64 KB flash dump of **your own** AVATTO TRV06 head here as `trv06_dump.bin` (the flashing tool saves
one in `sea802_backups/` on every read). It is needed only to build the patch and to run the emulator tests;
flashing with `tools/sea802_tool.py` does not need it. Dumps are never committed (`.gitignore`).

Umieść tu zrzut 64 KB flasha **własnej** głowicy AVATTO TRV06 jako `trv06_dump.bin` (narzędzie zapisuje go przy każdym
odczycie w `sea802_backups/`). Potrzebny tylko do budowania łatki i testów w emulatorze, do wgrywania narzędziem nie.

TRV06: the dump also holds the per-chip signature at 0xF000 (AES of the MCU UID). It is valid only for the chip it
came from: never flash a full image from one TRV06 onto another. / Zrzut TRV06 zawiera podpis układu pod 0xF000 i pasuje
tylko do tego egzemplarza: nigdy nie wgrywaj pełnego obrazu z jednej głowicy na drugą.
