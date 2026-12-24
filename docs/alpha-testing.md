# Alpha 6 live checks

Run at 16:9 and 16:10 with other Home themes disabled.

1. Check the full wordmark against the clock, search and back controls. Open the Steam menu and Quick Access to compare selected and focused states.
2. Navigate the native carousel. Check the reflection and single shine independently and with reduced effects. Confirm normal game selection after waiting 15 seconds.
3. Press Down into the feed and Up from its tabs. Repeat with inline and hidden modes. Confirm hidden tabs never take focus.
4. Open a Steam game with cloud support and a non-Steam shortcut. Check clearance above the footer and access to the tabs below. Verify Cloud Status, controller and settings navigation. Check any existing sync warning remains visible.
5. Change to Emerald and check Play, Stop, disabled actions and focus contrast. Start and exit a game.
6. Disable the theme and confirm original Steam styles and navigation return. Save compatibility diagnostics if a surface fails to match.

7. With Steam Big Art off, check that the themed Home still uses Big Art. Toggle carousel theming off and on. Verify Steam keeps its original preference. Repeat with Steam Big Art on.
8. At maximum zoom, move from the featured tile to the next game and back. Check the long title and both lines of status text. Check the Settings sidebar, rows, menus and dropdowns with violet and Emerald.

## Alpha 7 follow-up

- In both visible feed modes, confirm the native tabs and animated chevron are wholly above the footer. Down should use native navigation; with the feed hidden neither tabs nor chevron are visible.
- Check Settings navigation and individual fields for one continuous surface; check QAM button corners and the logo against bright artwork.
- Check native Steam Cloud status in the Play dock with both synchronized and actionable states. Also check a title without cloud saves and a long localized sync message. On narrower screens the status can remain below the row, but it must stay above the footer.
- Launch a game with the launch theme disabled, then optionally enable the launch theme and cinematic artwork. Check status, errors, controller info and cancellation.
- Repeat with violet, ice blue, teal, rose, emerald, amber and a custom accent.

## Alpha 8 acceptance (required on the real client)

- Switch Home from Down to open to inline, hidden, then back. With the same game, verify Play and the artwork/dock position do not move. Check that Down-to-open has no sliver of news artwork behind the footer, and Down and Up navigate natively.
- Navigate Controller → Cloud Status → Settings with the D-pad. Press A on the healthy Cloud status and confirm an info dialog appears. If a real sync issue is present, confirm the original Steam action opens. A shortcut with no Cloud saves must have no Cloud button.
- Check the QAM icon rail for equal width and height and the wide labels for square corners, including Decky's own buttons, heading/back controls and focus states. Verify toggles still look and work like toggles.
- Verify the logo and the full Settings surface in every preset. Do not treat the simulated tests as proof of the live UI. Save compatibility diagnostics with the game page open if the Cloud button fails; the report now distinguishes patched rows, mounted buttons and native fallback statuses.

## Alpha 9 beta-candidate polish

- On a title with a two-line game label, select multiple carousel positions. Check the new lower carousel placement, accent-colored native selection outline, and clearance between the label, animated caret, tabs and translucent footer. Down/Up must keep the same navigation; Hidden must retain Alpha 8's layout.
- Verify new installs and the unchanged Alpha 8 12 px spacing preference get 4 px. Existing non-default spacing is retained. Removed inline mode becomes Down to open; Hidden stays Hidden.
- Open Power, a dropdown, and another context menu under violet and emerald. Separators should be subtle and tinted, while neutral selection is theme-colored and semantic dangerous/positive actions keep native colors.
- Open Decky's main QAM page. The store and gear glyphs should be centered in the existing buttons, while the rail and other QAM buttons retain their Alpha 8 dimensions and behavior.
- With Frosted launch screen disabled and Hide launch controller illustration enabled, launch a game and check the native logo, status, shader processing/skip controls, warnings and Back. Turn Hide launch controller illustration off and verify the controller returns. Repeat with Frosted launch screen enabled. Check normal launch and cancellation.
- Confirm the already-approved game page and native Cloud Status button have not changed.

## Alpha 10 route-safe branding and Steam menu inset

- Navigate Home → Search, Store, Library, Settings, Downloads, Friends, and back.
  The wordmark must not appear over the address bar, search field, or any other
  route (including during navigation). Game details and Home retain the wordmark.
- Open the Steam menu and QAM over both branded and unbranded pages; the main
  header follows the underlying route, and the popups never add a second wordmark.
- Check sidebar opening/closing, long menu labels, focus, and the running-app
  control panel. The gap is 10 CSS px, but the native 240 px footprint does not
  change. Compact/VR layouts are intentionally left alone.
- With all seven accents, check focused menu text contrast, the running-app
  divider, and the approved game dock and cloud control. Disable and reenable
  theme/branding, navigate, then uninstall; native UI must remain intact.
