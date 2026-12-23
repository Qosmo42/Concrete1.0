import { tr } from './i18n.js';
import { LAST, inMonths, nextDays } from './fixed.js';
import { firstOfMonth } from './format.js';

// Starter chores per kind of room: [name, effort 1-3, every how many days].
const kinds = [
  ['kitchen', 'Kitchen', '🍳', [['Do the dishes', 1, 1], ['Take out the trash', 1, 3], ['Clean the hob', 1, 5], ['Vacuum the floor', 2, 7], ['Mop the floor', 3, 14], ['Wipe counters', 1, 2], ['Clean the sink', 1, 7], ['Clean the microwave', 1, 14], ['Wipe cabinet doors', 2, 30], ['Clean out the fridge', 3, 45], ['Clean the extractor hood', 2, 60], ['Clean the oven', 3, 90]]],
  ['bathroom', 'Bathroom', '🛁', [['Clean the toilet', 2, 7], ['Clean the washbasin', 1, 7], ['Change the towels', 1, 7], ['Clean the shower', 3, 14], ['Mop the floor', 2, 14], ['Wipe the mirror', 1, 10], ['Empty the bin', 1, 7], ['Descale the taps', 2, 30], ['Wash the bath mat', 1, 14], ['Clean the drain', 2, 60]]],
  ['living', 'Living room', '🛋️', [['Tidy up', 1, 3], ['Vacuum the floor', 2, 7], ['Dust surfaces', 1, 10], ['Water the plants', 1, 7], ['Mop the floor', 3, 21], ['Vacuum the sofa', 2, 30], ['Wash the cushion covers', 2, 90], ['Clean the windows', 3, 60]]],
  ['bedroom', 'Bedroom', '🛏️', [['Change the sheets', 2, 14], ['Vacuum the floor', 2, 7], ['Dust surfaces', 1, 14], ['Vacuum under the bed', 2, 30], ['Tidy the wardrobe', 2, 60], ['Make the bed', 1, 1], ['Turn the mattress', 3, 180], ['Clean the windows', 2, 60]]],
  ['kids', 'Kids\' room', '🧸', [['Put toys away', 1, 1], ['Make the bed', 1, 1], ['Books on the shelf', 1, 3], ['Change the sheets', 2, 10], ['Vacuum the floor', 2, 7], ['Dust surfaces', 1, 14], ['Wash the soft toys', 2, 60], ['Sort outgrown clothes', 2, 120]]],
  ['hall', 'Hallway', '🚪', [['Tidy shoes and coats', 1, 3], ['Vacuum the floor', 1, 7], ['Mop the floor', 2, 14], ['Shake out the doormat', 1, 14], ['Wipe door handles', 1, 21]]],
  ['office', 'Office', '💻', [['Clear the desk', 1, 5], ['Wipe the desk', 1, 10], ['Vacuum the floor', 2, 10], ['Clean keyboard and screen', 1, 21], ['Empty the paper bin', 1, 14], ['File paperwork', 2, 30]]],
  ['laundry', 'Laundry room', '🧺', [['Wash a load', 1, 3], ['Fold and put away', 2, 4], ['Clean the lint filter', 1, 7], ['Run a hot cleaning cycle', 1, 45], ['Wipe the machines', 1, 30]]],
  ['toilet', 'Toilet', '🚽', [['Clean the toilet', 2, 5], ['Clean the washbasin', 1, 7], ['Change the hand towel', 1, 4], ['Mop the floor', 1, 10]]],
  ['garden', 'Garden', '🌿', [['Water the plants', 1, 3], ['Mow the lawn', 3, 14], ['Pull weeds', 2, 14], ['Sweep the patio', 2, 21], ['Clean the garden furniture', 2, 90]]],
  ['garage', 'Garage', '🚗', [['Sweep the floor', 2, 45], ['Tidy the shelves', 3, 120], ['Take out recycling', 1, 14]]],
  ['pets', 'Pets', '🐾', [['Feed the pets', 1, 1], ['Refresh the water', 1, 1], ['Clean the litter box', 1, 2], ['Wash the pet bed', 2, 21], ['Brush the pets', 1, 7]]],
  ['dining', 'Dining room', '🍽️', [['Wipe the table', 1, 2], ['Vacuum the floor', 2, 7], ['Dust surfaces', 1, 14], ['Wipe the chairs', 1, 30], ['Mop the floor', 2, 21], ['Clean the windows', 3, 60]]],
  ['guest', 'Guest room', '🛌', [['Vacuum the floor', 2, 14], ['Dust surfaces', 1, 21], ['Change the sheets', 2, 60], ['Clean the windows', 2, 90]]],
  ['landing', 'Stairs and landing', '🪜', [['Vacuum the stairs', 2, 7], ['Vacuum the floor', 1, 7], ['Wipe the banister', 1, 21], ['Dust surfaces', 1, 21], ['Mop the floor', 2, 30]]],
  ['terrace', 'Balcony or terrace', '⛱️', [['Sweep the floor', 1, 14], ['Water the plants', 1, 3], ['Clean the garden furniture', 2, 60], ['Clear the drain', 1, 60], ['Scrub the tiles', 3, 180]]],
  ['storage', 'Storage', '📦', [['Vacuum the floor', 1, 60], ['Tidy the shelves', 2, 120], ['Dust surfaces', 1, 90]]],
  ['car', 'Car', '🚙', [['Clear out the rubbish', 1, 14], ['Vacuum the inside', 2, 45], ['Wash the car', 3, 45], ['Clean the windows', 1, 30]]],
  ['house', 'Whole house', '🏠', [['Clean the windows inside and out', 3, 91], ['Clean the vents', 2, 91], ['Clean the blinds', 3, 182], ['Dust the radiators', 2, 90], ['Wipe light switches and door handles', 1, 30]]],
  ['other', 'Another room', '🧹', [['Tidy up', 1, 7], ['Vacuum the floor', 2, 7], ['Dust surfaces', 1, 14], ['Mop the floor', 2, 21], ['Clean the windows', 2, 60]]],
];

