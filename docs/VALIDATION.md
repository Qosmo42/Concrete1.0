# Validation

`npm run lint` passed with zero errors or warnings. `npm run build` transformed 23 modules. `npm test` passed three browser journeys against the production preview.

| Journey | Observed checks |
| --- | --- |
| Desktop, 1440 × 900 | Load and Start, studio playback, all seven setup steps and seven advanced settings tabs, brightness change and reset, keyboard remap and restore, both policy checks, opening, reveal, ending, share and follow targets, stored setup, deduplicated local count and origin check |
| iPhone emulation | Portrait rotate gate, landscape launch and settings at 844 × 390, option tap, touch controller press, movement and release |
| Ultrawide, 2560 × 1080 | Moving loading art, automatic progress completion, title animation, reduced-motion poster fallback and no horizontal overflow |

The browser suite uses the live source CDN for video and sound assets. It advances the loading and warning clocks and seeks into the studio clip on mobile and to the reveal and ending on desktop. The counter tests use a temporary SQLite database. The production count starts empty. Physical gamepad hardware was not tested. The input layer was checked separately with a simulated Xbox Gamepad API.

## Visual comparison

Chrome screenshots taken at matching CSS viewports and reduced-motion states matched pixel-for-pixel for the 1440 × 900 title and brightness screens and the 844 × 390 landscape title. The mobile rotate, navigation and settings capture pairs had small pixel differences. Motion was exercised through video playback, with still comparisons limited to sampled frames.

The artwork and footage stream from the source site. The independently maintained reveal count and its privacy and terms text are intentional differences. Setup values are persisted on local confirmation.

## Accessibility

The four axe-core scans used the WCAG 2 A, WCAG 2 AA and WCAG 2.1 AA rule tags. The desktop title and navigation scans reported zero violations. The advanced settings and portrait rotation scans flagged the original theme's color contrast on 27 and 1 nodes respectively. The visual theme retains the source treatment.

## Desktop and mobile parity pass

Compared the live site and the production preview at 1440 × 900 on desktop and at 390 × 844 portrait and 844 × 390 landscape in Chrome mobile emulation. The side-by-side report contains 44 desktop and 43 mobile checkpoints. The comparison used matched media renditions and timestamps, with a fixed press-animation sample for the Continue button.

- The loading timeline matched all 101 percentage readings and all 15 asset labels on both viewport profiles. Start appeared at 29,000 ms and the automatic title transition occurred at 60,000 ms on both builds.
- The three sampled animated-title frames matched on both profiles. Studio, opening, reveal and ending frames sampled at matched timestamps were pixel-identical in the paired flow. Loading and warning spinner phases can differ between independently captured pages.
- In the focused Settings audit, 35 desktop and 33 mobile interaction states matched in focus, scroll, geometry and controller-preview timing. All 32 desktop and 30 software-rendered mobile Settings screenshot pairs matched pixel-for-pixel. The default mobile renderer produced sparse fractional-edge differences.
- Disabling production CSS minification preserved the reference's fractional grain alpha. Post-fix desktop setup screens and their footer geometry matched the reference, including adjusted brightness. Software-rendered desktop title and hover pairs matched pixel-for-pixel.
- Fixed a lowest-rendition stall that paused the studio clip and required another gesture after the buffer recovered. A focused browser regression reproduced the old paused state and verified that the revised player resumed after the same stalled event. Native buffering duration still depends on the media host.
- The local privacy and terms text and the independent totals remain specific to this installation. A source counter update was suppressed in comparative captures. A separate browser journey exercised the real local count endpoint.
