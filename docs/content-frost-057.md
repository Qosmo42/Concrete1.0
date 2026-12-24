# Content frost — 0.5.7 (local test only)

The user's no-backdrops test eliminated the perceived slowdown. The subsequent
closed-scrim and overlay-only tests did not. The latter still used live
backdrop sampling. The latest visible-scrims report recorded a roughly 1.1 s
slow frame at the return from game details. This is evidence of the performance
problem, not proof of a GPU-resource leak.

Content frost keeps the same no-backdrop CSS transformation already tested
on the user's device, plus a single direct CSS filter on Steam's native
`#Main` page content during recognized side menus, context menus or
confirmation dialogs. It uses the existing blur and saturation settings.
It does not capture or duplicate artwork or intercept navigation. It does not
blur actual running games, separate BrowserViews, or settings pages. It does
not retain an idle filter. The guard excludes nested overlays and requires
resolved native page/container roles. Unknown structures fall back to tint.
The normal theme and defaults are unchanged.

This is inspired by the distinction between filtering a source and sampling
its backdrop. Other Steam themes such as Kitsune Midnight Glass use a single
page scrim and translucent panels rather than redundant dialog-card blur;
that is a useful design precedent, not a benchmark. Sources:

- https://github.com/K1tsune12/decky-kitsune-midnight-glass-theme/blob/main/shared.css
- https://web.dev/articles/backdrop-filter
- https://drafts.fxtf.org/filter-effects-2/

## Test

Advanced and compatibility → Diagnostic mode → Content frost (no backdrop
filters). Open and close Steam, QAM, game context and confirmation menus.
Confirm their text stays sharp; compare their artwork to Normal. Then repeat
Home/game-details navigation, including after streaming, over an extended
session. Save the compatibility report while the mode is still selected.

The persistent header/footer and dock will no longer sample their backdrop;
they keep their material and may look slightly different. Direct page blur
may alter edge treatment, and GPU performance is not guaranteed. No physical
Steam hardware testing was performed. Do not publish this candidate until
visual and performance behavior are accepted.