/** Kinds that aren't ticked straight away, because few people clean them every week. */
export const OUTSIDE = new Set(['garden', 'terrace', 'garage', 'storage', 'car', 'pets', 'house', 'other']);

/** All kinds, in the language of the person using the app. */
export const roomKinds = () => kinds.map(([id, name, emoji, tasks]) => ({
  id, name: tr(name), emoji, tasks: tasks.map(([task, effort, every]) => ({ name: tr(task), effort, every })),
}));
export const ROOM_EMOJI = kinds.map(([, , emoji]) => emoji);

/** The chores most homes want straight away. The rest are offered, but not ticked. */
export const starters = (kind) => kind.tasks.slice(0, 5);

// The minimal set, for homes where a robot does the floors and people tidy and dust as
// they go: [name, effort, every how many months, which Saturday, first time, notes].
// Zero months is every Saturday. The big chores start from next month on, and 'first time'
// says how many months later. That spreads them over different Saturdays.
const SATURDAY = 5;
const ESSENTIALS = {
  toilet: [['Clean the toilet', 1, 0]],
  bathroom: [['Clean the toilet', 1, 0], ['Deep clean the bathroom', 2, 1, 1, 0, 'Shower, shower screen, washbasin, taps and mirror.']],
  landing: [['Take the robot vacuum upstairs and start it', 1, 0]],
  kitchen: [
    ['Clean the grease filter', 1, 1, 2, 0, 'In the dishwasher at a low temperature, or by hand with a mild cleaner.'],
    ['Deep clean the oven and microwave', 2, 3, 3, 0], ['Deep clean the fridge', 2, 3, 4, 0],
    ['Refresh the carbon filter', 2, 3, 3, 1, 'Some filters can be refreshed in the oven, others need replacing. Check the manual of the extractor hood.'],
  ],
  house: [['Clean the vents', 2, 3, 4, 1], ['Clean the windows inside and out', 3, 3, 3, 2], ['Clean the blinds', 3, 6, LAST, 0]],
  terrace: [['Deep clean the terrace', 3, 6, 4, 2]],
  garden: [['Clean the patio and paving', 3, 6, LAST, 4]],
  bedroom: [['Wash the duvets and pillows', 1, 6, 4, 5, 'Follow the washing instructions.']],
};

