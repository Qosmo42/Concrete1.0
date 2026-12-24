# Changelog

## 0.5.25 — 2026-12-23 (Seamless artwork transitions)

- Keep the native Home and game-details route surfaces at their final viewport size during the handoff, preserving Steam’s transition-completion lifecycle.
- Remove the native Home hero zoom and opacity fade without changing carousel/card focus, masks or animation completion.
- Reuse the loaded selected Home hero on a matching game-details route, fill the brief empty header or Home hero while the native image mounts, and paint the same viewport crop inside the existing clean detail artwork region. Leave the action dock, HLTB, logos, launch screen and TrailerHero video layout intact. Unknown or unmatched routes retain native artwork.
- Clear cached artwork on return completion, navigation or disable. Preserve Bazzite branding and the existing modal transition fix, with no new observer or timer.

## 0.5.24 — 2026-12-23 (Modal transition fix)

- Keep Steam’s full-screen modal layout wrappers separate from actual glass panels throughout the confirmation-to-countdown transition, including before activation and during dismissal. Preserve native transitions, active backdrop frost, and the existing dialog material.
- Add regression coverage for live class discovery, legacy and verified selectors, and overlapping outgoing/incoming modals. No new observers, timers, or settings.

## 0.5.23 — 2026-12-23 (Steam compatibility)

- Restore the verified Home, menu, launch, and other flattened Steam selectors on changelist 11362878. The previously supported 11347972 remains supported; unknown builds still use dynamic discovery and safe legacy selectors.
- Re-enable the existing verified browser-view observer on the new build without adding new timers, observers, or performance work.

## 0.5.22 — 2026-12-22 (Performance and visual polish)

- Refresh on route, browser-view, and stylesheet changes instead of rebuilding the theme continuously. Use a lightweight 2.5-second health check and a 30-second full safety net.
- Cache rejected inline palette sheets by rule identity, periodically revalidating in-place edits. Coalesce continuous slider updates after 150 ms; toggles and native restoration stay immediate.
- Keep the selected game's Home backdrop visible when returning from game details. Suppress the redundant crossfade between incorrectly framed copies while Steam restores focus; preserve normal carousel animations, page fades, masks, input and layout.
- Keep HLTB Default artwork and action dock geometry stable. Reserve the logo clearance from the previous measured row while stats load; use a provisional height on the first hidden Default row. Clean layouts and Store behavior remain unchanged.
- Add opt-in, bounded Home transition and HLTB geometry captures, including rendering and anonymous script timings where supported. Diagnostic modes remain session-only and Normal is the default.
- Preserve existing frost, appearance settings, saved defaults and TrailerHero compatibility.

## 0.5.20 — 2026-12-20 (DeckyHub compatibility)

- Add the canonical GitHub repository identity to the packaged manifest so DeckyHub can verify installations and updates.
- Keep the 0.5.19 theme, TrailerHero and HLTB compatibility, settings, and defaults unchanged; synchronize version labels and diagnostics.
- Verify the repository identity and version during packaging. Support an explicit release-marked main-branch commit in the automated release workflow, retaining tag-based releases.

## 0.5.19 — 2026-12-20 (TrailerHero compatibility)

- Fix the captured Clean game details conflict: TrailerHero used the native logo image parent as its only usable artwork candidate. The theme shrank that parent to 450×169 and moved it near the bottom, so upstream rejected it and never attempted playback.
- When TrailerHero’s stylesheet is present, preserve the full-size native logo ancestry and position/size the image itself. Retain the clean artwork height, dock overlap, logo controls, and Cloud integration. Preserve the plugin’s media fade and optional assisted logo; suppress duplicate logos only when the assisted image becomes visible. No new observers, timers, runtime hooks, or persistent changes.
- The maintainer confirmed TrailerHero playback with Clean game details enabled on real Steam. Chromium fixtures verify the candidate geometry before and after media insertion across display sizes; the opt-in diagnostic capture remains available.
- Confirm coexistence with the HLTB for Deck default stats row and refresh the public README, showcase media and release notes.

## 0.5.18 — 2026-12-20 (TrailerHero diagnostic; not a release fix)

- Return to the attached 0.5.16 baseline after the 0.5.17 compatibility experiment did not solve missing trailers. Normal appearance, saved settings and performance policy are unchanged.
- Add opt-in, 150-second TrailerHero capture in Advanced and compatibility. Read native artwork geometry, candidate-selection scores, runtime status categories and video state on the existing keepalive; no additional timers or observers. Export only bounded geometry/state, not game names, IDs or URLs.
- Add a session-only Clean details CSS only diagnostic mode to isolate the clean layout/Cloud runtime from the CSS.

## 0.5.16 — 2026-12-20

- Account for the HLTB for Deck default horizontal stats row inserted between the native game header and overview, keeping its data and Details action above the action dock without forcing Clean Mode or changing HLTB settings. Leave the floating Clean layouts alone.
- Unify the common native QAM title’s height, padding, material and icon alignment across Steam, Decky and plugins using the shared Title class.
- Reuse the existing route-local layout observer; no new observers, timers, plugin calls or backdrop filters. Existing defaults are unchanged.

