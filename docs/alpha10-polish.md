# Alpha 10 — scoped sidebar and branding pass

- Wordmark: the main window's native route history supplies a positive allowlist
  (Home, app details, app details in collections). Store, Library grid, search,
  settings, achievements, and unknown routes remain unbranded. The actual
  `#header.GamepadMode` is the only target, and a native address field or
  search input suppresses branding immediately. Missing route subscription
  fails closed rather than guessing. The subscription is removed on disable
  or unload; separate menu and QAM windows never create another wordmark.
- Steam menu: verified 240 px browser view and expanded nav column, with a
  10 px left gap and 230 px panel. Native fixed-width child rows adapt to its
  width; compensating padding preserves label and icon positions. The
  collapsed/VR variants and running-app controls are not repositioned.
  Focused child labels/glyphs use the palette's focus text color. The running
  app divider uses the accent instead of stock gray.
- No change to the accepted native Home geometry, game artwork/dock, cloud
  action, carousel spacing, QAM buttons, launch preferences, or defaults.

Verification: 33 Node tests and 3 backend tests pass. Verified 117 fallback
selectors against the December 16 client extraction. Chromium fixtures using
the real extracted Valve CSS passed all seven palettes at 1920×1080, 1280×720,
1280×800, and 960×540: header route and browser/input guards; menu inset and
unchanged right edge, sibling position, icon/label positions and focus
contrast; hidden and compact menu states; dedicated 240 px browser view.
The compiled test also checks synchronous route changes with retained Home
DOM, separate menu/QAM documents, and disposal of the history listener.

These are simulated checks, not a live Steam Gaming Mode session. The linked
YouTube page loaded but video playback stalled, so the latest recording could
not be reviewed; live testing and video review remain outstanding.
