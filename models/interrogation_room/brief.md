# interrogation_room

- **What:** a plain police interview room in a small Iranian town, and the corridor side of its door. Quiet and plain.
- **Shape:** realistic, not chunky. No `WOOD`/`METAL` factors; small bevels.
- **Size:** inside 3.6 x 3.2 m (x -1.8 to 1.8, y -1.6 to 1.6), 2.8 m high. Walls 20 cm; the back wall, with the door, 25 cm, and its corridor face runs 4.8 m wide. Corridor floor 2 m deep behind it.
- **Door:** steel, 0.91 x 2.1 m, in the back wall left of centre (x -1.4 to -0.4), hinged on the left seen from inside, opens into the room. Wired-glass window 22 x 32 cm at eye height, levers both sides, kick plates, three hinges and a closer arm on the room side. Stays shut.
- **Room:** grey-green plaster, darker oil-paint dado to 1.35 m, chair scuffs, shoe marks, hand smudges at the switch, one patched hole and one long crack (back wall, right of the clock, ceiling to 0.9 m). Cement floor, worn darker in the middle. A wall clock without numbers (ticks only, stopped at 4:35) on the back wall; a high 1.0 x 0.4 m window with a grille in the left wall, frosted glass. Light switch by the door with a surface conduit to the ceiling rose.
- **Lamp:** green enamel pendant on a cable from a rose in the middle of the ceiling, shade rim 1.9 m from the floor. **Moves:** starts 6 degrees out, swings side to side (a little ellipse), settles in 4 s, then rests half a second. `Follow` on the shade.
- **Corridor side:** cream wall with a grey-green dado, mosaic tile floor, a wooden bench on a steel frame left of the door (seen from the corridor), a rubbed band on the wall behind it.
- **Nodes:** `Wall_Front` and `Wall_Right` are separate, so a camera can look in; also `Ceiling`, `Door`, `Lamp`, `Corridor`. `SHAPE=open` leaves the front and right walls out, for the review only.
- **Seen from:** sitting height (1.2 m) inside looking at the back wall; straight on from the corridor at eye height. Close: the door's window and lever, room side.
- **Budget:** 35,000 triangles. **Leave out:** table and chairs (we have them), a one-way mirror, restraints, signs, writing. Assumed: the corridor is plain, with no ceiling.
