# Release testing checklist

Install the release in Gaming Mode with overlapping Steam appearance plugins
disabled. Record the device, resolution, Steam client branch/build, and
Decky version. Test both 16:9 and 16:10 if available.

- **Home:** Navigate several native carousel positions with a controller.
  Verify the focused outline matches the accent and pulses subtly, with
  static focus under reduced effects. Check artwork, title, playtime and
  clearance above the chevron/footer. Test Down to open and Hidden feed
  modes, and toggle native carousel styling off/on.
- **Branding:** Verify the wordmark on Home, game details and the expanded
  Steam menu. Browse Library, Store, Search and Settings; the wordmark
  must not overlap controls or appear on unrelated screens. Toggle it off.
- **Menus:** Open Steam, Quick Access, Power and an unrelated context menu.
  Check shared focus colors, art frosting behind Power, and usable
  navigation including Cancel. Check all rows fit; leave destructive
  power actions untested unless safe to perform. From Power, open the Switch
  to Desktop confirmation/countdown and cancel promptly if practical. Check
  Shutdown, Restart, Sign Out and other confirmation prompts without proceeding;
  artwork or the underlying Settings page should remain visible through the
  frost. Full-page Settings, lock, suspend and actual shutdown transitions
  must retain their native backgrounds.
- **Game details:** Test a Steam game with cloud support and a non-Steam
  shortcut. Navigate Play, controller, settings, cloud status and lower
  tabs. Preserve actionable sync warnings. Check logo positioning, both size
  extremes and the visibility switch; test wide, square, tall and missing
  artwork at 16:9 and 16:10.
- **Launch:** Verify default launch, controller illustration toggle,
  frosted/cinematic launch, progress, warnings and cancellation. Confirm
  the centered cinematic logo scales independently, and hiding it does not
  hide launch status or cancellation.
- **Appearance:** Try violet, ice blue, teal, emerald, rose, amber and a
  custom color. Check the focused, disabled and semantic actions. Test
  reduced effects and adjustable frost, opacity and radius.
- **Notifications:** Use the preview and verify toast position/size/opacity
  where supported.
- **Recovery:** Disable/re-enable the master switch, verify native styling
  returns, then check preference retention across plugin updates and
  uninstall. Avoid resetting a user's personalized settings without consent.

## Report a problem

Open Frosted Fluorite → Advanced and compatibility → Save compatibility
report. Include the affected device, Steam build, steps, relevant settings
and screenshot or recording. Review any diagnostic or media attachment
before sharing publicly.

Automated fixtures are not a substitute for live controller navigation
or real-device coverage. Historical alpha checks are in
[alpha-testing.md](alpha-testing.md); some old options were removed before
the public release.

## Responsive logo fixture

After `npm ci`, run the optional synthetic Chromium geometry check with
Python Playwright and an installed Chromium binary:

```sh
python3 scripts/check-logo-layout.py --chromium /path/to/chromium
```

The fixture covers six resolutions with wide, square and tall logos,
independent size and visibility controls, native-like nested wrappers,
and action dock and launch-status geometry. It does not use the actual Steam
client or establish real-device compatibility.

## HLTB and QAM compatibility fixture

Run the optional browser check with the same prerequisites:

```sh
python3 scripts/check-hltb-qam-layout.py --chromium /path/to/chromium
```

The fixture exercises the actual route-local geometry watcher and generated CSS
at seven viewport sizes, including default HLTB insertion and larger text,
floating right-side Clean mode, hiding/removing HLTB, and native, Decky and
shared-title custom QAM headers in both embedded and separate-window layouts.
The 56 synthetic checks passed in Chromium. The maintainer subsequently
confirmed compatibility with the default horizontal HLTB layout and
TrailerHero playback on real Steam with version 0.5.19. Alternative HLTB
Clean positions and broader device/controller coverage still require testing.

Implementation reference: [HLTB library patch and GameStats styles](https://github.com/morwy/hltb-for-deck/tree/c03188a315c582c44db091232d6349a1861b9355/src)
and [Decky TitleView](https://github.com/SteamDeckHomebrew/decky-loader/blob/374ac9bbe242945d5a2bbe83deb23e16437dbf4e/frontend/src/components/TitleView.tsx).
The theme does not call HLTB's APIs or write HLTB's settings.
