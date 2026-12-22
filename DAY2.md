# Day 2 • Can we separate ink from shadow?

## Collect three frames (45 minutes)

Use plain white A4 in landscape, a ruler and black pen. Start 6 cm from the left, 8 cm below the top. End 18 cm from the left, 13 cm below the top. Connect the two points. Leave dimensions, axes and labels off the page.

1. 01_ramp.jpg — Photograph the line in soft light. The ideal signed angle is atan2(−5, 12) = −22.62 degrees. Length is 13 cm on paper. The software does not know physical scale from the photo.
2. 02_shadow.jpg — Same drawing and framing. Cast a soft shadow over the left third. Keep fingers out.
3. 03_scene.jpg — Restore even lighting. Extend the lower endpoint horizontally 5 cm right. Add an unfilled 3 cm diameter circle above the high end with a clear gap of at least 1 cm. Touching the ramp joins the ink groups.

Use the rear 1× camera, Photo mode, landscape. Hold the phone parallel to the page. Align the grid with the sheet. Tap the ink to focus. Crop outside objects and paper edges away while leaving white space around all ink. Use JPEG or PNG. Renaming HEIC does not convert it. Copy images into photos/ beside day2.py.

## Run and inspect (45 minutes)

From the GenesisLite PowerShell terminal on this computer, use the Day 1 environment.

    $py = '..\..\work\genesis-env\Scripts\python.exe'
    & $py day2.py --demo
    & $py day2.py
    & $py -m unittest -v

Open day2_results/offset10_area40/<filename>/overview.png. Each panel also has a full-size processed PNG. Running identical settings again replaces the derived images for that input. Originals remain untouched. Keep photos local.

## Read preprocess() in day2.py (75 minutes)

- A grayscale pixel is a brightness number from 0 to 255. Reducing the longest side to at most 1200 pixels reduces work and limits how much the apparent pen thickness varies across high-resolution photos. Both axes share the same scale.
- A 3 × 3 Gaussian blur averages nearby values with more weight at the center. This reduces small fluctuations but can fade thin strokes.
- A binary mask is a yes/no decision per pixel. We make likely ink white (255) and paper black (0). Invert with 255 - clean before using Day 1's black-ink detector on one isolated line.
- The fixed rule accepts brightness at or below 128. Shadowed paper at 100 passes that rule incorrectly.
- The adaptive rule uses a Gaussian-weighted neighborhood 51 pixels wide and high. With local average 105 and offset 10, the cutoff is 95. Paper at 100 stays background, ink at 35 survives. A larger offset demands darker ink relative to its surroundings.
- Connected components assign a shared integer label to touching white pixels. Eight-way connectivity includes diagonals. Label 0 is background. stats contains each group's area in pixels. keep[labels] uses the group number at each pixel to look up whether to retain it. Unlike retaining only the largest group, this can preserve a separate circle.
- A group is connected ink, not necessarily one object. The ground and ramp touch, so they form one group. Inspect the shapes even when the count looks right.

## Experiment (75 minutes)

    & $py day2.py --min-area 1
    & $py day2.py --offset 20
    & $py day2.py --offset 5

Change one setting at a time. Each configuration gets its own folder. Compare full-size 4_Local and 5_Clean. Check both ends of the ramp and the entire circle. Sharp shadow boundaries may survive. Reducing offset can restore faint lines but admit background texture. Reducing min-area can rescue small marks but keep specks. Large connected shadows cannot be removed with a small-area filter.

| File | Offset | Min area | Groups before / after | Missing ink | False ink |
|---|---:|---:|---|---|---|
| Demo | 10 | 40 | 4 / 1 | None apparent | None apparent |
| Ramp | 10 | 40 | | | |
| Shadow | 10 | 40 | | | |
| Scene | 10 | 40 | | | |

## Interview practice (60 minutes)

Explain the following without reading the code.

1. Why can the same paper appear at brightness 100 and 230 in a single photo?
2. Why does raising the offset sometimes erase faint handwriting?
3. Why can three shapes make only two components?
4. Why did the synthetic ramp measure −22.45° instead of −22.62°? Inspect the detected endpoints. Thick rounded caps extend beyond the nominal line centers.
5. Why isn't a clean mask proof of a correct physical simulation? The camera may distort geometry. Shapes, relationships and scale still need interpretation.

Day 3 will use edge and shape detection. Today no model is trained. The aim is a clean, inspectable input to the next stage.
