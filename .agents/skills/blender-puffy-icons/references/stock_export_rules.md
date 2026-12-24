# Commercial & Microstock Export Rules (4K Alpha, Optional CSV)

This reference documents the broadcast/commercial master output standards enforced by `qc_check.py`
and the optional bulk-upload metadata CSV (`export_csv.py`) compatible with major stock platforms
(including Adobe Stock, Pond5, Motion Array, etc.).

## Technical Master Spec (enforced by `qc_check.py`)
- QuickTime `.mov`, Apple ProRes 4444 with straight alpha (`ffprobe` reports `yuva444p12le`).
- `3840×2160` (4K UHD), `30 fps`, `7.2 s` seamless loop (fits standard 5–60 s motion clip ranges), `< 3.9 GB`, no audio.
- Clean alpha (zero dark/white fringe halos on light or dark backgrounds), seamless loop continuity, icon framed inside a 15 % safe margin.
- Clean shading with zero sampling noise (EEVEE) and 16-bit PNG intermediate frames to prevent banding.

## Originality & Commercial Compliance
- **100 % original procedural 3D**: generated mathematically in Blender (`bpy`), not from generative AI pixel/video models and not remixed from CC0/public-domain asset packs.
- **No trademarks**: keep shapes generic — no brand logos, copyrighted characters, or proprietary OS/app marks; no trademarked names in keywords.
- **Distinct portfolio**: one hero camera angle (`iso34`) and one signature colorway per concept avoids "similar content" flags on stock marketplaces and keeps UI packs clean.

## Optional Metadata CSV (`exports/adobe_stock_metadata.csv`)
Columns: `Filename,Title,Keywords,Category,Releases`.
- **Title**: natural English sentence, 70 characters or fewer (not a stuffed keyword list).
- **Keywords**: 25–35 descriptive terms, most relevant first, comma-separated.
- **Releases**: empty (no identifiable people or private property).
- **Category**: numeric code (standard Adobe Stock taxonomy):

| # | Category | # | Category |
|---|---|---|---|
| 1 | Animals | 12 | Lifestyle |
| 2 | Buildings and Architecture | 13 | People |
| 3 | Business | 14 | Plants and Flowers |
| 4 | Drinks | 15 | Culture and Religion |
| 5 | The Environment | 16 | Science |
| 6 | States of Mind | 17 | Social Issues |
| 7 | Food | 18 | Sports |
| 8 | Graphic Resources | 19 | Technology |
| 9 | Hobbies and Leisure | 20 | Transport |
| 10 | Industry | 21 | Travel |
| 11 | Landscapes | | |

Typical mappings: tech/UI/gadgets -> `19`; finance/business/e-commerce -> `3`; gaming/hobbies -> `9`; generic graphic elements -> `8`.
