# Cally design

Cally helps friends find a date. Most people meet it once, on a phone, from a group chat, and want to
be done in under a minute. The design starts from `docs/cal-design-reference.md`: Cal Sans headings,
Inter text, 12px cards, 8px controls, soft shadows. Cally then warms it up: a cream page, one green
that means "go", answers in green, amber and rose, and a face for every person. This file says what Cally keeps, what it changes
and what it adds. Where the two differ, this file wins.

Tokens are CSS custom properties in `src/styles/tokens.css`. Components are in `src/ui/`.

## Principles

1. **The calendar is the picture.** It is the only strong shape on a page. No illustrations, gradients
   or decorative icons compete with it. The one exception is people's faces, because a plan is about
   who is coming.
2. **Green means go, and colour means an answer.** Cally's one colour is the green of "free". It is
   also the primary button, the day in the logo, the heat of a good date and the final card. Amber is
   "not sure" and rose is "no". Everything else, faces included, is ink on paper, so a colour on a page
   always says something about who can come.
3. **Never shade alone.** Every state also has a glyph, a pattern, a border style or a word.
4. **Unanswered is not busy.** Silence looks empty. Busy looks like an answer.
5. **Say it once.** One calendar on a page, one list of dates, one way to each link. Before adding
   something, look for where the page already says it. Fold away what most people will not need.

## Colour

Text needs 4.5:1. Input edges, icons and other parts needed to understand a control need 3:1 (WCAG 2.2
AA). Ratios are calculated with the WCAG formula and rounded to two decimals.

| Token                          | Value                | Use                              | Contrast                       |
| ------------------------------ | -------------------- | -------------------------------- | ------------------------------ |
| `--ink`                        | `#1c1917`            | Headings, focus ring             | 17.49 on white, 15.68 on muted |
| `--free`, `--free-hover`       | `#1f7a45`, `#17613a` | Primary button, free tiles       | 5.35 and 7.48 with white text  |
| `--text`                       | `#2e2a26`            | Body text                        | 14.23 on white, 12.76 on muted |
| `--text-secondary`             | `#5e574f`            | Hints, captions, legend          | 7.11 on white, 6.38 on muted   |
| `--text-faint`                 | `#6e665d`            | Placeholders, days not on offer  | 5.64 on white, 5.06 on muted   |
| `--line-control`               | `#8a8178`            | Input borders, unanswered border | 3.82 on white, 3.43 on muted   |
| `--line-soft`                  | `#d9d0c2`            | Secondary button edge            | Decoration only                |
| `--line`                       | `#ebe4d8`            | Card edges, dividers, badges     | 1.26 on white: decoration only |
| `--surface`, `--surface-muted` | `#ffffff`, `#f7f2e9` | Cards, cream page background     |                                |
| Segmented control track        | `--line`             | Behind the options               | 11.27 with `--text`            |

The neutrals are warm (a little brown, never blue), so the page reads as paper. Pure grey and pure
black are not used.

The selected segment has a 1px ink border (13.84 against the track), because white on the track is
too faint to show a choice. Disabled controls are exempt from WCAG contrast but still use
`--text-faint`.

Light theme only. In forced colours mode the glyphs, dashed borders and words carry every state.

## Type

- **Headings:** Cal Sans 400, only at 24px or larger. Display 40 to 64px, h1 32 to 48px, h2 24px.
- **Everything else:** Inter. h3 20px/500, body 16px/400, labels and buttons 14px/500, captions 12px.
- Weights are 400 and 500. Line height is 1.5 for text, 1.1 for large headings.
- Inputs are 16px, so iOS does not zoom the page when one is focused.
- Dates and counts in tiles use tabular figures.
- Both fonts are served by Cally itself. Nothing is requested from a font service.

## Space, shape and depth

- Space: 4, 8, 12, 16, 20, 24, 32, 48, 96px (`--space-1` to `--space-24`).
- Radius: 6px tiles, 8px controls, 12px cards, 100px badges.
- Cards sit on the muted page with `--shadow-card`. Dialogs use `--shadow-raised`. Nothing else has a
  shadow, apart from the selected segment.
- One column up to 768px. Forms are at most 680px wide, the event page 1024px and the home page 1200px.
- On a wide screen the event page has two columns: your answers with the people under them, and Best
  dates beside them. Best dates stays in view while the page scrolls, so the best date can be watched
  while answering. On phones the order is answers, Best dates, people.
- On phones the page gutter is 8px and card padding 16px. That is what lets seven 44px days fit across
  a 360px screen. Dialogs use the same two figures, because the edit form has a calendar in it.
- Every control is at least 44px by 44px. Calendar cells touch, and the gap is drawn inside them, so a
  drag never falls between two days.

## Motion

- 120ms for colour and press, 200ms for a dialog opening, with `--ease-out`. Nothing loops except the
  spinner in a busy button.
- Buttons shrink to 97% and day tiles to 94% while pressed. This replaces the grey tap flash.
- Painting, keyboard moves and changing month are instant.
- Hover styles apply only to devices that can hover. Reduced motion turns all movement off.

