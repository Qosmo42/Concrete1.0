# RE5 Mercenaries Suite v1.0 (Source Code)

Source code for **RE5 Mercenaries Suite**, a pair of standalone 32-bit x86 DirectX 9 plugins for **Resident Evil 5 Gold Edition** (Steam PC, `re5dx9.exe` v1.0.0.129, PE timestamp `0x63E9CE00`).

- Nexus Mods page: https://www.nexusmods.com/residentevil5goldedition/mods/1338
- License: MIT (see `LICENSE`)

## Repository Contents

| File | Description |
|---|---|
| `mercs_counter.c` | Source for `MercsKillCounter.dll` — compact 2-line DX9 Mercenaries HUD trainer (kill/remaining counter, boss spawn tracker, spawn zone alerts & 3D markers, time bonus / combo time trackers, melee %, projected score, combo decay bar, live INI reload, EN/PL toggle). |
| `mercs_loadout.c` | Source for `MercsLoadout.dll` — in-game Mercenaries loadout selector mini-menu triggered after character/costume confirmation (8 persistent 9-slot custom presets, visual 3x3 grid and 3x4 icon picker, live `F7` HUD options menu, EN/PL toggle). |
| `extract_icons.py` | Local asset helper that extracts 63 64x64 BGRA UI icons from the user's own copy of Resident Evil 5 into `plugins\MercsLoadout_icons.bin` (raw pixel data, not executable code). |
| `build.bat` | One-step Windows build script using Zig. |
| `LICENSE` | MIT License. |

No compiled binaries (`.dll`), no third-party plugin loaders (`dinput8.dll`), and no extracted game assets (`MercsLoadout_icons.bin`) are stored in this repository.

## Reproducible Build Instructions

### Option 1: Zig 0.13.0 (Recommended — matches release binaries)

Install **Zig 0.13.0** and run `build.bat`, or run these two commands directly:

```bat
zig cc -target x86-windows-gnu -O2 -Wall -Wextra -shared -o MercsKillCounter.dll mercs_counter.c -lgdi32 -luser32 -lm
zig cc -target x86-windows-gnu -O2 -Wall -Wextra -shared -o MercsLoadout.dll mercs_loadout.c -lgdi32 -luser32 -lm
```

Both DLLs link only against standard Windows/UCRT libraries (`gdi32`, `user32`, `kernel32`, `msvcrt`/`ucrt`).

### Option 2: MinGW-w64 (32-bit x86)

```bat
i686-w64-mingw32-gcc -O2 -Wall -Wextra -shared -o MercsKillCounter.dll mercs_counter.c -lgdi32 -luser32 -lm
i686-w64-mingw32-gcc -O2 -Wall -Wextra -shared -o MercsLoadout.dll mercs_loadout.c -lgdi32 -luser32 -lm
```

### Generating `MercsLoadout_icons.bin` (Optional, Local Only)

Requires Python 3 and Pillow (`pip install pillow`):

1. Update `RE5_ROOT` in `extract_icons.py` to match your Resident Evil 5 installation directory.
2. Run:
   ```bat
   python extract_icons.py
   ```
This reads `nativePC_MT\id\jpn\cockpit\cp05_ps4_QOL_NOMIP_BM.tex` (if present) or falls back to `nativePC_MT\Image\Archive\ShopResource.arc` (`cp05_360_NOMIP_BM`) and writes `plugins\MercsLoadout_icons.bin` (`MLIC` header + 63 `uint32` item IDs + 63 uncompressed 64x64 BGRA textures = 1,032,460 bytes).

## Technical & Security Summary (for Reviewers)

- **Plain C source, no obfuscation, no packers, no self-modifying/encrypted payloads.**
- **No networking**: zero WinSock, WinHTTP, WinINet, or socket calls.
- **No registry access**, no persistence outside the game's `plugins\` folder, and no modification of game `.exe` or `.arc` files on disk.
- **Config files**: plugins read/write plain INI files in `plugins\` (`MercsKillCounter.ini`, `MercsLoadout_presets.ini`).
- **Why `VirtualProtect` / `VirtualAlloc` are used** (standard in-process game modding hooks):
  - **`MercsKillCounter.dll`**: Read-only inspection of RE5 game singletons (`sBioMain`, `sUnit`, `sEnemy`, `sPlayer`, `sScenario`, `sBioCamera`) plus Direct3D 9 device vtable hooks (`Reset` vtbl[16] / `Present` vtbl[17] on `[[0x012345D4]+0x34]`) to draw the HUD overlay.
  - **`MercsLoadout.dll`**: Direct3D 9 device vtable hooks (`Reset` / `Present`) for the in-game menu overlay, plus 3 targeted in-process hooks for Mercenaries loadout selection:
    - `0x00FA9D1C` (`uIdStartUp22::move` vtable slot) — opens the loadout menu after character/costume selection.
    - `0x00A42C96` — reads the stock character loadout preview.
    - `0x00C93015` — applies the selected custom loadout before stage load.
- **Input handling**: uses `GetModuleHandleA("xinput1_3.dll")` (never calls `LoadLibraryA` on XInput) and polls only explicit menu navigation keys when the menu is open.
- **Third-party loader**: This release package (`RE5_Mercenaries_Suite_v1.0_NexusMods.zip`) intentionally excludes `dinput8.dll` (RE5 Plugin Loader by LuBuCake). Users install their own RE5 plugin loader / MT Framework Extender separately.

## Release Checksums (v1.0 — SHA-256)

These checksums match the files inside `RE5_Mercenaries_Suite_v1.0_NexusMods.zip`:

| File | Size (bytes) | SHA-256 |
|---|---:|---|
| `RE5_Mercenaries_Suite_v1.0_NexusMods.zip` | 542,162 | `F6CC9BF47BFD3B06C7027ABA94C0757A01CAA5091BC0B419876141196A45D7BF` |
| `plugins/MercsKillCounter.dll` | 241,152 | `8C2E8E9840A4CFB7A3499CE768312535D29FA19E460F1024EC8100D10F1A8BF7` |
| `plugins/MercsLoadout.dll` | 258,048 | `7B922F582F2471A5806D4391D636A905C41BDADC71E0F2BC9DACB1E94914DCB4` |
| `plugins/MercsLoadout_icons.bin` | 1,032,460 | `93A56C69D1FA606A4028E4AD487481F107A59513C20840FE9994D4A1FBF7BEE7` |
