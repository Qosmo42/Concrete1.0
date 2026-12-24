# Deciplain brand

The product is **Deciplain**. Luna (Communication & Handoff Bridge) and Sol (Principal Intelligence) are the two roles inside it.

![Brand sheet](deciplain-brand-sheet.png)

## The mark
A straight line (discipline), Luna's crescent that closes it into a **D**, and Sol in the counter.
In the wordmark, the dots of the two *i*s are Luna, then Sol — the order a handoff goes.

## Files
| Folder | Contents |
|---|---|
| `svg/` | Master vectors: `deciplain-logo-*` (mark + name), `deciplain-mark-*`, `deciplain-wordmark-*`, `deciplain-app-icon`, `deciplain-favicon`. Variants: `on-dark`, `on-light`, `mono-white`, `mono-black`. |
| `png/` | Transparent exports: logo and mark, `app-icon/` 16 to 1024 px, `favicon/`. |
| `favicon.ico` | 16 / 32 / 48 px. |
| `source/` | `build_brand.py` (single geometry for everything), `brand_sheet.py`, `ttf_outline.py`. |

## Colour (use sparingly)
Night `#0D0F15` · Ink `#EEF0F6` · Sol `#F2DDB4 → #CB9658` · Luna `#E7EAF8 → #9AA3D2`.
Colour is for the logo and for meaning. Do not add glows, outlines or extra gradients.

## Use
Clear space: twice the stem width on every side. Smallest sizes: mark 16 px, full logo 18 px tall.
Do not recolour the sun, stretch the logo or add effects. On busy backgrounds use a one-colour version.

## Rebuild
```
python3 brand/source/build_brand.py     # SVG, PNG, favicon + frontend/src/components/brandPaths.ts
python3 brand/source/brand_sheet.py     # deciplain-brand-sheet.png
convert brand/png/favicon/favicon-16.png brand/png/favicon/favicon-32.png brand/png/favicon/favicon-48.png brand/favicon.ico
```
Needs Python 3, `google-chrome` (PNG export) and the Noto Sans Display font. `brandPaths.ts` is generated; the app imports it so the logo cannot drift from these files.

## What the rename did not touch (on purpose)
Internal identifiers keep their old names so nothing breaks: the browser device-identity store (`luna_sol_device_identity_v2`) and its signing labels, saved preferences, the state folder `~/.local/state/system_orchestrator`, the KDE Wallet entry labels, API paths, test IDs, the launcher file name `luna-sol-orchestrator.desktop`, and the prompt text sent to the AI provider.
