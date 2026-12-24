# TrailerHero compatibility investigation

The maintainer reports that TrailerHero is substantially more reliable with
Clean game details switched off. When it fails, nothing happens. The 0.5.17
candidate changed stacking, native logo targeting, and artwork geometry
and avoided a forced Cloud dock render. The maintainer reports it did not
solve the issue. This build deliberately returns to the 0.5.16 baseline and
does not claim a fix.

## What the upstream code does

TrailerHero's [runtime](https://github.com/LoZazaMastro/TrailerHero/blob/main/src/index.js)
(version inspected: 1.7.3.1) first requires an artwork candidate matching the
game-detail route's app ID. Its `findHeroCandidate` function takes the parent
of a matching image, or the matching non-image element, and scores its
viewport rectangle. It rejects undersized/offscreen rectangles, then
penalizes horizontal and vertical offsets. A candidate must have a positive
score. If it cannot identify the game page, `scan` clears pending work and
existing media and goes back to waiting. Even on a recognized page, a changed
target can restart the request and cancel its three-second reveal.

Clean game details changes TopCapsule height, the top/dock overlap,
logo geometry and stacking, and enables a route-local watcher and a native
Cloud action-row React patch. These are distinct possible interactions:
geometry may affect the upstream heuristic; a rerender may invalidate the
target; and a video that mounts may be obscured by layering. The theme's
computed CSS alone does not establish which occurs in the live Steam client.

## Capture procedure

1. Install this diagnostic build. Keep TrailerHero enabled and select
   **Normal (native frost)** in Frosted Fluorite → Advanced and compatibility.
2. Under **TrailerHero investigation**, select **Start TrailerHero capture**.
3. Close QAM. Open a game that exhibits the issue with Clean game details on.
   Wait at least 10–15 seconds after the page loads. If necessary try another
   known affected game or reopen the page once.
4. Turn Clean game details off and return to the same game. Wait again.
5. Optionally turn Clean game details back on, then select the temporary
   **Clean details CSS only (skip layout/Cloud runtime)** diagnostic mode.
   This retains clean CSS but disables the route-local details observer and
   Cloud dock patch. Test the same page, then restore Normal.
6. Return to Advanced and compatibility → **Save TrailerHero capture**.
   Send the JSON file at the displayed path. The capture expires after
   150 seconds, so save and start a fresh capture if more time is needed.

Inspect the matching asset count, accepted scores, target description,
foreground, recognized/pending flags, request sequence and media
ready/visible/time state. Candidate geometry and measured viewport can
explain a failed score; media time advancing without visible output instead
points to presentation. CSS-only success would implicate the detail runtime.
The recorder keeps five focused and one unfocused samples per comparison
state, and avoids storing raw URLs, names, app IDs, account IDs or interpolated
status strings. It uses the existing refresh cadence rather than adding
timers. No data is retained unless explicitly captured, and saved reports
remain local until shared.

The offline fixture demonstrates the positive-score failure condition and
route/asset correlation; it cannot reproduce the user's underlying Steam
client DOM or playback environment on its own.
