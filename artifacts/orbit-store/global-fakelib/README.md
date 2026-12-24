Global ShadowMountPlus fakelib + emulator libraries installed on PS5 14.00.
(Updated 2026-12-22 after Ascendshaft/Everlune testing.)

On console:
/data/shadowmount/fakelib/ (all files/dirs 0777):
- libSceAmpr.sprx             423,350 B  sha256 69e6c4d5e4f5fb83c9e01815db5861c4c75734acbf4595cafa50d4c218116d1a
  ampr_emu 0.4.2.1 release (drakmor/ampr_emu)
- libScePlayGo.sprx            18,150 B  sha256 f5fdb0ed6cc7413e6dcac79a62e0efd8cfbae04cca0bf932e7a741aed850d213
  pgo_stub 0.6 release (drakmor/pgo_stub)
- libSceAppContent.sprx        32,982 B  sha256 53e485e22970c693ab70c05bd78b8f627442ed41ca9a49692b38615046494a6b
  dlc_emu 0.3 nolog (drakmor/dlc_emu)
- libSceGameUpdate.sprx         9,126 B  sha256 1e31ddbe4809b7c5ec117e9b7e1227befe757c31d1f5f73e6c7d5a3d2d238973
- libSceNpEntitlementAccess.sprx 43,286 B sha256 3f1826f20e174ff0f7aaa8d7f3f7e386dfcca1136c9e4c0e72a49e041c0b1488

/data/shadowmount/emus/ (all 0777):
- libSceAmpr.sprx   (same 0.4.2.1 hash)
- libScePlayGo.sprx (same pgo_stub 0.6 hash)
SMP config has update_emulators=1 emulators_path=/data/shadowmount/emus:
these replace matching older files in a game's own fakelib or its cache, so
games shipping old bundled emulators get the updated ones.

Why: Ascendshaft (PPSA12408, Unity) crashed with 0xa0020318 / CE-108264-1
when no fakelib was present and the system 32 KiB libSceAmpr.sprx loaded.
global_fakelib=1 makes SMP mount /data/shadowmount/fakelib for any game
lacking its own fakelib; global_priority=game merges it under game-specific
fakelib files. dlc_emu exposes DLC entries from /app0/dlc_emu.ini when a game
provides one (empty/no entitlement otherwise).

Verified:
- Ascendshaft PPSA12408: [FAKELIB] global mounted, GAME started, no crash.
- Everlune PPSA20274: global cache mounted, GAME started pid=148, ran ~39 s
  and closed cleanly (no MDBG error); cache log showed emulator_files=2.
- Alisa PPSA14735 was previously verified with its bundled fakelib.
Limitations: game-specific backport libs (libSceAgc/AgcDriver/Psml/Acm etc.)
must come from the title's release/backport fakelib; fakelib2 is exclusive
and ignores global fakelib.
