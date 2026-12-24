# Beta 2 — modal backdrop consistency

Steam's Switch to Desktop option opens a native timed dialog after the
Power context menu closes. Other confirmations use the same active native
modal overlay. Beta 1 only cleared the backdrop for the marked Power
menu, so other prompts reverted to Steam's dark scrim.

Beta 2 uses the same dim and configurable blur for native Gaming Mode
context menus and active modal overlays. The native positioning layers
are transparent; dialog cards keep the frosted material. When a context
menu supplies its own scrim, the parent backdrop is cleared to avoid
double dimming. Inactive Power entries cannot suppress the next prompt's
backdrop. Full-page Settings, unrecognized/security screens, actual
fade-to-black and suspend transitions retain their original backgrounds.

No changes to native navigation, actions, timers, other theme surfaces,
preferences or the settings schema.

## Verification

37 frontend tests and 3 backend tests passed, with 122 verified fallback
selectors. The local Chromium fixture checked 336 combinations: eight
modal and exclusion states, all seven palettes, normal and reduced effects,
and three viewport sizes (1920×1080, 1280×800 and 960×540). It also checked
that disabling the theme restored the native backdrop.

To repeat the optional local visual checks using the matching extracted
Steam CSS (not included in this repository), install Python Playwright and
Chromium and run:

```bash
node --import tsx scripts/beta2-modal-preview.ts CLIENT_DIR OUTPUT_DIR
python3 scripts/check-modal-preview.py OUTPUT_DIR --chromium /path/to/chromium
```

These are rendered fixtures using the matching client styles, not a live
Steam session. Check live modal transitions on the device before release.
