# Grand Theft GTA local rebuild

| Source | Local | Ownership |
| --- | --- | --- |
| https://grandtheftgta.com/ | `/` | `index.html`, `src/main.js`, and `src/styles/` |
| Loading, title and cinematics | `/` state | `src/cinema.js` |
| Initial setup and notices | `/` state | `src/setup.js` and `src/ui.js` |
| Advanced settings | `/` state | `src/settings.js` and settings data and previews |
| Keyboard, controller and touch input | `/` state | Input modules in `src/` |

- Match the loading thresholds, title, scalable HD stage, all seven setup screens, legal review sequence, advanced settings and keyboard binding dialog.
- Match the source typography, desktop and mobile crops, scenery, button states, cues, fullscreen controls, landscape guard, reveal, ending, and share controls.
- Use the authorized site's existing game-related artwork and footage at their published URLs. Implement editable markup and interactions locally. Preserve the source's creator credit.
- Preserve input and setup preferences on the device using the same interaction as the source. Count each browser once on the local server with an independently maintained total.
- Compare desktop and mobile states against the live site. Exercise the full flow, settings changes, privacy and terms confirmations, persistence, share targets, and media playback or recoverable fallback. Run lint, build and Playwright with axe-core.

## Visual parity pass

- Compare both builds at 1440 × 900 desktop and 844 × 390 landscape mobile, including the portrait rotation gate. Sample matching media timestamps and check the loading, title, studio, setup, settings, notices, opening, reveal and ending states.
- Exercise pointer hover and press, touch, keyboard navigation, settings previews, scroll and return paths with the same inputs on both builds. Fix reproducible differences in rendering and timing.
- Keep the local count and accurate local policy copy. Compare their surrounding layout at the same state.
