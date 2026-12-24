# TrailerHero compatibility 0.5.19

The 0.5.18 paired capture (TrailerHero runtime 1.7.3.1; 1500 × 844)
provides direct evidence of the failing detection step. With Clean game
details on, three focused samples have no accepted artwork candidate,
status waiting-page, no recognized app and no media. The logo parent is
450 × 169 at (45, 448), under the 180-pixel height threshold. With clean
details off, the same role is 724 × 348 at (26, 16), scores 782 and becomes
the media host. The video reaches readyState 4, opacity 1 and advances
from 6.8 to 14.3 seconds without errors. The actual native art box was
present in both cases but did not qualify through TrailerHero's asset
selector. This explains why adjusting artwork stacking alone did not help.

## Fix

An ordinary clean logo uses the smaller responsive logo wrapper. Only when
the TrailerHero stylesheet is installed, keep the recognized native logo
subtree's wrapper and image-parent boxes full-sized, with zero offsets.
Apply the existing responsive bounds and bottom-left placement directly to
the native image. The plugin can recognize the same app asset before
playback and continue to target its parent while video mounts. This also
keeps the video out of the logo-sized clipping box.

The logo image remains above the media. If TrailerHero supplies its optional
assisted logo, use the same responsive bounds, preserve the player's fade
and hide the original only once the assisted logo is visible. Hidden logo
settings still hide both images but do not shrink the target. The full-size
decorative title subtree is pointer-transparent, with no full-size
drop-shadow filter. There are no new observers, timers, DOM mutations,
third-party runtime hooks or saved setting changes. The normal clean layout
remains active, including HLTB and Cloud status.

## Tests

- TypeScript and unit suite, including the recorded candidate geometry.
- Python backend persistence tests.
- Existing Chromium logo geometry fixture.
- New Chromium fixture with three logo nesting structures, adjustable sizes,
  hidden logos, inserted media and assisted logo, and stylesheet removal:
  six viewport sizes, 72 cases. The fixture checks geometry and media
  styling, not the actual playback or Steam's client internals.

The maintainer subsequently confirmed successful TrailerHero playback with
Clean game details enabled on real Steam. The diagnostic recorder remains
available for future client or plugin regressions; broader device and version
coverage is not established.