## 0.5.15 — 2026-12-19

- Place the native game artwork logo at the lower-left of the clean details hero, aligned with the action dock and clear of the overlap. Keep the native image and aspect ratio.
- Add independent visibility and responsive size controls for clean game-details and cinematic launch logos. Leave unsupported or text-only title structures native.
- Enable frosted and cinematic launch for first-run/reset defaults, retaining Bazzite violet and existing saved settings. No new runtime observers or timers.

## 0.5.14 — 2026-12-19

- Move the clean game page down chevron inside the action dock, centered just above its bottom border. Preserve the animation, action dock dimensions, and curated defaults.

## 0.5.13 — 2026-12-19

- Add a matching Home-style down chevron immediately above the clean game details action dock, including the existing subtle motion style with reduced-motion support. No dock geometry, native navigation or scroll behavior changes.
- Adopt the maintainer’s confirmed settings export as the exact first-run and reset appearance: uncentered carousel, static background, 65% tint, 22px corners and 85% notification opacity. Preserve existing saved preferences.

## 0.5.12 — 2026-12-19

- Align the expanded Steam menu and normal Quick Access menu to the native measured footer height instead of a fixed 40px reservation. Adjust the Steam BrowserView host only by the additional footer height; size embedded navigation directly. Preserve native in-game/keyboard QAM variants and the full-screen Steam host.
- No new observers, timers or filters; all other styling and preferences are unchanged.

## 0.5.11 — 2026-12-18

- Anchor the expanded Steam menu flush to the left, with right-only rounded corners and a 260 CSS pixel width (up from the themed 230px card). Widen its verified native BrowserView host and use the actual width for the closed slide. Preserve native typography, focus, logo size, colors, spacing, transition timing, and full-screen host, compact and VR dimensions.
- Keep the validated 0.5.9 performance fix and 0.5.10 notification styling unchanged.

## 0.5.10 — 2026-12-18

- Retain the 0.5.9 indexed-selector fix, confirmed by the maintainer in extended real-hardware testing.
- Use a single translucent notification card on the verified Steam build, with a slightly smaller corner radius, stronger text contrast and top-header clearance. Preserve native notification timing, positioning options, sizing, and opacity controls.
- Prepare the source and release archives for initial publication. No beta tag.

## 0.5.9 — local selector-cost candidate (2026-12-18)

- Apply the maintainer-supplied selector-cost patch: use indexed CSS class selectors for discovered tokens and omit obsolete legacy prefix scans only on the verified client when tokens are resolved. Preserve unknown-client and semantic fallbacks.
- Escape single-hyphen and digit-prefixed CSS identifiers; add regression tests.
- Include DOM element counts and generated stylesheet length in manual compatibility snapshots only. No new live observation or timers.
- Keep every frost, material, layout, palette, animation and default setting from 0.5.8. See [selector performance validation](docs/selector-performance-059.md).

## 0.5.8 — local native frost candidate (2026-12-18)

- Use one active native host backdrop for side menus or confirmation dialogs, with plain blur rather than stacked blur/saturation. Verified standalone context menus use their existing root only while the native list is mounted and suppress the underlying host blur.
- Keep all panel materials, settings, accent colors, native Home and game-detail geometry. Individual panels no longer sample a backdrop; existing narrow header/footer and the native library-header pseudo-element retain adjustable frost.
- Skip zero-radius and closed-scrim filters entirely. Keep the 0.5.7 renderer as a session-only comparison mode.
- See [native frost validation](docs/native-frost-058.md). Local device soak testing is still required before publication.

## 0.5.7 — local content-frost experiment (2026-12-18)

- Add a session-only diagnostic that applies the verified no-backdrop CSS and blurs the native page directly while a recognized menu is open.
- Preserve the normal theme, all saved preferences, layout and palette. Native menu controls remain separate from the filter.
- Avoid new observers, rendering loops, captures, persistent filters and filter animations. Actual Steam visual and performance validation remains pending.

## 0.5.6 — local backdrop investigation (2026-12-18)

- The maintainer confirmed the 0.5.5 Disable backdrop filters mode eliminates perceived sluggishness while retaining native palette recoloring.
- Add Skip blur on closed menus and Frost active overlays only diagnostic modes. Retain the exact normal appearance and approved settings; do not publish until testing confirms an acceptable policy.

## 0.5.5 — local diagnostic candidate (2026-12-18)

- Do not publish this candidate. Add session-only isolation modes and bounded route, stylesheet, palette and slow-frame diagnostics.
- Avoid full Power context-menu scans for unrelated DOM child changes, preserving actual menu insertion, removal and localization.
- Keep normal styling, approved defaults, native Home and game details unchanged. See the [deep performance review](docs/deep-performance-review-055.md).

