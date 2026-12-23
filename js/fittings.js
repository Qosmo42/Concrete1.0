// Fittings register for 38 Shepherd Road.
// Positions: plan metres (x along the house toward Shepherd Road, z toward the WNW boundary, y above finished ground).
// Sources: E = electrical plan (BC190499 sheet 18), F = floor plan (sheet 6), S = slab/plumbing set-out (sheet 9),
// P# = listing photo number (Property Media gallery), R = purchase record. "confirm" marks items to check on site.
const F = 0.225; // finished floor level above ground

export const LIGHT_TYPES = {
  orion: { name: 'Orion recessed downlight', spec: 'Warm white LED, code 16598', src: 'E' },
  city: { name: 'City II recessed downlight', spec: 'Warm white LED, 60° beam, code 15736', src: 'E' },
  lorio: { name: 'Lorio III tiltable downlight', spec: 'Warm white LED, code 17665, on sensor', src: 'E' },
  r744: { name: 'R744 WL mini round downlight', spec: 'Warm white LED, wet area rated', src: 'E' },
  garage: { name: 'Ledlux Dawn LED batten', spec: 'Code 14827', src: 'E' },
};

// Ceiling downlights, positions read from the electrical plan symbols
export const DOWNLIGHTS = [
  ['living', 'orion', 1.83, 1.48, 'Dimmer'], ['living', 'orion', 4.35, 1.48, 'Dimmer'], ['living', 'city', 1.81, 4.15, 'Dimmer'], ['living', 'city', 4.32, 4.18, 'Dimmer'],
  ['dining', 'orion', 6.64, 4.15], ['kitchen', 'orion', 9.83, 4.15],
  ['kitchen', 'city', 8.52, 1.18], ['kitchen', 'city', 9.88, 1.18], ['kitchen', 'city', 11.01, 1.19],
  ['bath', 'orion', 13.09, 1.09], ['bath', 'orion', 13.09, 2.35],
  ['bed2', 'city', 15.71, 1.73], ['bed2', 'city', 17.26, 1.77],
  ['bed3', 'orion', 19.61, 1.75], ['bed3', 'orion', 21.1, 1.75],
  ['hall', 'city', 12.98, 3.86], ['hall', 'city', 15.07, 3.88], ['hall', 'city', 17.33, 3.86], ['hall', 'city', 19.59, 3.88],
  ['laundry', 'orion', 14.58, 4.86],
  ['master', 'city', 9.1, 6.98], ['master', 'city', 10.78, 6.98],
  ['wir', 'city', 12.75, 6.5], ['ensuite', 'city', 14.58, 6.87],
  ['ensuite', 'r744', 12.69, 8.4], ['ensuite', 'r744', 13.49, 8.4], ['ensuite', 'r744', 14.25, 8.4],
  ['garage', 'garage', 18.0, 6.1], ['garage', 'garage', 18.0, 8.7],
].map(([room, type, x, z, note], i) => ({ id: `dl${i + 1}`, room, type, x, z, y: F + 2.465, note }));

