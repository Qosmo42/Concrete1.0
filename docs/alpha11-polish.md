# Alpha 11 — Home, branding and menu polish

- Native Home: reduced bottom carousel padding from 48 to 24 CSS px in
  Down-to-open mode, keeping the native chevron and feed tabs in place.
  Shortened the art fade in that mode. Hidden feed layout is unchanged.
- Native Home focus ring: a subtle pulse using the active theme accent;
  reduced motion or reduced effects keeps a static accent. Focus outside
  the carousel does not trigger the pulse.
- Bazzite wordmark: top-left on Home and game details, above the rows in
  the expanded Steam menu. Other routes remain unbranded. The existing
  branding switch controls both placements. The asset is also embedded
  so separate Steam browser windows do not need to fetch it.
- Steam and Power menus share glass material, flat rows and focus colors.
  The native, localized Power menu is detected separately from other
  context menus. Its opaque overlay and redundant list panel are cleared
  so the native artwork can show through the frosted backdrop.
  Native actions, confirmation dialogs and navigation are retained.

No unrelated preferences, screen layouts or default values were changed.

Verification: typecheck, build, formatting, 36 frontend tests, 3 backend
tests, and 122 fallback selector tokens verified against Steam changelist 11347972. Chromium fixture checks covered Home, Steam menu and Power across
all seven palettes and four viewport sizes (1920×1080, 1280×720, 1280×800,
960×540). These checks use matching native CSS and simplified sample markup,
not a live Steam session. Live controller navigation, real artwork layout
and Power activation remain to be checked in Gaming Mode.
