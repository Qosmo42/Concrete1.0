# case_file_board

- **What:** a police evidence board on a wall and an open case file on a desk. Two roots, `Board` and `File`, under one asset root `CaseFileBoard`.
- **Shape:** realistic, not chunky. No `WOOD`/`METAL` factors; small bevels.
- **Board:** cork 1.12 x 0.82 m in a worn stained-pine frame 1.2 x 0.9 m (bars 40 mm wide, 24 mm deep), hardboard back. Hangs on a wall at y = 0, front to -y, bottom of the frame at 0.9 m (centre at 1.35 m). Root on the floor.
- **On the board:** a hand-drawn street map (centre, 42 x 30 cm), five note papers with unreadable lines held by tape strips, two small kraft envelopes, three photo prints with white borders. Push pins in five colours and red string from pin to pin. Pin holes left in the cork by older notes; the frame is rubbed pale where hands take it.
- **Photo nodes:** `Photo_1` 9 x 21 cm (3:7), `Photo_2` 20 x 14 cm (10:7), `Photo_3` 13.5 x 15 cm (9:10), `Photo_File` 9 x 12 cm. Each a flat mesh of its own, origin at its centre, front face UV exactly 0-1, plain grey until a picture goes on.
- **File:** grey cardboard folder 24 x 33 cm, a dark cloth spine, 30 A4 sheets with uneven edges, a treasury tag (green string, two metal bars) through two holes on the left, one paper clip holding `Photo_File` to the top sheet, one holding a small slip inside the cover. Lies on z = 0 beside the board (x = 1.0), long side along y.
- **Moves:** the cover opens 170 degrees over the top in 1.5 s (it ends resting 10 degrees up, as a stiff cover does); as it passes, the top sheet lifts about 18 degrees on the tag and falls back, its free half a little later. Half a second of rest. `Follow` on the cover's free edge.
- **Touched:** `Grip_Cover`, at the cover's right edge.
- **Seen from:** the board straight on and close (Closeup on the map); the file from directly above.
- **Budget:** 30,000 triangles. **Leave out:** real names, faces, stamps, readable text, logos. Assumed: Persian-looking scribble only, no letters.
