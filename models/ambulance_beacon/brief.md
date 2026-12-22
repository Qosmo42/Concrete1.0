# ambulance_beacon

- **What:** the roof corner of a white Iranian ambulance van with a red rotating warning light on it.
- **Shape:** realistic, not chunky. No `WOOD`/`METAL` factors; small bevels.
- **Size:** a roof panel 1.2 m along the van (x) and 0.8 m across (y), 0.3 m high: 23 cm of side wall with a red stripe, a 7 cm rounded edge, the flat roof. Root at the bottom of the cut side wall (z = 0), the side faces -y.
- **Roof detail:** a painted drip rail along the edge, a riveted lap strip across the roof, a row of rivets under the rail. Wear written down: grime runs below the rivets, dust and dried water rings on the top, dirt packed round the beacon's gasket, three paint chips on the edge, rust at one rivet and one beacon screw, fitting scratches by the base, a vinyl joint in the stripe.
- **Beacon:** 16 cm wide, 18 cm high, 12 cm along and 14 cm in from the edge. Rubber gasket, black base with four ears and four Phillips screws, a cable to a grommet behind it, a ribbed clear-red dome. Inside: a fixed bulb on its socket, a chrome parabolic reflector on a toothed ring.
- **Moves:** `Reflector` turns round the bulb once a second, a seamless 2 s loop (frames 0 to 60, no rest: it never stops). Empty `Beam`, child of `Reflector`, 25 cm out: the light goes from the reflector's origin (the bulb) through `Beam`. `Follow` on the reflector's rim.
- **Touched:** nothing.
- **Seen from:** very close, slightly below, so the edge, the stripe and the dome read; the back and the cut ends are not seen.
- **Budget:** 15,000 triangles. **Leave out:** the rest of the van, text, logos, the light's glow and beam (the engine does those).
