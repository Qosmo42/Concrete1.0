# alley_kit

- **What:** eight pieces for a narrow residential alley in a small Iranian town, 4 m wide and 30 m long. Joins `brick_house_front`.
- **Shape:** realistic, not chunky.
- **Pieces:** `Wall_Brick`, `Wall_Mud`, `Wall_Cement` 4 m; `Gate_Car` 3 m; `Door_Blue` 1.5 m; `Corner` 1.5 x 1.5 m, bricked on both sides, so it serves as the outer or the inner corner; `Channel` 2 m; `Ground` 4 x 4 m.
- **Origins:** bottom centre. Walls are 25 cm thick, front at y = -0.125 like the house, ends flat: put a wall's origin 2.125 m from the middle of the alley and the next one half a length further. In the file they stand as a sample corner: set position and rotation yourself.
- **Ground:** the top is z = 0. `Ground_Strip` is the 51 cm along +x: hide it where a `Channel` lies, at x = 1.745, turned 90 degrees. `Ground_Patch` can be hidden too, so the repair does not come back every 4 m. Cracks run on from tile to tile.
- **Bridges:** `Channel_Bridge` is its own part: hide it on most channels, keep it in front of doors and gates.
- **Moves, touched:** nothing.
- **Surfaces:** own materials; brick, mortar and cement are the house's own painters.
- **Seen from:** a man's eye height, down the alley, both directions, 2 to 25 m.
- **Budget:** 45,000 triangles. **Leave out:** poles, cables, cars, AC units, plants, people, writing.