/** The minimal chores for a kind of room, on fixed Saturdays from today on. Some kinds have none. */
export const essentials = (kind, today) => (ESSENTIALS[kind.id] ?? []).map(([name, effort, months, nth = null, first = 0, notes = '']) => {
  const rhythm = { weekday: SATURDAY, nth, every: months ? inMonths(months) : 7 };
  const from = months > 1 ? firstOfMonth(today, 1) : today;
  return { name: tr(name), effort, notes: notes && tr(notes), ...rhythm, start: nextDays(rhythm, from)[first] };
});

// How people name their rooms, in Dutch and English. The first match counts, so a
// 'bijkeuken' is not a 'keuken'.
const NAMES = [
  ['house', /hele huis|(whole|entire) (house|home)/],
  ['toilet', /toilet|\bwc\b|restroom|powder room/],
  ['laundry', /bijkeuken|waskeuken|was(ruimte|kamer|hok|plaats)|laundry|utility|scullery/],
  ['bathroom', /badkamer|\bbad\b|douche|bath|shower/],
  ['storage', /kast\b|\bcv\b|berging|berghok|opslag|voorraad|zolder(?!s?kamer|slaap)|kelder|schuur|technische|storage|attic|loft|basement|cellar|closet|pantry|shed|boiler|server/],
  ['office', /kantoor|werkkamer|werkplek|werkruimte|studeer|office|study|workspace/],
  ['kids', /kinder|baby|speel|kids|child|nursery|play ?room/],
  ['guest', /logeer|gasten|guest/],
  ['bedroom', /slaap|bed ?room/],
  ['dining', /eetkamer|eethoek|dining/],
  ['kitchen', /keuken|kitchen/],
  ['living', /woon|zitkamer|zithoek|huiskamer|living|lounge|family room|sitting room/],
  ['landing', /overloop|\btrap|trappenhuis|landing|stair/],
  ['hall', /gang\b|\bhal\b|entree|hall|entrance|corridor/],
  ['terrace', /terras|balkon|veranda|terrace|balcony|patio/],
  ['garden', /tuin|garden|yard|gazon|lawn/],
  ['garage', /garage|carport|werkplaats|workshop/],
  ['car', /\bauto\b|\bcar\b/],
  ['pets', /huisdier|\bpets?\b/],
];
// And the icon, for names that say nothing.
const ICONS = [
  ['toilet', /toilet/], ['bathroom', /shower|bathtub/], ['laundry', /washing-machine|tumble-dryer|iron/], ['kids', /teddy|baby|toy/], ['bedroom', /\bbed\b/],
  ['dining', /table-furniture|silverware|table-chair/], ['kitchen', /countertop|fridge|stove|chef|pot-/], ['living', /sofa|television/], ['office', /desk|laptop|monitor/],
  ['landing', /stairs/], ['garage', /garage/], ['hall', /door|coat/], ['garden', /tree|flower|grass/], ['terrace', /balcony|umbrella|home-roof/],
  ['storage', /boiler|network|server|archive|package|wardrobe/], ['car', /\bcar\b/], ['pets', /\b(dog|cat|paw)\b/],
];

/** Recognise a room by its name, or else by its icon. */
export function kindOf(name, icon) {
  const text = name.toLowerCase();
  const id = NAMES.find(([, pattern]) => pattern.test(text))?.[0]
    ?? ICONS.find(([, pattern]) => pattern.test(icon ?? ''))?.[0] ?? 'other';
  return roomKinds().find((k) => k.id === id);
}
/** The kind of a room that is in Dustbunny already. */
export function kindFor(room) {
  const named = kindOf(room.name);
  return named.id === 'other' ? roomKinds().find((k) => k.emoji === room.emoji) ?? named : named;
}
