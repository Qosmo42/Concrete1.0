---
name: botspill-edit
description: Design and edit Bot Spill vertical Reels, thumbnails, motion graphics and subtitles in the published xQc style. Use for hook treatments, safe crops, typography, shot timing and visual QA.
---

# Keep the house style and improve one moment

- Use only the six weekly collections chosen by the editor. The cover names the collection. Each following swipe shows a different real example and explains one useful thing in plain English. Keep at least three distinct examples from this week. Multiple links or steps for one task count as one example. Reject a single tutorial even if the score is high. Keep these out of Ideas and use the weekly gallery for private previews. Use the six cover titles in botspill-autopilot/references/weekly.md.

## Design the post around what viewers will save

- Make a collection easy to scan. A clear cover comes first. Show the first useful example on slide two. Explain each example with one sentence a friend could repeat. Remove stray borders, clipped controls and decorative text.
- For complete prompts, show the real reference or result alongside legible copy. Make each prompt usable from one screenshot. Check the rendered slide at phone size. When the review app supports it, attach identical selectable prompt text to that slide. Keep all essential steps in the post.


- Every carousel slide starts with the actual screenshot, video frame or working resource, including the cover and ending. The viewer should understand the evidence even if our words disappear. Keep one short, conversational observation. Point to one detail only if it helps. Let the visual carry the joke. No text-only cards, mock interfaces, disconnected diagrams or extra CTA slide. Show the full focal object before a detail crop. Never stretch a small source. Use rights-cleared material or capture the real independently tested resource. Keep unverified third-party assets in private review.

- Check the actual display pixels and saved image dimensions before cutting. Frame the selected evidence at monitor resolution. Use a full official embed rendered at high density or an original attachment. For a 1080 × 1920 delivery, aim for at least 1080 source pixels across a full-width detail after cropping. Compare that crop to its largest on-screen width. Show the full source first, then isolate the readable part. Never stretch a thumbnail into a close-up. Reframe smaller sources. Inspect the encoded master at 100% and on a phone. Keep the preview as sharp as the master.
- Highlight the one number that changes the story in white on the orange title strip. Keep evidence and captions separate. Use exaggeration to explain the change. For ad spend, let two disappointing results fall in pitch, pause the beat, then time a mechanical ka-ching and coin burst to the first day sales pass ad spend. Keep spend and sales visible with the period. Reserve the bigger hit for the next real milestone. Leave room for the voice, especially the number. Keep invented sounds out of original reactions.

- Use original clips and real posts as the default picture. Aim for 10% or less of runtime led by custom scenes, with a 15% ceiling. Create any necessary mockups, widgets or 3D scenes yourself. Count the seconds when an illustration carries the story, including a large overlay that hides the evidence. Ordinary captions, logos, crops, zooms and annotations over readable source material do not count.
- Before inventing a visual, search the full demo and the issuer’s replies for that action. Play it clean, reframe it vertically or use the space above and below for commentary. A clean hold can be enough. Log custom seconds divided by master duration at handoff.

- Start with the approved words, the clearest source and the reveal to protect. Use [the edit breakdown](references/edit.md) to plan the visual change and [the style sheet](references/style.md) to reproduce the look.
- Check the cover in the profile grid and the first two seconds muted. Hide the speaker’s identity. Can a stranger name the topic and the feeling or consequence? Keep the spoken hook and source audio intact for a title-only revision.
- Keep the face, object or action visible from the first frame. The title gives a reason to watch on mute. The moving footage supplies the question. The first sentence provides context. Do not use three layers to repeat one thought.
- Use a clean 1080 × 1920 portrait master and **utilise the 9:16 frame space boldly**. Fill the vertical canvas with edge-to-edge (`900-1080px` wide) or large full-impact framing (`>=65%` of the visible canvas) and kinetic visual energy; never leave a tiny `380-450px` phone or small box floating in empty blurred margins. When a company (Claude, OpenAI, Google, Meta) announces a feature, **lead and intercut prominently with their official launch film** rather than relying solely on a small phone recording. **Leverage external footage heavily and map every sentence and clause to the exact matching clip, punch-in, kinetic effect, or annotation** (live tap ripples, counter ticks, sweep highlights, clean whip cuts) so something purposeful is happening at every instant. Avoid static boring holds. Let source footage dominate. Protect the frame before the result.
- Identify what should improve over the last cut. Test a count that increments as the speaker counts, a graphic that joins two scenes, or a pause before the result. Borrow a technique from a reference without replacing the brand.
- Preserve unmodified masters. Start a new version for changes. If only a hook changes, keep the voice, later story, grade and ending. Compare the first frame, title hold, exact exit frame and incoming cut for old overlays.