## Focus

A 2px ink ring with a 2px gap. Inside the green final card `--focus` becomes white. A focused tile
also gets a white inner ring and sits above its neighbours. Never remove the ring without a replacement.

## Answers

Use `<AnswerMark>` next to a word, or a `.tile` with `data-look`. They look the same in the painting
grid and the results.

| State            | Fill                                  | Edge             | Glyph | Why it cannot be mistaken   | Contrast                       |
| ---------------- | ------------------------------------- | ---------------- | ----- | --------------------------- | ------------------------------ |
| **Free**         | Solid green `#1f7a45`                 | Solid, same      | Tick  | The only dark, green tile   | White on fill 5.35             |
| **Maybe**        | Amber stripes `#fde9b8` and `#f5d27a` | Solid `#9a6a00`  | Tilde | The only patterned tile     | Ink on the darker stripe 11.98 |
| **Busy**         | Flat rose `#f9deda`                   | Solid `#c98b82`  | Cross | A rose tile with a cross    | `#8a3b32` on fill 5.99         |
| **Not answered** | Paper `#f7f2e9`                       | Dashed `#8a8178` | None  | The only dashed, empty tile | Text 12.76, edge 3.43          |

- The busy edge (2.80 on white) and fill do not reach 3:1. The cross is what identifies it.
- Green, amber and rose are not told apart by colour alone: red-green colour blindness is common. The
  glyph, the stripes and the dashed edge do that work.
- A picked date in the setup calendar is solid ink without a glyph. It means "on offer", not "free",
  and the two never share a screen. A day not picked has a light solid edge.
- Days that cannot be used are plain faint numbers with no tile. Today is underlined.
- In words, always "free", "maybe", "busy" and "not answered". Never "available", "no" or "pending".

### Painting

There is no mode to choose first. A tap moves a day on: free, maybe, busy, not answered. A drag gives
the first day its next answer and carries that to the rest. The row of buttons above, with the marks in
them, sets every date at once and doubles as the key. On touch a sideways drag paints and an up or down
drag scrolls the page. Once a sideways drag has begun it can move in any direction. Arrow keys move,
Space or Enter does what a tap does, Shift with an arrow paints along the way, and the calendar is one
Tab stop.

Three 44px targets do not fit in a 45px day. Day parts therefore use a table with a row for each date
and columns for the day, morning, afternoon and evening.

## Results

Each date in the ranking starts with a tile such as "4/5": how many can come, out of everyone.
`heatLevel(canCome, total)` gives its shade for `data-heat`. "Can come" is free plus maybe.

| Step | Who can come      | Fill      | Text      | Contrast |
| ---- | ----------------- | --------- | --------- | -------- |
| 0    | Nobody            | `#ffffff` | `#5e574f` | 7.11     |
| 1    | Under a quarter   | `#e4f2e7` | `#1c1917` | 15.12    |
| 2    | A quarter or more | `#bfe2c9` | `#1c1917` | 12.44    |
| 3    | Half or more      | `#7cc493` | `#1c1917` | 8.47     |
| 4    | Three quarters    | `#2a7d4f` | `#ffffff` | 5.07     |
| 5    | Everyone          | `#14532d` | `#ffffff` | 9.11     |

Steps 0 and 5 are exact: one missing person is never rounded up to everyone. Always print the count in
the tile, because neighbouring steps are hard to tell apart on their own.

Name people rather than only counting them, and name the exceptions first: "Ben busy, Tom not
answered" beside 3/5 says who to talk to. Opening the row names everyone.

## The final date

When the host decides, the date moves to the top in the inverted card (`<Card tone="final">`): deep
green `--final` (`#14532d`, the same as heat step 5), white text at 9.11, the date in Cal Sans at h1
size. It is the only filled card in Cally and appears only once there is a decision.

## Faces

