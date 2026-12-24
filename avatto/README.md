# AVATTO N-TRV16 patch (ZT3L + HC32L136, `_TZE204_vjpaih9f`)

Sources of the N-TRV16 adapter: `src/` (adapter, stock addresses, linker script), `patch_av.py` (builds the image from
your dump), `sim/` (emulator and tests). Overview: [../README.md](../README.md).
Detailed notes (Polish): [../docs/pl/n-trv16.md](../docs/pl/n-trv16.md), stock analysis: [../docs/pl/n-trv16-stock.md](../docs/pl/n-trv16-stock.md).

Build: put your dump in `stock/avatto_dump.bin`, then `make` (or `make tool` to embed the patch into `tools/sea802_tool.py`).
