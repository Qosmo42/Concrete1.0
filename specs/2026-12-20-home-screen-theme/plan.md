# Plan — Phase 1: Home screen and theme foundation

- Spec: `requirements.md`
- Validation: `validation.md`
- Branch: `phase-1-home-screen-theme`
- Do not start coding until `plan.md`, `requirements.md` and `validation.md` are
  approved.
- Do not add any library other than the two approved dependencies
  (`@react-native-async-storage/async-storage`, `react-native-svg`). `expo-image`
  is already installed.

## 1. Reset the Expo template and install approved dependencies

- [ ] Run `npm run reset-project` and answer `n` to delete the example code
      instead of moving it to `/example`. Confirm fresh blank files are created
      at `src/app/index.tsx` and `src/app/_layout.tsx`.
- [ ] Remove template leftovers: `scripts/reset-project.js` (and `scripts/` if
      empty), the `reset-project` npm script in `package.json`, and unused demo
      images. Keep app icons/splash assets the project still needs.
- [ ] Install the two approved dependencies with
      `npx expo install @react-native-async-storage/async-storage react-native-svg`.
- [ ] Confirm `package.json` gained only those two dependencies and no icon
      library.

Done when: a blank Expo Router app exists, both dependencies are installed, no
example screens/scripts/assets remain, and `npx tsc --noEmit` passes.

## 2. Add theme tokens and the AsyncStorage theme service

- [ ] Replace the template `src/constants/theme.ts` with centralized tokens:
      - light and dark palettes using every color token and value in
        `requirements.md` (same token names in both palettes);
      - `spacing` (`4, 8, 12, 16, 24, 32`), `radius` (`8, 12, 16`);
      - `typography` (body `18`, button `20`, heading `28`, large heading `32`);
      - `touchTarget` (`56`).
- [ ] Create `src/services/storage.ts` with typed AsyncStorage helpers to load and
      save the theme preference (`'light' | 'dark'`). Use one stable key; treat
      missing or invalid values as no preference; handle storage errors without
      crashing.
- [ ] Keep the code as plain types, objects and functions; no classes.

Done when: tokens match the spec exactly, storage helpers are typed, and
`npx tsc --noEmit` passes.

## 3. Add the theme context with system default and persistence

- [ ] Create `src/context/theme-context.tsx` exporting `ThemeProvider` and
      `useTheme`.
- [ ] Follow the system color scheme (`useColorScheme`) when there is no saved
      preference; fall back to light when the system value is unavailable.
- [ ] Load the saved preference on startup and hold rendering (splash or a simple
      themed loading view) until it finishes so the wrong theme never flashes.
- [ ] Expose the active palette (`colors`), active `mode`, and
      `setTheme('light' | 'dark')`. Selecting a mode saves it immediately and
      overrides the system from then on; no `System` option is added.
- [ ] Wrap the app in `ThemeProvider` from `src/app/_layout.tsx`, set the root
      background to the active `background`, and match the status bar style to
      the active theme.

Done when: a fresh install follows the system theme, choosing Light or Dark
persists across an app reload/restart, and no light/dark flash appears on
startup.

## 4. Build the reusable AdrasPatternStrip

- [ ] Create `src/components/adras-pattern-strip.tsx` using `react-native-svg`.
- [ ] Render a small horizontal strip of repeating diamond motifs that fills the
      available width and cycles through the active palette's `adras` colors
      (works with both the 4-color light and 5-color dark arrays).
- [ ] Support optional `height` (small default, e.g. `16`) and `style` props.
      Update automatically when the active theme changes.
- [ ] Mark it decorative and hidden from accessibility (`accessible={false}`,
      `importantForAccessibility="no"`, iOS hidden); no interaction.

Done when: the strip renders in both palettes without errors and is ready to be
reused on other screens in later phases. In this phase it is placed only on the
top edge of the Home hero card.

## 5. Set up the tab shell and placeholder screens

- [ ] Create `src/app/(tabs)/_layout.tsx` with Expo Router `Tabs` for Home
      (`index`), Menu (`menu`) and Bookings (`bookings`), in that order. Label the
      third tab exactly `Bookings`. Use label-only tabs; add no icon library.
- [ ] Theme the tab bar with tokens: `surface` background, `border` top border,
      `accent` active tint, `textMuted` inactive tint; touch targets at least 56
      high; updates when the theme changes.
- [ ] Add simple themed placeholder screens:
      - `src/app/(tabs)/menu.tsx` — title plus a short coming-soon message.
      - `src/app/(tabs)/bookings.tsx` — title plus a short coming-soon message.
- [ ] In `src/app/_layout.tsx`, set up the `(tabs)` group as the root screen
      (headers hidden) with Home as the initial tab.

Done when: all three tabs are visible, switchable in both themes, and the
Menu/Bookings placeholders show themed content.

## 6. Build the Home screen, theme toggle, and run all checks

- [ ] Create `src/components/theme-toggle.tsx`: a simple two-option Light/Dark
      control with clear active state, accessible labels/selected state, each
      option at least 56×56, calling `setTheme`.
- [ ] Build Home in `src/app/(tabs)/index.tsx` as a safe-area-aware, scrollable
      screen with:
      - hero card with `AdrasPatternStrip` on its top edge only;
      - restaurant name `Silk Road Kitchen`;
      - local placeholder photo: calm colored block with the restaurant name,
        rendered with `expo-image` (no remote URLs);
      - opening hours text `Open daily 11:00–23:00`;
      - the Light/Dark toggle;
      - `Book a table` primary button navigating to the Bookings tab;
      - `View menu` secondary button navigating to the Menu tab.
- [ ] Confirm no address or phone number appears on Home; no pattern appears
      behind text or buttons; no hardcoded colors appear outside theme tokens.
- [ ] Check typography (body 18, button 20, headings 28–32) and touch targets
      (at least 56×56) across Home, toggle, buttons and tab bar.
- [ ] Run `npx tsc --noEmit` and complete every check in `validation.md` on the
      web preview plus at least one phone in Expo Go.

Done when: `npx tsc --noEmit` passes, every validation check passes, and the
branch is ready to merge.