// Light switches (wall plates at 1.1 m), from the electrical plan; exact plate positions to confirm on site
// switches at doors: inside the room, on the wall to the LEFT of the door as you walk in, 150 mm past the frame
const atDoor = (room, a, b, d, what) => {   // a, b: door edges on the wall centreline; d: unit direction into the room (plan frame)
  const left = [d[1], -d[0]], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const e = ((a[0] - c[0]) * left[0] + (a[1] - c[1]) * left[1]) > 0 ? a : b;
  return { room, x: e[0] + left[0] * 0.15 + d[0] * 0.046, z: e[1] + left[1] * 0.15 + d[1] * 0.046, wallN: d, what };
};
export const SWITCHES = [
  { room: 'living', x: 0.96, z: 5.04, wallN: [0, -1], what: 'Living downlights (dimmer) and exterior deck lights' },
  { room: 'dining', x: 7.67, z: 5.04, wallN: [0, -1], what: 'Dining and living downlights (dimmer)' },
  { room: 'kitchen', x: 7.6, z: 0.16, wallN: [0, 1], what: 'Kitchen downlights and LED strips' },
  atDoor('master', [11.0, 5.2], [11.76, 5.2], [0, 1], 'Master bedroom downlights'),
  atDoor('bath', [12.53, 3.07], [13.29, 3.07], [0, -1], 'Bathroom downlights, extractor fan'),
  atDoor('bed2', [16.88, 3.07], [17.69, 3.07], [0, -1], 'Bedroom 2 downlights'),
  atDoor('bed3', [19.08, 3.07], [19.89, 3.07], [0, -1], 'Bedroom 3 downlights'),
  { room: 'hall', x: 20.6, z: 4.2, wallN: [-1, 0], what: 'Entry and hall downlights, porch lantern' },
  { room: 'laundry', x: 15.39, z: 4.6, wallN: [-1, 0], what: 'Laundry light and fan' },
  atDoor('wir', [11.78, 6.2], [11.78, 6.96], [1, 0], 'Walk-in robe light'),
  atDoor('ensuite', [13.55, 6.2], [13.55, 6.96], [1, 0], 'Ensuite downlights, extractor fan'),
  atDoor('garage', [15.95, 4.3], [16.76, 4.3], [0, 1], 'Garage lights at the house door'),
  atDoor('garage', [15.5, 6.18], [15.5, 6.99], [1, 0], 'Garage LED battens, at the ensuite door'),
  atDoor('garage', [15.5, 8.97], [15.5, 9.83], [1, 0], 'Garage lights at the side door'),
].map((s, i) => ({ id: `sw${i + 1}`, y: F + 1.1, ...s }));