Every person gets a face (`<Avatar seed={person.id}>`), from the Blocks pack of
[Winkfold](https://winkfold.akoder.xyz) (`@winkfold/avatars`, MIT, artwork included). The seed is the
participant id, so a person keeps one face within an event.

- Faces go beside names: in "Who is in" (36px), in the names under a date (20px) and in the home
  example (24px). They are `aria-hidden`; the name is always written next to them.
- Fills are paper tones only (`#eadfcc`, `#e3d6bf`, `#f0e7d8`) with ink features. A face is a person,
  not an answer, so it takes no colour. Faces differ by expression, not hue.
- Square-ish (`shape="squircle"`) to match the day tiles. They move only on hover, and reduced motion
  stops them.
- The CSP has no inline styles, so `embedStyles={false}` is set and `styles/blocks.css` is bundled.
  Import only the Blocks pack; the full package is several hundred kilobytes.

## Group link and private link

Sending the wrong one gives away someone's place, so they differ in more than their label
(`<CopyField>`).

|         | Group link                | Private link                         |
| ------- | ------------------------- | ------------------------------------ |
| Surface | White card with a shadow  | Flat grey card                       |
| Icon    | People                    | Key                                  |
| Action  | Share or copy, primary    | Copy only, secondary                 |
| Says    | Send this to your friends | Only for you, and what it gives away |

The group link is one press in the header. The private link is folded under "Use another device", so
nobody meets it while looking for the other. Never offer the share sheet for the private link.

## Components

| Component                        | Notes                                                                                                                                                |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`, `ButtonLink`           | One primary per view, in `--free` green. `busy` keeps focus and ignores presses.                                                                     |
| Destructive button               | White with an ink edge, ink when hovered. The verb and a confirming dialog carry the warning, since rose means busy. Never next to a primary button. |
| `Field`, `TextInput`, `TextArea` | Visible label. Mark what is optional, not what is required. Errors sit under the control.                                                            |
| `Segmented`                      | Two to four short choices. Native radio buttons.                                                                                                     |
| `Card`, `Badge`, `Page`          |                                                                                                                                                      |
| `Avatar`                         | A person's face. Always beside their written name. See Faces.                                                                                        |
| `Notice`                         | `polite` for news, `alert` for failures. Keep it mounted so it is announced.                                                                         |
| `Disclosure`                     | Native `<details>`. One line that says what is inside, with the answer in it if it is short.                                                         |
| `Dialog`                         | Native `<dialog>`. Put the way out first. It does not close on an outside tap, which could lose edits.                                               |
| `MonthGrid`, `useDragPaint`      | Weeks start on Monday. Several months make one calendar, cut to the weeks in use. The caller decides what a day looks like and says.                 |

## Brand

- **The mark** is four days, one of them the day: three paper tiles (`--line-soft`) and one green
  (`--free`), 10px squares with 3px corners on a 24px grid. `CallyMark` in `src/ui/icons.tsx` and
  `public/favicon.svg` are the same drawing. Never add an outline or another colour to it.
- **The wordmark** is the mark, 8px, then "Cally" in Cal Sans.
- **The name** is "Cally", never "cally" or "CALLY". Page titles are "New event · Cally".
- **The link preview** (`public/og.png`, 1200 by 630) is the home page in small: the wordmark, the
  headline and the example card with its best date. Every page uses it, event pages included, so it
  never shows an event's details. The event's title and host go in the preview's text instead.
- **App icons** are the mark on the cream page, within the central 80%, so the rounded and circular
  masks on phones never cut it. The browser bar is cream too (`theme-color`).
- **The GitHub social preview** (`docs/social-preview.png`, 1280 by 640) is the same picture. It is
  uploaded by hand in the repository's settings.
- These images are drawn in HTML in `scripts/brand/`, from the real tokens, tiles and faces. Change
  the HTML, run `npm run brand` and commit the PNGs. Never edit a PNG by hand.

## Words

- UK English, short sentences, the words a friend would use. No exclamation marks, emoji or jargon.
- Buttons say what happens: "Create event", "Copy private link", not "Submit" or "OK".
- Errors say what to do next, and say whether the work is safe: "Your event was not created. Nothing
  you typed is lost."
- Dates are "Sat 9 Jan" where space is short and "Saturday 9 January 2027" elsewhere. Ranges use "to".
- Never blame or rush people who have not answered.

## Where Cally departs from the reference

| Reference                               | Cally                                | Why                                                                  |
| --------------------------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| `#898989` secondary text                | `#5e574f`                            | 3.50:1 on white fails AA. 7.11 passes AAA.                           |
| `#898989` placeholders                  | `#6e665d`                            | The same failure.                                                    |
| `#e0e0e0` input borders                 | `#8a8178`                            | 1.32:1 hides where an input is. Controls need 3:1.                   |
| Soft grey focus shadow, outline removed | Solid 2px ring on everything         | The shadow is too faint for keyboard users.                          |
| `#e5e7eb` borders                       | `#ebe4d8`                            | The original has a blue tint. Cally is warm, like paper.             |
| Black, white and greys only             | Green, amber and rose answers        | The answers are the content, and colour makes them read at a glance. |
| White pages with grey sections          | Grey page with white cards           | Cally is nearly all working surface, as on Cal.com's booking pages.  |
| 14px inputs                             | 16px                                 | iOS zooms into anything smaller.                                     |
| Selected dates in `#e0e0e0`             | Solid ink                            | 1.32:1 does not show a choice.                                       |
| Links with a bottom border              | Native underline                     | It copes with wrapped lines and forced colours.                      |
| 24px phone gutter, 20px card padding    | 8px and 16px                         | Seven 44px days have to fit across 360px.                            |
| 96px sections                           | 48px, and 96px only on the home page | Event pages are tools, read on phones.                               |
| Gaps of 8px between targets             | Calendar cells touch                 | Gaps would break a drag. Each cell is still 44px.                    |
| Breakpoints at 810px and 1200px         | 768px and 1024px                     | Cally has one or two columns and no menu to collapse.                |
| Hamburger menu, testimonial cards       | None                                 | There is nothing to put in them.                                     |
