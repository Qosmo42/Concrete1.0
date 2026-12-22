export type CarCategory =
  | 'All'
  | 'Supercars'
  | 'Luxury Sports'
  | 'Luxury SUVs'
  | 'Luxury Sedans'
  | 'Classic & Vintage'
  | 'Performance';

export type TeddyCategory =
  | 'All'
  | 'Classic & Cozy'
  | 'Hearts & Romance'
  | 'Ribbons & Bows'
  | 'Flowers & Gifts'
  | 'Pink & Giant';

export interface CarItem {
  id: string;
  make: string;
  model: string;
  category: Exclude<CarCategory, 'All'>;
  finish: string;
  angleNote: string;
  imageUrl: string;
  source: 'Unsplash' | 'Pexels';
  orientation: 'landscape' | 'portrait' | 'square';
  verdictMessage: string;
  accentColor: string;
}

export interface TeddyItem {
  id: string;
  name: string;
  category: Exclude<TeddyCategory, 'All'>;
  caption: string;
  birthdayNote: string;
  imageUrl: string;
  source: 'Unsplash' | 'Pexels';
  orientation: 'landscape' | 'portrait';
  selectionMessage: string;
}

export const CAR_CATEGORIES: CarCategory[] = [
  'All',
  'Supercars',
  'Luxury Sports',
  'Luxury SUVs',
  'Luxury Sedans',
  'Classic & Vintage',
  'Performance',
];

export const TEDDY_CATEGORIES: TeddyCategory[] = [
  'All',
  'Classic & Cozy',
  'Hearts & Romance',
  'Ribbons & Bows',
  'Flowers & Gifts',
  'Pink & Giant',
];

