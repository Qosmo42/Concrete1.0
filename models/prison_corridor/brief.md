# prison_corridor

- **What:** an old Iranian prison block corridor with cells. Quiet and plain.
- **Shape:** realistic, not chunky. No `WOOD`/`METAL` factors; small bevels.
- **Size:** corridor 2.4 m wide (x from -1.2 to 1.2), 3 m high, 14 m long (y from 0, the open near end, to 14). Walls 25 cm. A short lobby behind the far gate to y = 16, so the gate has something behind it.
- **Cells:** four each side, 2.2 m deep, 2.95 m long, 3.15 m apart; a barred sliding door 0.9 x 2.1 m in each, hung from a steel rail on the corridor face, slides towards the far end to open. Inside only a steel bunk and a folded blanket, in dark paint. Cells are closed boxes, so they stay dark.
- **Moves:** `Door_L2` (left, second from the camera) starts open, slides 0.93 m shut in 1.2 s, hits its jamb with a hard jolt, bounces 8 mm back and settles. Every other door stays shut.
- **Touched:** `Grip_Door_L2`, the vertical pull bar beside the lock box, 1.1 m up.
- **Surfaces:** walls pale green to 1.5 m with a dark line, dirty white above, scuffs, chips, grime at the foot, water stains under the pipes; concrete floor with a polished dark path down the middle, saw joints, cracks, dust along the walls; doors in worn grey-green paint rubbed to metal at the lock and pull.
- **Ceiling:** two pipes on brackets along the left, a conduit down the middle, five caged lamps (four in the corridor, one in the lobby), glowing.
- **Seen from:** eye height (1.6 m) at the near end, looking down the whole corridor. Close: the lock box of `Door_L2`.
- **Budget:** 45,000 triangles. **Leave out:** people, signs and writing, blood, horror details. Assumed: lobby end wall is plain with a shut steel door.
