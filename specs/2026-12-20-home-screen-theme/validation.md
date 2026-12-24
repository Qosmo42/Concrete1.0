# Validation — Phase 1: Home screen and theme foundation

Use this checklist to confirm the implementation matches `requirements.md` and
is ready to merge. Test in the web preview and on at least one physical phone
in Expo Go (mark whether Android or iPhone).

## 1. Static and cleanliness checks

- [ ] `npx tsc --noEmit` passes with no errors.
- [ ] `npm run reset-project` example screens, components, hooks and demo assets
      are gone; `scripts/reset-project.js` and the `reset-project` npm script are
      removed.
- [ ] `package.json` gained only `@react-native-async-storage/async-storage` and
      `react-native-svg`; no icon library or other new dependency was added.
- [ ] No hardcoded colors remain in screens/components; all colors come from
      `src/constants/theme.ts` tokens.
- [ ] All theme tokens in `requirements.md` exist with the exact values, and both
      palettes expose the same token names.

## 2. Theme behavior checks (web + phone)

- [ ] **Fresh install / no saved preference:** the app follows the device color
      scheme. Change the phone or browser/system scheme and reload; the app
      picks it up.
- [ ] **Toggle on Home:** tapping `Light` switches to the light palette
      immediately; tapping `Dark` switches to the dark palette immediately.
      The active option is clearly indicated.
- [ ] **Persistence:** after choosing Light or Dark, reload the web app and fully
      restart the app on the phone. The chosen theme is still active.
- [ ] **Override system:** after saving a choice, change the device theme. The
      app keeps the saved choice, not the system scheme.
- [ ] **No flash:** on startup/reload the app does not briefly show the wrong
      theme before applying the saved preference.
- [ ] **Readability (visual):** in both Light and Dark themes, all text, cards,
      borders, buttons, tab labels and placeholder screens are easy to read.
- [ ] **Contrast targets (WCAG AA):** body text tokens meet at least 4.5:1 and
      large text/controls meet at least 3:1 against their backgrounds (check the
      token pairs used in the UI with a contrast checker).
- [ ] Root screen background and status bar match the active theme.

## 3. Home screen content and navigation

- [ ] Home shows the restaurant name `Silk Road Kitchen`.
- [ ] Home shows a local placeholder photo: a calm colored block with the
      restaurant name, displayed with `expo-image`; no remote URL is used.
- [ ] Home shows the opening hours text `Open daily 11:00–23:00`.
- [ ] No address or phone number appears on Home.
- [ ] `Book a table` navigates to the Bookings tab placeholder.
- [ ] `View menu` navigates to the Menu tab placeholder.
- [ ] Both buttons have touch targets of at least 56×56 and clear visible labels.

## 4. AdrasPatternStrip checks

- [ ] The strip is visible along the top edge of the Home hero card only.
- [ ] It shows repeating diamond motifs in the active palette's `adras` colors.
      Light palette uses its 4 colors; dark palette uses its 5 colors.
- [ ] The strip updates immediately when toggling Light/Dark.
- [ ] No pattern appears behind body text or buttons, and no pattern appears on
      the Menu/Bookings placeholders or tab bar in Phase 1.
- [ ] The strip is not focusable and is hidden from screen readers/accessibility
      (decorative).

## 5. Tabs and placeholders

- [ ] Three tabs appear in order: `Home`, `Menu`, `Bookings`.
- [ ] The tab label is exactly `Bookings`.
- [ ] Home is the initial tab.
- [ ] Tapping each tab switches to the correct screen.
- [ ] Tab bar uses the themed `surface`/`border`/`accent`/`textMuted` tokens and
      updates when Light/Dark changes; labels are readable in both themes.
- [ ] Tab touch targets are at least 56 high.
- [ ] Menu and Bookings placeholders render themed content without errors.

## 6. Accessibility and typography

- [ ] Toggle options and buttons are usable with a screen reader and expose
      clear labels/roles; toggle exposes selected state.
- [ ] Body text is 18, button text 20, headings 28–32.
- [ ] All interactive targets (toggle options, Home buttons, tabs) are at least
      56×56.
- [ ] No hardcoded colors or unreadable contrast in either theme.

## 7. Runtime and merge criteria

- [ ] No console errors or red-box warnings on web or the tested phone.
- [ ] All checks above pass on web preview and at least one phone in Expo Go.
- [ ] The implementation stays within Phase 1 scope; nothing from later phases
      was added.
- [ ] If the code and spec disagree, the disagreement was raised and the spec
      was updated along with the code.
- [ ] Branch `phase-1-home-screen-theme` is ready to merge into `main`.

## Sign-off

| Check | Web preview | Phone (Expo Go) |
|---|---|---|
| Platform / device | Web | Android / iPhone: __________ |
| Theme toggle + persistence | [ ] | [ ] |
| Readability / WCAG AA | [ ] | [ ] |
| Home content + buttons | [ ] | [ ] |
| AdrasPatternStrip placement | [ ] | [ ] |
| Tabs + placeholders | [ ] | [ ] |
| Accessibility / touch targets | [ ] | [ ] |
| No console errors | [ ] | [ ] |
| `npx tsc --noEmit` passes | [ ] | n/a |