// Every URL below has been live-checked (HTTP 200) and visually verified.
export const CAR_COLLECTION: CarItem[] = [
  {
    id: 'car-laferrari-red',
    make: 'Ferrari',
    model: 'LaFerrari',
    category: 'Supercars',
    finish: 'Rosso Corsa',
    angleNote: 'Showroom three-quarter stance',
    imageUrl: 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    verdictMessage:
      'Excellent choice, pretty girl! Your taste in cars is officially under investigation. 😍',
    accentColor: '#d4206a',
  },
  {
    id: 'car-huracan-perf',
    make: 'Lamborghini',
    model: 'Huracán Performante',
    category: 'Supercars',
    finish: 'Nero Nemesis',
    angleNote: 'Midnight city rear profile',
    imageUrl: 'https://images.pexels.com/photos/4119601/pexels-photo-4119601.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'portrait',
    verdictMessage:
      'Midnight V10 energy? Honestly, Jeridah, you just made the whole garage nervous. 🔥',
    accentColor: '#c6963a',
  },
  {
    id: 'car-wraith',
    make: 'Rolls-Royce',
    model: 'Wraith',
    category: 'Luxury Sedans',
    finish: 'English White & Black',
    angleNote: 'Palm-lined arrival',
    imageUrl: 'https://images.unsplash.com/photo-1631295868223-63265b40d9e4?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    verdictMessage:
      'Quiet luxury, starry ceiling, and zero rushing. Very on-brand for the birthday girl. ✨',
    accentColor: '#c6963a',
  },
  {
    id: 'car-aston-f1',
    make: 'Aston Martin',
    model: 'Vantage F1 Edition',
    category: 'Luxury Sports',
    finish: 'British Racing Green',
    angleNote: 'Dynamic rolling shot',
    imageUrl: 'https://images.pexels.com/photos/20435115/pexels-photo-20435115.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'portrait',
    verdictMessage:
      'A green Aston Martin in motion? Smooth, sharp, and dangerously charming. We see you!',
    accentColor: '#2c8a78',
  },
  {
    id: 'car-cullinan',
    make: 'Rolls-Royce',
    model: 'Cullinan',
    category: 'Luxury SUVs',
    finish: 'Black Diamond',
    angleNote: 'After-hours low angle',
    imageUrl: 'https://images.unsplash.com/photo-1687634365968-0e74fbd87419?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    verdictMessage:
      'Excellent choice, pretty girl! Rolling up in an all-black Cullinan automatically wins the entrance. 🖤',
    accentColor: '#c6963a',
  },
  {
    id: 'car-300sl',
    make: 'Mercedes-Benz',
    model: '300SL Gullwing',
    category: 'Classic & Vintage',
    finish: 'Silver & Red Leather',
    angleNote: 'Iconic gullwing doors open',
    imageUrl: 'https://images.pexels.com/photos/32773512/pexels-photo-32773512.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'landscape',
    verdictMessage:
      'Picking a 300SL Gullwing proves you have timeless taste — not just hype, pure legend status. 🏁',
    accentColor: '#d4206a',
  },
  {
    id: 'car-f8-tributo',
    make: 'Ferrari',
    model: 'F8 Tributo',
    category: 'Supercars',
    finish: 'Rosso Corsa',
    angleNote: 'Headlight & intake close-up',
    imageUrl: 'https://images.pexels.com/photos/29126220/pexels-photo-29126220.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'landscape',
    verdictMessage:
      'Sharp lines, bright red, impossible to ignore — clearly you picked the car matching your energy. 😍',
    accentColor: '#d4206a',
  },
  {
    id: 'car-bentley-gt',
    make: 'Bentley',
    model: 'Continental GT',
    category: 'Luxury Sedans',
    finish: 'Sapphire Blue',
    angleNote: 'Architectural grand tourer',
    imageUrl: 'https://images.unsplash.com/photo-1471289549423-04adaecfa1f1?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    verdictMessage:
      'Grand touring across the city in sapphire blue? The Romance Department approves this weekend plan. ✨',
    accentColor: '#3f76a8',
  },
  {
    id: 'car-g63-black',
    make: 'Mercedes-AMG',
    model: 'G 63',
    category: 'Luxury SUVs',
    finish: 'Obsidian Black',
    angleNote: 'Garage studio front view',
    imageUrl: 'https://images.unsplash.com/photo-1756443773747-a66ff095c824?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    verdictMessage:
      'Of course the G-Wagon made the shortlist! Bold, unmistakable, and built to turn every head on the road. 👑',
    accentColor: '#c6963a',
  },
  {
    id: 'car-mclaren-cyan',
    make: 'McLaren',
    model: '570S Spider',
    category: 'Supercars',
    finish: 'Cerulean Blue',
    angleNote: 'Twilight side silhouette',
    imageUrl: 'https://images.pexels.com/photos/6152808/pexels-photo-6152808.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'landscape',
    verdictMessage:
      'City lights, butterfly doors, and main-character turquoise. Your imaginary garage budget just doubled. 😄',
    accentColor: '#19a7c7',
  },
  {
    id: 'car-bmw-m4',
    make: 'BMW',
    model: 'M4 Competition',
    category: 'Performance',
    finish: 'Isle of Man Green',
    angleNote: 'Rain-kissed front fascia',
    imageUrl: 'https://images.pexels.com/photos/19959632/pexels-photo-19959632.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'landscape',
    verdictMessage:
      'Isle of Man Green in the rain? That is serious enthusiast energy, pretty girl — respect! 🟢',
    accentColor: '#2d7a5e',
  },
  {
    id: 'car-mustang-1965',
    make: 'Ford',
    model: 'Mustang Coupe (1965)',
    category: 'Classic & Vintage',
    finish: 'Rangoon Red',
    angleNote: 'Golden wrought-iron gates',
    imageUrl: 'https://images.unsplash.com/photo-1579211897956-297c1150469a?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    verdictMessage:
      'Autumn leaves, golden gates, and a classic red Mustang — straight out of a movie you definitely star in. 🎬',
    accentColor: '#d4206a',
  },
  {
    id: 'car-porsche-993',
    make: 'Porsche',
    model: '911 GT2 (993)',
    category: 'Classic & Vintage',
    finish: 'Basalt Black',
    angleNote: 'Mountain pass profile',
    imageUrl: 'https://images.pexels.com/photos/29734293/pexels-photo-29734293.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'landscape',
    verdictMessage:
      'Air-cooled legend on an open mountain pass — officially certified elite car taste! 🏆',
    accentColor: '#c6963a',
  },
  {
    id: 'car-rolls-ghost',
    make: 'Rolls-Royce',
    model: 'Ghost',
    category: 'Luxury Sedans',
    finish: 'Espresso Bronze',
    angleNote: 'Garden terrace reveal',
    imageUrl: 'https://images.unsplash.com/photo-1624804269473-828dcc30a210?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    verdictMessage:
      'Warm bronze with the Spirit of Ecstasy gleaming? Effortlessly refined — just wait till we hand over the imaginary keys. ✨',
    accentColor: '#b57b4c',
  },
  {
    id: 'car-mustang-gt',
    make: 'Ford',
    model: 'Mustang GT 5.0',
    category: 'Performance',
    finish: 'Twister Orange',
    angleNote: 'Modern street stance',
    imageUrl: 'https://images.unsplash.com/photo-1602200059552-39ed78989991?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'square',
    verdictMessage:
      'Bold orange, V8 rumble, zero apologies. Nobody is missing you pulling into the party! 🧡',
    accentColor: '#dd6628',
  },
  {
    id: 'car-g63-white',
    make: 'Mercedes-AMG',
    model: 'G 63 (Monochrome)',
    category: 'Luxury SUVs',
    finish: 'Polar White',
    angleNote: 'Minimalist architecture side shot',
    imageUrl: 'https://images.unsplash.com/photo-1747567851774-b8a5df23cea5?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    verdictMessage:
      'Crisp polar white G-Wagon energy — sleek, commanding, and totally photogenic. Approved! 🤍',
    accentColor: '#d9d4ce',
  },
  {
    id: 'car-laferrari-mono',
    make: 'Ferrari',
    model: 'LaFerrari (Studio Noir)',
    category: 'Supercars',
    finish: 'Monochrome Edition',
    angleNote: 'Symmetrical front portrait',
    imageUrl: 'https://images.unsplash.com/photo-1617654112368-307921291f42?auto=format&fit=crop&w=1200&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    verdictMessage:
      'Black-and-white LaFerrari straight on? That looks like an album cover — pure drama! 🖤',
    accentColor: '#d9d4ce',
  },
  {
    id: 'car-mclaren-lime',
    make: 'McLaren',
    model: '570S',
    category: 'Luxury Sports',
    finish: 'Mantis Green',
    angleNote: 'Rear three-quarter aero detail',
    imageUrl: 'https://images.pexels.com/photos/12499779/pexels-photo-12499779.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'portrait',
    verdictMessage:
      'Acid-green McLaren? Oh, you definitely like making a statement — subtle was never the plan! 💚',
    accentColor: '#76c43c',
  },
  {
    id: 'car-ferrari-360',
    make: 'Ferrari',
    model: '360 Spider',
    category: 'Luxury Sports',
    finish: 'Giallo Modena',
    angleNote: 'Open-top sunny afternoon',
    imageUrl: 'https://images.pexels.com/photos/19444082/pexels-photo-19444082.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'landscape',
    verdictMessage:
      'Top down, sunshine out, yellow Ferrari purring — instant birthday road-trip mood. ☀️',
    accentColor: '#e0a526',
  },
  {
    id: 'car-aston-grey',
    make: 'Aston Martin',
    model: 'Vantage',
    category: 'Luxury Sports',
    finish: 'Slate Grey',
    angleNote: 'Highway motion blur',
    imageUrl: 'https://images.pexels.com/photos/19986977/pexels-photo-19986977.jpeg?auto=compress&cs=tinysrgb&w=1200',
    source: 'Pexels',
    orientation: 'portrait',
    verdictMessage:
      'Sleek, stealthy, and effortlessly cool — classic Aston charm suits you far too well. ✨',
    accentColor: '#8d9aa6',
  },
];

