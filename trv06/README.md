# AVATTO TRV06 patch (ZT5 + HC32L130F8UA, `_TZE200_hvaxb2tc`)

Sources of the TRV06 adapter: `src/` (adapter, stock addresses, linker script), `patch_t6.py` (builds the image from
your dump), `sim/` (emulator and tests). Overview: [../README.md](../README.md).
Detailed notes (Polish): [../docs/pl/trv06.md](../docs/pl/trv06.md), stock analysis: [../docs/pl/trv06-stock.md](../docs/pl/trv06-stock.md).

Build: put your dump in `stock/trv06_dump.bin`, then `make` (or `make tool` to embed the patch into `tools/sea802_tool.py`).
Flash only the code region (`build/trv06_code.bin`, 0x0000–0x7DFF): 0xF000 holds the per-chip signature.
