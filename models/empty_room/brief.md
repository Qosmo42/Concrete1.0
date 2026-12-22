# empty_room

- **What:** an empty room: one window with curtains, one simple table in the middle, a glass of water on it. Nothing else.
- **Story job:** quiet and waiting; the glass is the only thing to look at.
- **Size (assumed):** 3.6 m wide, 3.2 m deep, 2.7 m high. Table 1.1 x 0.7 m, 0.74 m high. Glass 14 cm.
- **Moves:** the curtains, in a light breeze from the window. 5 seconds, starts and ends nearly still.
- **Held or touched:** the glass, its own node `Glass` with `Grip_Glass`. The table is its own node `Table`.
- **Surfaces:** `wall`, `floor`, `stone` (slab), `trim` (skirting), `frame`, `counter` (sill, legs), `boards` (table top), `jarA` (curtains). Own materials: `Brass`, `Glass_Clear`, `Water`.
- **Seen from:** the front and the right, which are open; no ceiling. The walking surface is z = 0.
- **Budget:** 20,000 triangles.
- **Leave out:** window panes (the engine would shade them as solid boards), pictures, rug, lamp.