## Let the viewer see the idea develop

- Plan the first two seconds on mute. Show the real consequence, contrast or action before listing features. Preserve the official opening for launches and the reveal for jokes. Keep original speakers visible where their words establish trust.
- Anchor captions in a steady position clear of the right controls, bottom text and faces. Use gaze, a gesture or a single moving highlight to point at the next detail. A graphic should explain a change the viewer could miss. Clear it before the next proof shot.
- For comparisons, keep labels, units and time windows fixed. Reveal one result at a time. Show cost beside revenue when relevant. Distinguish measured, reported, predicted and illustrative numbers visibly. Never animate invented data as evidence.
- For practical lists, start on the real resource, fill or highlight one row per spoken beat and keep earlier rows legible. Hold the finished comparison long enough to read or screenshot on a phone. If crowded, show one useful example in full. Avoid repeating the resource title in every frame. Count graphic-led time against the existing limit.
- When a keyword fits, show a real preview before the prompt. Keep the exact keyword and benefit together, outside the controls. Show the next real case only when ready. Never simulate a sent message, engagement or a successful follow.

## Make the graphic layers

- [The bundled renderer](scripts/render.py) uses the original [drawing functions](scripts/brand.py), the two packaged fonts and Pillow 10 or newer. Run from this skill folder in an environment with Python 3 and Pillow.
- Try `python3 scripts/render.py --top "He is the" --bottom "100x prompter" --caption "He’s one of the world’s|*biggest gaming streamers." --out review`. This writes separate full-frame transparent title, subtitle and cover overlays plus a sample composition. The sample is a visual check. Supply your own footage.
- Put `|` between caption rows. Put `*` at the start of an orange emphasis row. The sample title supports two rows and seven words total. For an emoji or third-party icon supply a cleared PNG with `--icon path.png` or `--emoji path.png`, keep the emoji out of the text argument and inspect the customised layout. Plain title rendering follows xQc exactly. Emoji and icon layout is a separate variant.
- Manual editing in another tool is fine. Import the transparent layers unchanged at 100% or recreate the settings. Save the original fonts with their included licenses. Use [the palette](assets/palette.json) for numerical values.

## Review at phone size

- Give each tweet the frame to itself. Center one readable original post on a quiet background. Clear footage, phones, other posts, titles, added logos, annotations and burned-in subtitles for the entire shot. Keep the voice and separate subtitle track. Cut to the demo after the post clears, then resume on-screen captions. Check the first, middle and last frames for overlapping layers.

- Show the complete subject before isolating a detail. Keep the entire phone visible, including the dock and the result. Center wide footage at its original aspect ratio with the title above and captions below. Shorten or skip the title if it costs the viewer the action. For a close-up, show the whole widget without fragments of the surrounding phone.
- Check each insert at entry, action, result and exit on the encoded master at phone size. Reject white edge strips, chopped devices, clipped text, overlapping posts and callouts that miss their targets.

- Play at normal speed with sound and on mute. Check the opening, every incoming quote, spoken emphasis, the reveal and last frame. Preview the actual feed and grid crop when available. No title, face or lower caption should be obscured by controls.
- Check source resolution, short flashes, jitter, blank frames and false implications. Keep original handles inside genuine captures where appropriate. Do NOT add extra on-screen `Source:` credit overlays, username pills, or caption credit clutter on Reels (keep source links and credits in private production notes). Remove redundant username pills, the channel name, decorative labels and competing split screens.
- Hand off the timed master, matching cover, subtitles, source and rights notes, and one sentence on the tested change. Keep the result private until cleared.