## 0.5.4 — 2026-12-18

- Avoid full-document Home layout scans for unrelated DOM updates and ordinary focus-class changes. Preserve native Home discovery, Big Art ownership and restoration.
- Add bounded Home-specific watcher counters to saved compatibility reports.
- Leave all CSS, approved defaults, animation timings, and game-detail changes intact. See [Home performance follow-up](docs/home-performance-054.md).

## 0.5.3 — 2026-12-18

- Rework only the Clean game details layout: calculate the hero from the viewport, native footer and independent control sizes, rather than feeding transient dock positions back into the artwork height.
- Remove the 500 ms game-detail geometry timer and the native 800 ms hero-height interpolation while the clean game-page layout is active. Keep native scrolling, launch behavior and the established glass dock.
- Scope the Cloud integration and detail observers to the active native game route. Unpatch promptly when leaving that route, including when Steam retains the old page DOM.
- Update Cloud status on native status mutations, not a recurring 600 ms timer. Keep the native action and full status text; retain native status fallback.
- Include detail-specific measurement, layout, observer-target and Cloud callback counters in compatibility snapshots.

The approved defaults, Home, menus, QAM, launch styling, colors and other theme rules are unchanged. See [game details performance review](docs/game-details-performance-053.md).

## 0.5.2 — 2026-12-18

- Match native game Options/Select context menus and their submenus to the existing frosted Power and Steam menus. Preserve native layout, focus, disabled states, and navigation.
- Reuse class-resolution candidate groups and bounded color conversion results. Skip unchanged, fully recognized stylesheet topology and status-only preferences notifications.
- Avoid rescanning Power menus on unrelated text-only updates.
- Save each compatibility report as a uniquely named timestamped snapshot. Include recent refresh timings, individual refresh-stage timings, document lifecycle counts, and current animation/frost settings.

Approved defaults, all other visual rules, animation timing, and refresh intervals remain unchanged. See the [second performance follow-up](docs/performance-followup-052.md) for the comparison with PS5 Dashboard and the remaining device investigation.

## 0.5.1 — 2026-12-18

Performance and lifecycle follow-up. The approved visuals, defaults, controls, and refresh intervals are unchanged.

- Restore and release CSSOM edits from detached native stylesheets instead of retaining obsolete rules for the session.
- Release observers and resources for replaced document and Home roots; make engine startup and teardown more resilient.
- Reuse layout selectors and detached selector probes, and skip redundant Cloud status attribute writes.
- Add local, on-demand diagnostic counts and coarse refresh timings to the existing compatibility report. No new polling or background logging.

The reported gradual slowdown on the Ally X20 has not yet been reproduced in a live Steam session. See [performance follow-up](docs/performance-followup.md) for the findings and device test procedure.

## 0.5.0 — 2026-12-18

First public release of Frosted Fluorite. The native Home, frosted menus and confirmations, artwork-first game details, customizable accents, notifications, and existing controls retain the approved design.

- Final default preset: 34% tint, 90% panel opacity, 16 px frost, 16 px corners and top-center notifications. Fresh installs and Reset to defaults use the maintainer’s exact preset; saved current-schema preferences are retained.
- Conservative runtime efficiency and cleanup review; no visual rules, controller navigation or feature changes beyond the selected defaults.
- Versioned normal release tag: `v0.5.0`.

### Development history

The entries below record the internal builds that preceded the public release; they are not public release tags.

## 0.1.0-beta.2 — 2026-12-18

- Apply the existing frosted artwork backdrop to native context menus and confirmation dialogs, including the Switch to Desktop countdown.
- Keep full-page Steam Settings and deliberately opaque transitions unchanged.
- No other visual or functional changes; existing preferences and native actions are retained.

## 0.1.0-beta.1 — 2026-12-18

First beta of Frosted Fluorite, promoted from Alpha 11 without layout,
behavior, default preference or settings-schema changes.

### Highlights

- Native Home carousel positioned low on the artwork, with optional feed
  hiding, reflection and an accent-colored selection pulse.
- Consistent glass styling and focus treatment for the Steam and Power
  menus, with the Power menu frosted over the underlying artwork.
- Artwork-first game details and a compact native action dock.
- Optional Bazzite wordmark, six curated accent presets plus custom colors,
  independent section toggles and reduced effects.
- Customizable notification placement and optional launch-screen styling.

### Release preparation

- GitHub-ready README, actual Gaming Mode screenshots and a video walkthrough.
- Updated version metadata and diagnostics version.
- Public beta testing checklist and release instructions.

### Verification and limitations

The final Alpha 11 was demonstrated in Gaming Mode by the maintainer.
Automated testing includes frontend and backend checks plus the existing
client-selector verification fixture. Steam client updates can change
the UI; broader device, aspect-ratio and client-branch testing is welcomed.

The Alpha 11 changes and fixture results are documented in
[docs/alpha11-polish.md](docs/alpha11-polish.md).