// Every URL below has been live-checked (HTTP 200) and visually verified.
export const TEDDY_COLLECTION: TeddyItem[] = [
  {
    id: 'teddy-red-bow',
    name: 'Velvet Bow Cuddle Bear',
    category: 'Ribbons & Bows',
    caption: 'Fluffy cream plush tied with a bright red satin ribbon.',
    birthdayNote: 'Wrapped softly like the very best birthday hug.',
    imageUrl: 'https://images.unsplash.com/photo-1556012018-50c5c0da73bf?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'Someone as adorable as you deserves the entire teddy bear collection. But for now, you can choose your favourite! ❤️',
  },
  {
    id: 'teddy-heart-bokeh',
    name: 'Starlight Heart Bear',
    category: 'Hearts & Romance',
    caption: 'Warm brown teddy gazing at glowing heart-shaped fairy lights.',
    birthdayNote: 'For late-night laughs and soft glowing energy.',
    imageUrl: 'https://images.unsplash.com/photo-1518223252784-6ff7ee720ed0?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'Even the fairy lights formed a heart for you! Unofficial Romance Department is taking notes. 💕',
  },
  {
    id: 'teddy-rose-bouquet',
    name: 'Rose Garden Bear',
    category: 'Flowers & Gifts',
    caption: 'Snow-white bear holding an embroidered heart beside a bouquet of red roses.',
    birthdayNote: 'Flowers and a forever plush in one sweet surprise.',
    imageUrl: 'https://images.pexels.com/photos/30592535/pexels-photo-30592535.jpeg?auto=compress&cs=tinysrgb&w=1000',
    source: 'Pexels',
    orientation: 'landscape',
    selectionMessage:
      'Red roses AND a cuddly white bear? Honestly, that is peak pretty-girl birthday spoiling! 🌹',
  },
  {
    id: 'teddy-mini-bouquet',
    name: 'Bouquet of Bears',
    category: 'Flowers & Gifts',
    caption: 'A whole trio of mini white bears wearing red bows nestled with velvet roses.',
    birthdayNote: 'Because one teddy bear is rarely ever enough.',
    imageUrl: 'https://images.unsplash.com/photo-1773212666407-b83982be3ab2?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'Smart move — picking the bouquet that sneaks in multiple bears at once. Respect the strategy! 💐',
  },
  {
    id: 'teddy-suitcase',
    name: 'Little Suitcase Stowaway',
    category: 'Classic & Cozy',
    caption: 'A tiny golden bear peeking out of a vintage leather suitcase in warm sunlight.',
    birthdayNote: 'Always packed and ready for your next big adventure.',
    imageUrl: 'https://images.unsplash.com/photo-1728493718371-ebc004cf63c3?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    selectionMessage:
      'Officially the cutest passenger on earth — fits right in the front seat of your dream ride! 🧳',
  },
  {
    id: 'teddy-waffle-blanket',
    name: 'Sunday Nap Bear',
    category: 'Classic & Cozy',
    caption: 'Honey-toned plush tucked cozily beneath a crisp white waffle blanket.',
    birthdayNote: 'Soft comfort for slow, peaceful birthday mornings.',
    imageUrl: 'https://images.unsplash.com/photo-1675622988617-793a6dac8778?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    selectionMessage:
      'Zero alarms, soft blankets, maximum comfort — you deserve a whole day just like this. ☁️',
  },
  {
    id: 'teddy-giant-trio',
    name: 'Giant "Love You" Bears',
    category: 'Pink & Giant',
    caption: 'Oversized lavender and honey bears holding giant corduroy hearts.',
    birthdayNote: 'Extra big hugs for an extra wonderful friend.',
    imageUrl: 'https://images.unsplash.com/photo-1705613527187-40cfffcf6707?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'Go big or go home! Someone as lovely as you deserves a bear practically the size of the room. 💜',
  },
  {
    id: 'teddy-gift-stars',
    name: 'Birthday Gift Box Bear',
    category: 'Flowers & Gifts',
    caption: 'Soft cream plush lounging beside gold-star gift boxes tied with silver ribbon.',
    birthdayNote: 'All wrapped up and waiting just for you.',
    imageUrl: 'https://images.unsplash.com/photo-1764425172258-5b74beb62541?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    selectionMessage:
      'Star-wrapped presents and a soft cream friend — consider this your official birthday wish bundle. 🎁',
  },
  {
    id: 'teddy-stitched-heart',
    name: 'Patched Heart Bear',
    category: 'Hearts & Romance',
    caption: 'Sunny fluffy bear holding a stitched red heart next to violet blooms.',
    birthdayNote: 'Sweet, warm, and smiling right back at you.',
    imageUrl: 'https://images.unsplash.com/photo-1746086622003-34dbb6637ab6?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'A heart stitched with care and purple flowers beside it — pure warm sunshine energy! ❤️',
  },
  {
    id: 'teddy-olive-ribbon',
    name: 'Sherpa Sage Ribbon Bear',
    category: 'Ribbons & Bows',
    caption: 'Curly sherpa tan bear wearing an elegant sage-green satin bow.',
    birthdayNote: 'Timeless, minimal, and endlessly huggable.',
    imageUrl: 'https://images.unsplash.com/photo-1652501595862-1d06fe543544?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'Soft curly sherpa with a chic green bow — adorable meets effortlessly stylish. 🎀',
  },
  {
    id: 'teddy-window-pink',
    name: 'Berry Pink Skyline Bear',
    category: 'Pink & Giant',
    caption: 'Rosy magenta-pink plush keeping watch by the sunlit window.',
    birthdayNote: 'Playful pink charm with a skyline view.',
    imageUrl: 'https://images.unsplash.com/photo-1550756398-b032707ad1fb?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'A bold berry-pink bear bringing pure happy energy to the whole windowsill! 💗',
  },
  {
    id: 'teddy-meadow',
    name: 'Golden Meadow Bear',
    category: 'Classic & Cozy',
    caption: 'Soft cream plush standing tall in sunlit golden meadow grass.',
    birthdayNote: 'Warm afternoon light and wide-open joy.',
    imageUrl: 'https://images.unsplash.com/photo-1562040551-9a7242202cc2?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'Someone as adorable as you deserves the entire teddy bear collection — including a golden-hour adventure bear! 🌾',
  },
  {
    id: 'teddy-classic-brown',
    name: 'Classic Smiling Brown Bear',
    category: 'Classic & Cozy',
    caption: 'Rich cinnamon-brown teddy bear with stitched white paws and a sweet grin.',
    birthdayNote: 'The kind of timeless friend who never stops smiling.',
    imageUrl: 'https://images.unsplash.com/photo-1648311203209-da34f7d0d800?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'portrait',
    selectionMessage:
      'A classic brown bear with a smile that rivals yours — okay fine, nobody beats yours. 😊',
  },
  {
    id: 'teddy-velvet-white-red',
    name: 'Fluffy Crimson Heart Bear',
    category: 'Hearts & Romance',
    caption: 'Extra-fluffy snow-white bear with bright crimson accents on deep velvet.',
    birthdayNote: 'Bold pops of red wrapped in cloud-soft fur.',
    imageUrl: 'https://images.unsplash.com/photo-1730719500516-7c67b1a698b8?auto=format&fit=crop&w=1000&q=85',
    source: 'Unsplash',
    orientation: 'landscape',
    selectionMessage:
      'Fluffy, dramatic, and impossible to put down — certified top-tier cuddle material. ❤️',
  },
];

export function buildPerfectPairMessage(car: CarItem, teddy: TeddyItem, recipientName: string): {
  headline: string;
  body: string;
  tag: string;
} {
  return {
    headline: `The ${car.make} ${car.model} + ${teddy.name}`,
    body: `Honestly, ${recipientName}, only you could pull up in a ${car.finish} ${car.make} ${car.model} with the ${teddy.name} buckled neatly in the passenger seat. Unofficial Romance Department verdict: dangerous speed outside, softest cuddles inside — 100/10 birthday energy!`,
    tag: `${car.category} × ${teddy.category}`,
  };
}