// Everything a guest might ask about, by room
export const FITTINGS = [
  // Kitchen
  { id: 'fridge', guest: 'Fisher & Paykel French door fridge with ice and water', room: 'kitchen', cat: 'Appliance', name: 'Fridge freezer', model: 'Fisher & Paykel ActiveSmart French Door, ice & water, 900 mm (RF610A series). Uses water filter 847200', x: 8.46, z: 0.5, y: F + 0.9, src: 'P25, P26, R (filter bought 12 Jun 2026)', confirm: 'Read the exact model from the rating plate inside the fridge' },
  { id: 'sink', guest: 'Undermount stainless sink with black gooseneck mixer', room: 'kitchen', cat: 'Plumbing', name: 'Kitchen sink', model: 'Stainless steel undermount single bowl', x: 9.6, z: 0.44, y: F + 0.9, src: 'P25, P27, S' },
  { id: 'ktap', hide: true, room: 'kitchen', cat: 'Plumbing', name: 'Kitchen mixer', model: 'Matte black gooseneck pull-down mixer', x: 9.6, z: 0.21, y: F + 0.9, src: 'P25, P27' },
  { id: 'oven', guest: 'Built-in oven and microwave', room: 'kitchen', cat: 'Appliance', name: 'Wall oven', model: 'Stainless built-in oven in the tower', x: 10.73, z: 0.74, y: F + 1.1, src: 'P18, P27' },
  { id: 'micro', hide: true, room: 'kitchen', cat: 'Appliance', name: 'Microwave', model: 'Stainless built-in microwave above the oven', x: 10.73, z: 0.74, y: F + 1.63, src: 'P18, P27' },
  { id: 'wok', guest: 'Gas wok burner and induction hob in the island', room: 'kitchen', cat: 'Appliance', name: 'Gas wok burner', model: 'Single gas wok burner set into the island', x: 8.9, z: 2.45, y: F + 0.92, src: 'P25, P37' },
  { id: 'hob', hide: true, room: 'kitchen', cat: 'Appliance', name: 'Induction cooktop', model: 'Black glass induction hob, 4 zones', x: 9.6, z: 2.45, y: F + 0.92, src: 'P17, P25' },
  { id: 'hood', guest: 'Flush ceiling rangehood', room: 'kitchen', cat: 'Appliance', name: 'Ceiling rangehood', model: 'Flush ceiling-mounted rangehood over the island', x: 9.6, z: 2.45, y: F + 2.3, src: 'P18, P19' },
  { id: 'splash', guest: 'Amber brick mosaic splashback with LED lighting', room: 'kitchen', cat: 'Finish', name: 'Splashback', model: 'Amber and bronze brick mosaic with LED strip under the cupboards', x: 9.66, z: 0.16, y: F + 1.2, src: 'P25, P37' },
  { id: 'kled', hide: true, room: 'kitchen', cat: 'Lighting', name: 'LED strip lights', model: 'LPRO21 recessed warm white strips: under the wall cupboards and along the island', x: 9.66, z: 0.3, y: F + 1.58, src: 'E' },
  { id: 'stools', guest: 'Two leather bar stools at the island', room: 'kitchen', cat: 'Furniture', name: 'Bar stools (2)', model: 'Black steel frame, tan leather seats', x: 8.15, z: 3.28, y: F + 0.66, src: 'P18, P37' },
  // Dining and living
  { id: 'table', guest: 'Timber dining table with two benches', room: 'dining', cat: 'Furniture', name: 'Dining table and benches', model: 'Rustic timber top on white trestle legs, two matching benches', x: 6.2, z: 2.5, y: F + 0.76, src: 'P12, P38' },
  { id: 'mirror_d', room: 'dining', cat: 'Decor', name: 'Round mirror', model: 'Timber-framed round mirror', x: 7.48, z: 5.03, y: F + 1.55, src: 'P17' },
  { id: 'sofa', guest: 'Cream modular L-shaped sofa', room: 'living', cat: 'Furniture', name: 'Sofa', model: 'Cream modular L-shaped sofa', x: 3.2, z: 2.6, y: F + 0.4, src: 'P39 to P42' },
  { id: 'ctable', guest: 'Black marble coffee table', room: 'living', cat: 'Furniture', name: 'Coffee table', model: 'Black marble block table on a patterned rug', x: 2.1, z: 2.2, y: F + 0.4, src: 'P40' },
  { id: 'tv', guest: 'Wall-mounted TV', room: 'living', cat: 'Appliance', name: 'TV', model: 'Wall-mounted TV over a white low unit', x: 0.2, z: 2.45, y: F + 1.45, src: 'P21, P39' },
  // Bathroom
  { id: 'bath', guest: 'Freestanding bath under the window', room: 'bath', cat: 'Plumbing', name: 'Freestanding bath', model: '1700 x 800 mm freestanding bath, long side along the outside wall under the window', x: 12.4, z: 1.1, y: F + 0.55, src: 'F, S, P6, P7' },
  { id: 'bathmixer', hide: true, room: 'bath', cat: 'Plumbing', name: 'Bath mixer and spout', model: 'Brushed nickel wall mixer with wall spout', x: 12.5, z: 0.16, y: F + 0.85, src: 'P7' },
  { id: 'shower', guest: 'Walk-in tiled shower with rain head', room: 'bath', cat: 'Plumbing', name: 'Shower', model: '1410 x 900 mm tiled alcove shower, Equator channel drain, 930 x 330 mm niche, brushed nickel rail shower', x: 13.95, z: 0.6, y: F + 1.8, src: 'F, S, P8, P22' },
  { id: 'vanity', guest: 'Floating oak vanity with round LED mirror', room: 'bath', cat: 'Plumbing', name: 'Vanity', model: '1200 mm floating timber vanity, white top, brushed nickel mixer, on the bedroom 2 wall', x: 14.06, z: 2.15, y: F + 0.85, src: 'F, P6, P23' },
  { id: 'bmirror', room: 'bath', cat: 'Lighting', name: 'LED mirror', model: 'Broadway 800 round mirror with LED light and demister, touch switch (code 8877)', x: 14.28, z: 2.15, y: F + 1.55, src: 'E, P6' },
  { id: 'wc', guest: 'Toilet', room: 'bath', cat: 'Plumbing', name: 'Toilet', model: 'Back-to-wall toilet suite on the kitchen wall by the door', x: 12.3, z: 2.62, y: F + 0.4, src: 'F, S, P9' },
  { id: 'bfan', room: 'bath', cat: 'Ventilation', name: 'Extractor fan', model: 'SF150 ceiling extractor over the shower', x: 13.95, z: 0.6, y: F + 2.46, src: 'E' },
  // Ensuite
  { id: 'evanity', guest: 'Floating oak vanity with round LED mirror', room: 'ensuite', cat: 'Plumbing', name: 'Vanity', model: '1200 mm floating timber vanity with round LED mirror', x: 14.5, z: 5.5, y: F + 0.85, src: 'F, P45' },
  { id: 'eshower', guest: 'Walk-in tiled shower with rain head', room: 'ensuite', cat: 'Plumbing', name: 'Shower', model: '1950 x 900 mm tiled alcove shower, Equator channel drain, niche, brushed nickel rail shower', x: 13.4, z: 8.12, y: F + 1.8, src: 'F, S, P45' },
  { id: 'ewc', guest: 'Toilet', room: 'ensuite', cat: 'Plumbing', name: 'Toilet', model: 'Back-to-wall toilet suite on the garage wall', x: 15.1, z: 8.2, y: F + 0.4, src: 'F, S' },
  { id: 'efan', room: 'ensuite', cat: 'Ventilation', name: 'Extractor fan', model: 'SF150 ceiling extractor over the shower', x: 13.4, z: 8.1, y: F + 2.46, src: 'E' },
  // Bedrooms
  { id: 'mbed', guest: 'King bed with upholstered headboard', room: 'master', cat: 'Furniture', name: 'Master bed', model: 'King bed, grey upholstered headboard against the hall wall, charcoal quilt and red throw', x: 9.98, z: 6.4, y: F + 0.6, src: 'P48' },
  { id: 'b2bed', guest: 'Queen bed in light timber', room: 'bed2', cat: 'Furniture', name: 'Bedroom 2 bed', model: 'Queen bed in light timber, head under the high window, coral linen', x: 16.15, z: 1.2, y: F + 0.55, src: 'P29, P34' },
  { id: 'b2robe', guest: 'Open plywood wardrobe with drawers', room: 'bed2', cat: 'Furniture', name: 'Wardrobe', model: 'Open plywood wardrobe with drawers, hanging rails and black steel frames', x: 14.72, z: 2.1, y: F + 1.0, src: 'P29, P34' },
  { id: 'b3beds', guest: 'Two single beds', room: 'bed3', cat: 'Furniture', name: 'Bedroom 3 beds', model: 'Two single beds in timber, heads under the high window, grey waffle duvets', x: 19.95, z: 1.2, y: F + 0.5, src: 'P2, P35' },
  // Services
  { id: 'db', room: 'garage', cat: 'Services', name: 'Distribution board and smart box', model: 'On the garage wall by the ensuite', x: 15.6, z: 5.6, y: F + 1.5, src: 'E' },
  { id: 'hp', room: 'outside', cat: 'Services', name: 'Heat pump (underfloor heating)', model: 'Air-to-water heat pump outdoor unit on its own pad, 200 mm off the garage wall', x: 20.0, z: 10.6, y: 0.5, src: 'E' },
  { id: 'hwc', room: 'laundry', cat: 'Services', name: 'Hot water cylinder', model: 'In the laundry cupboard', x: 12.6, z: 4.75, y: F + 1.0, src: 'S' },
  { id: 'laundrytub', guest: 'Laundry tub', room: 'laundry', cat: 'Plumbing', name: 'Laundry tub', model: 'Robinhood Slim Supertub', x: 14.7, z: 4.75, y: F + 0.9, src: 'F, S' },
  { id: 'smoke', room: 'hall', cat: 'Safety', name: 'Smoke alarms', model: 'Hall outside the bedrooms, and kitchen/dining', x: 16.0, z: 3.7, y: F + 2.45, src: 'E, F' },
];
