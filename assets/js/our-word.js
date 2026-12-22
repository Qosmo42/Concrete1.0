// Our Word — one shared five-letter word a day for Alex & Chloe.
// Same word for both of them, picked from the date, so they can compare
// notes. Pure helpers are exported so tests can check the word picking,
// guess scoring and streak logic without a DOM.

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;
export const WIN_TOKENS = 5;
export const STATE_KEY = 'our-word-state';
export const STREAK_KEY = 'our-word-streak';
export const LIVE_SESSION = '2000-01-04';

// The daily answers: common, clean, guessable five-letter words.
export const ANSWERS = [
  'heart', 'sweet', 'smile', 'dream', 'happy', 'honey', 'candy', 'roses', 'tulip', 'daisy',
  'songs', 'waltz', 'bliss', 'trust', 'crush', 'flirt', 'amour', 'sugar', 'berry', 'sunny',
  'peach', 'cupid', 'dates', 'loved', 'adore', 'angel', 'mushy', 'loves', 'magic', 'charm',
  'peace', 'laugh', 'lucky', 'brave', 'ocean', 'beach', 'cloud', 'stars', 'night', 'light',
  'music', 'dance', 'pizza', 'pasta', 'bread', 'toast', 'apple', 'grape', 'lemon', 'mango',
  'river', 'coast', 'sandy', 'waves', 'coral', 'pearl', 'shell', 'tides', 'windy', 'woods',
  'trees', 'leafy', 'puppy', 'kitty', 'bunny', 'panda', 'koala', 'tiger', 'horse', 'mouse',
  'sheep', 'goose', 'ducks', 'frogs', 'bears', 'eagle', 'shark', 'whale', 'zebra', 'camel',
  'donut', 'snack', 'cakes', 'icing', 'jelly', 'cocoa', 'latte', 'mocha', 'syrup', 'melon',
  'plums', 'kiwis', 'fries', 'chips', 'sauce', 'spice', 'yummy', 'tasty', 'fresh', 'basil',
  'chess', 'cards', 'darts', 'balls', 'hoops', 'goals', 'races', 'rides', 'swing', 'climb',
  'jumps', 'books', 'maths', 'tests', 'notes', 'ruler', 'learn', 'study', 'smart', 'brain',
  'ideas', 'words', 'today', 'daily', 'hours', 'rainy', 'storm', 'snowy', 'frost', 'muggy',
  'humid', 'proud', 'still', 'comfy', 'silly', 'goofy', 'jolly', 'merry', 'perky', 'eager',
  'cheer', 'house', 'porch', 'rooms', 'shops', 'parks', 'cafes', 'hotel', 'motel', 'cabin',
  'camps', 'hikes', 'phone', 'watch', 'rings', 'gifts', 'movie', 'shows', 'games', 'bikes',
  'plane', 'boats', 'buses', 'green', 'white', 'black', 'brown', 'ivory', 'cream', 'lilac',
  'amber', 'sings', 'plays', 'walks', 'talks', 'reads', 'draws', 'cooks', 'bakes', 'flies',
  'swims', 'sleep', 'wakes', 'yours', 'cutie', 'match', 'bride', 'groom', 'about', 'above',
  'after', 'again', 'along', 'among', 'angry', 'apart', 'asked', 'awake', 'bacon', 'badge',
];

// Every word a guess may be: the answers plus a broad set of common words.
export const VALID_WORDS = [
  'heart', 'sweet', 'smile', 'dream', 'happy', 'honey', 'candy', 'roses', 'tulip', 'daisy',
  'songs', 'waltz', 'bliss', 'trust', 'crush', 'flirt', 'amour', 'sugar', 'berry', 'sunny',
  'peach', 'cupid', 'dates', 'loved', 'adore', 'angel', 'mushy', 'loves', 'magic', 'charm',
  'peace', 'laugh', 'lucky', 'brave', 'ocean', 'beach', 'cloud', 'stars', 'night', 'light',
  'music', 'dance', 'pizza', 'pasta', 'bread', 'toast', 'apple', 'grape', 'lemon', 'mango',
  'river', 'coast', 'sandy', 'waves', 'coral', 'pearl', 'shell', 'tides', 'windy', 'woods',
  'trees', 'leafy', 'puppy', 'kitty', 'bunny', 'panda', 'koala', 'tiger', 'horse', 'mouse',
  'sheep', 'goose', 'ducks', 'frogs', 'bears', 'eagle', 'shark', 'whale', 'zebra', 'camel',
  'donut', 'snack', 'cakes', 'icing', 'jelly', 'cocoa', 'latte', 'mocha', 'syrup', 'melon',
  'plums', 'kiwis', 'fries', 'chips', 'sauce', 'spice', 'yummy', 'tasty', 'fresh', 'basil',
  'chess', 'cards', 'darts', 'balls', 'hoops', 'goals', 'races', 'rides', 'swing', 'climb',
  'jumps', 'books', 'maths', 'tests', 'notes', 'ruler', 'learn', 'study', 'smart', 'brain',
  'ideas', 'words', 'today', 'daily', 'hours', 'rainy', 'storm', 'snowy', 'frost', 'muggy',
  'humid', 'proud', 'still', 'comfy', 'silly', 'goofy', 'jolly', 'merry', 'perky', 'eager',
  'cheer', 'house', 'porch', 'rooms', 'shops', 'parks', 'cafes', 'hotel', 'motel', 'cabin',
  'camps', 'hikes', 'phone', 'watch', 'rings', 'gifts', 'movie', 'shows', 'games', 'bikes',
  'plane', 'boats', 'buses', 'green', 'white', 'black', 'brown', 'ivory', 'cream', 'lilac',
  'amber', 'sings', 'plays', 'walks', 'talks', 'reads', 'draws', 'cooks', 'bakes', 'flies',
  'swims', 'sleep', 'wakes', 'yours', 'cutie', 'match', 'bride', 'groom', 'about', 'above',
  'after', 'again', 'along', 'among', 'angry', 'apart', 'asked', 'awake', 'bacon', 'badge',
  'baker', 'balmy', 'basic', 'basin', 'basis', 'batch', 'beard', 'beast', 'began', 'begin',
  'being', 'belly', 'below', 'bench', 'birth', 'blade', 'blame', 'blank', 'blast', 'blaze',
  'blend', 'bless', 'blind', 'block', 'bloom', 'blown', 'blues', 'bluff', 'board', 'bonus',
  'boost', 'booth', 'bound', 'bowls', 'brand', 'brass', 'brick', 'brief', 'bring', 'broad',
  'broke', 'brook', 'broom', 'brush', 'buddy', 'build', 'bunch', 'buyer', 'cable', 'canoe',
  'cargo', 'carry', 'catch', 'cause', 'cease', 'chain', 'chair', 'chalk', 'chaos', 'chart',
  'chase', 'cheap', 'check', 'cheek', 'chest', 'chief', 'child', 'chill', 'choir', 'chose',
  'chunk', 'churn', 'civic', 'civil', 'claim', 'class', 'clean', 'clear', 'clerk', 'click',
  'cliff', 'clock', 'close', 'cloth', 'coach', 'colon', 'color', 'comet', 'comic', 'comma',
  'couch', 'cough', 'could', 'count', 'court', 'cover', 'crack', 'craft', 'crane', 'crazy',
  'creek', 'creep', 'crest', 'crime', 'crisp', 'cross', 'crowd', 'crown', 'crude', 'crust',
  'cubic', 'curly', 'curry', 'curve', 'cycle', 'dairy', 'dealt', 'debut', 'deeds', 'delay',
  'delta', 'dense', 'depth', 'diary', 'diner', 'dingo', 'dirty', 'disco', 'ditch', 'dizzy',
  'dozen', 'draft', 'drain', 'drama', 'drank', 'drape', 'dread', 'dress', 'dried', 'drift',
  'drill', 'drink', 'drive', 'droll', 'drone', 'drool', 'drove', 'drown', 'drums', 'dryer',
  'dusty', 'dwarf', 'dwell', 'early', 'earth', 'easel', 'eaten', 'eater', 'edges', 'eight',
  'elbow', 'elder', 'elect', 'elite', 'ember', 'empty', 'enemy', 'enjoy', 'enter', 'entry',
  'envoy', 'equal', 'equip', 'error', 'essay', 'event', 'every', 'exact', 'exams', 'excel',
  'exile', 'exist', 'extra', 'fable', 'facet', 'faint', 'fairy', 'faith', 'falls', 'false',
  'fancy', 'farms', 'fault', 'feast', 'feeds', 'feels', 'fence', 'ferry', 'fetch', 'fever',
  'fibre', 'field', 'fifth', 'fifty', 'fight', 'final', 'finch', 'fines', 'fired', 'first',
  'fists', 'fizzy', 'flame', 'flash', 'flask', 'fleet', 'flesh', 'flick', 'fling', 'flint',
  'float', 'flock', 'flood', 'floor', 'flour', 'flown', 'fluid', 'flush', 'flute', 'flyer',
  'focus', 'foggy', 'foils', 'folds', 'folks', 'foods', 'fools', 'force', 'forge', 'forks',
  'forth', 'forty', 'forum', 'found', 'frame', 'frank', 'freak', 'freed', 'frill', 'front',
  'frown', 'froze', 'fruit', 'fudge', 'fully', 'funds', 'fungi', 'funky', 'funny', 'fuzzy',
  'gains', 'gamma', 'gangs', 'gates', 'gazed', 'gears', 'gecko', 'geese', 'germs', 'ghost',
  'giant', 'girls', 'given', 'glade', 'glare', 'glass', 'gleam', 'glide', 'globe', 'gloom',
  'glory', 'glove', 'glows', 'goats', 'golds', 'golem', 'goods', 'gorge', 'grace', 'grade',
  'grain', 'grand', 'grant', 'graph', 'grasp', 'grass', 'grate', 'grave', 'gravy', 'graze',
  'great', 'greed', 'greet', 'grill', 'grins', 'grips', 'groan', 'gross', 'group', 'grove',
  'grown', 'grump', 'guard', 'guess', 'guest', 'guide', 'guild', 'gummy', 'habit', 'haiku',
  'halls', 'hands', 'handy', 'hangs', 'harsh', 'haste', 'hatch', 'hated', 'haunt', 'haven',
  'hazel', 'heads', 'heals', 'heaps', 'heard', 'heats', 'heavy', 'hedge', 'heels', 'hello',
  'helps', 'herbs', 'hides', 'highs', 'hills', 'hints', 'hired', 'hobby', 'holds', 'holes',
  'holly', 'homes', 'honor', 'horns', 'hosts', 'hound', 'hover', 'howls', 'human', 'humps',
  'hunts', 'hurry', 'hydra', 'icons', 'ideal', 'idiom', 'igloo', 'image', 'imply', 'index',
  'indie', 'inert', 'infer', 'inlet', 'inner', 'input', 'intro', 'ionic', 'irony', 'irons',
  'issue', 'items', 'jacks', 'jaded', 'japan', 'jeans', 'jewel', 'jokes', 'jones', 'karma',
  'kayak', 'keeps', 'kicks', 'kinds', 'kings', 'kiosk', 'kites', 'kneel', 'knife', 'knock',
  'knots', 'known', 'label', 'labor', 'lacks', 'laden', 'ladle', 'lakes', 'lamps', 'lands',
  'lanes', 'large', 'laser', 'lasts', 'latch', 'later', 'lawns', 'layer', 'leads', 'leaks',
  'leans', 'lease', 'least', 'leave', 'ledge', 'leeks', 'legal', 'lends', 'liars', 'licks',
  'lifts', 'limbo', 'lines', 'links', 'lions', 'lists', 'lived', 'liver', 'lives', 'llama',
  'loads', 'loans', 'lobby', 'local', 'locks', 'lodge', 'logic', 'longs', 'looks', 'loose',
  'lords', 'loses', 'lover', 'lower', 'loyal', 'lunar', 'lunch', 'lungs', 'lying', 'lyric',
  'maids', 'mails', 'mains', 'major', 'maker', 'makes', 'malls', 'mamas', 'mania', 'manly',
  'maple', 'march', 'mares', 'marks', 'marry', 'marsh', 'masks', 'mason', 'mates', 'mayor',
  'meals', 'means', 'meant', 'meats', 'medal', 'media', 'meets', 'melts', 'memos', 'mends',
  'menus', 'mercy', 'merit', 'messy', 'metal', 'meter', 'midst', 'might', 'miles', 'mills',
  'minds', 'mines', 'mints', 'minus', 'mirth', 'miser', 'mists', 'misty', 'mites', 'mixes',
  'moans', 'model', 'modem', 'modes', 'money', 'month', 'moods', 'moons', 'moose', 'moral',
  'moths', 'motor', 'motto', 'mount', 'mouth', 'moved', 'mover', 'moves', 'mower', 'mules',
  'mummy', 'munch', 'mural', 'murky', 'muses', 'musky', 'muted', 'mutts', 'nacho', 'nails',
  'naked', 'named', 'names', 'nanny', 'nasty', 'naval', 'nears', 'necks', 'needs', 'neigh',
  'nerds', 'nests', 'never', 'newer', 'newts', 'nicer', 'niche', 'nicks', 'niece', 'nines',
  'ninth', 'noble', 'nodes', 'noise', 'noisy', 'nomad', 'nooks', 'noose', 'north', 'noses',
  'notch', 'noted', 'novel', 'nudge', 'nurse', 'nylon', 'oasis', 'oaths', 'obeys', 'oddly',
  'odour', 'offal', 'offer', 'often', 'oiled', 'older', 'olive', 'omega', 'omens', 'onion',
  'onset', 'oozed', 'opals', 'opens', 'opera', 'opium', 'opted', 'optic', 'orbit', 'order',
  'organ', 'other', 'otter', 'ought', 'ounce', 'outer', 'outed', 'ovals', 'ovens', 'owned',
  'owner', 'oxide', 'ozone', 'paced', 'packs', 'pacts', 'paddy', 'pages', 'pains', 'paint',
  'pairs', 'paler', 'pales', 'palms', 'panel', 'panic', 'pansy', 'pants', 'papal', 'paper',
  'pares', 'parry', 'parts', 'party', 'paste', 'pasts', 'patch', 'paths', 'patio', 'pause',
  'paved', 'payed', 'peaks', 'peals', 'pears', 'pecan', 'pedal', 'peeks', 'peels', 'peeps',
  'peers', 'pelts', 'penal', 'pence', 'peony', 'peppy', 'perch', 'peril', 'perks', 'pesky',
  'pests', 'petal', 'phase', 'photo', 'piano', 'picks', 'piece', 'piers', 'piety', 'piles',
  'pilot', 'pinch', 'pines', 'pings', 'pints', 'pious', 'pipes', 'pique', 'pitch', 'pithy',
  'pivot', 'place', 'plaid', 'plain', 'plank', 'plans', 'plant', 'plate', 'plaza', 'plead',
  'pleas', 'plied', 'plots', 'plows', 'ploys', 'pluck', 'plugs', 'plumb', 'plume', 'plump',
  'plunk', 'poems', 'poets', 'point', 'poise', 'pokes', 'polar', 'poles', 'polls', 'ponds',
  'pools', 'poors', 'poppy', 'pores', 'ports', 'posed', 'poses', 'posse', 'posts', 'pouch',
  'pound', 'pours', 'pouts', 'power', 'prank', 'prawn', 'prays', 'preen', 'press', 'price',
  'pride', 'pried', 'prime', 'print', 'prior', 'prism', 'privy', 'prize', 'probe', 'prone',
  'proof', 'props', 'prose', 'prove', 'prowl', 'proxy', 'prune', 'psalm', 'pucks', 'puffy',
  'pulls', 'pulse', 'pumps', 'punch', 'purse', 'pushy', 'putty', 'quads', 'quail', 'quake',
  'quasi', 'queen', 'queer', 'quell', 'query', 'quest', 'queue', 'quick', 'quiet', 'quilt',
  'quirk', 'quite', 'quota', 'quote', 'rabbi', 'rabid', 'raced', 'racer', 'racks', 'radar',
  'radio', 'rafts', 'raged', 'raids', 'rails', 'rains', 'raise', 'rally', 'ralph', 'ramps',
  'ranch', 'randy', 'ranks', 'rants', 'rapid', 'rates', 'ratio', 'ratty', 'raved', 'raven',
  'rawer', 'razor', 'reach', 'react', 'ready', 'realm', 'reaps', 'rears', 'rebel', 'rebus',
  'recur', 'reeds', 'reels', 'refer', 'refit', 'regal', 'reign', 'reins', 'relax', 'relay',
  'relic', 'remit', 'renal', 'rends', 'renew', 'rents', 'repay', 'repel', 'reply', 'rerun',
  'reset', 'resin', 'rests', 'retch', 'reuse', 'revel', 'revue', 'rhyme', 'riced', 'rider',
  'ridge', 'rifle', 'right', 'rigid', 'rigor', 'riles', 'rills', 'rimes', 'rinds', 'rinse',
  'riots', 'ripen', 'riper', 'risen', 'riser', 'rises', 'risks', 'risky', 'rites', 'rival',
  'rivet', 'roach', 'roads', 'roams', 'roars', 'roast', 'robes', 'robin', 'rocks', 'rocky',
  'rodeo', 'roger', 'rogue', 'roles', 'rolls', 'roman', 'roofs', 'rooky', 'roost', 'roots',
  'roped', 'ropes', 'rosin', 'rotor', 'rough', 'round', 'rouse', 'route', 'roved', 'rover',
  'royal', 'ruble', 'ruddy', 'ruffs', 'ruins', 'ruled', 'rules', 'rummy', 'rumor', 'runes',
  'rungs', 'runny', 'runts', 'rural', 'ruses', 'rusks', 'rusty', 'sable', 'sabre', 'sacks',
  'sadly', 'sager', 'saint', 'salad', 'sales', 'salon', 'salsa', 'salts', 'salty', 'salve',
  'samba', 'sands', 'santa', 'sappy', 'saris', 'sassy', 'satyr', 'saucy', 'sauna', 'saute',
  'saved', 'saver', 'saves', 'savor', 'savvy', 'sawed', 'saxes', 'scald', 'scale', 'scalp',
  'scaly', 'scamp', 'scans', 'scant', 'scare', 'scarf', 'scene', 'scent', 'scoff', 'scold',
  'scone', 'scoop', 'scope', 'score', 'scorn', 'scour', 'scout', 'scowl', 'scrap', 'scree',
  'screw', 'scrip', 'scrub', 'scull', 'seals', 'seams', 'seats', 'sedan', 'seeds', 'seeks',
  'seems', 'seers', 'segue', 'seize', 'semen', 'sends', 'sense', 'serif', 'serum', 'serve',
  'setup', 'seven', 'sever', 'sewed', 'sewer', 'shack', 'shade', 'shady', 'shaft', 'shake',
  'shaky', 'shale', 'shall', 'shame', 'shank', 'shape', 'shard', 'share', 'sharp', 'shave',
  'shawl', 'shear', 'sheds', 'sheer', 'sheet', 'sheik', 'shelf', 'shift', 'shine', 'shiny',
  'ships', 'shirt', 'shock', 'shoes', 'shook', 'shore', 'short', 'shout', 'shove', 'shown',
  'shred', 'shrew', 'shrub', 'shrug', 'shuck', 'shuns', 'shunt', 'shush', 'shuts', 'shyly',
  'sicks', 'sided', 'sides', 'siege', 'sieve', 'sighs', 'sight', 'sigma', 'signs', 'silks',
  'silts', 'since', 'sines', 'singe', 'sinks', 'siren', 'sissy', 'sites', 'sixth', 'sixty',
  'sized', 'sizes', 'skate', 'skein', 'skews', 'skids', 'skied', 'skier', 'skies', 'skill',
  'skimp', 'skins', 'skips', 'skirt', 'skull', 'skunk', 'skype', 'slabs', 'slack', 'slain',
  'slams', 'slant', 'slaps', 'slash', 'slate', 'slave', 'sleds', 'sleek', 'sleet', 'slept',
  'slice', 'slick', 'slide', 'slime', 'slims', 'slimy', 'sling', 'slink', 'slips', 'slits',
  'slobs', 'slogs', 'slope', 'slops', 'slosh', 'slots', 'slows', 'slugs', 'slump', 'slums',
  'slung', 'slurs', 'slyly', 'smack', 'small', 'smash', 'smear', 'smell', 'smelt', 'smirk',
  'smite', 'smith', 'smock', 'smoke', 'smoky', 'smote', 'snail', 'snake', 'snaky', 'snaps',
  'snare', 'snarl', 'sneak', 'sneer', 'snide', 'sniff', 'snipe', 'snips', 'snobs', 'snood',
  'snoop', 'snore', 'snort', 'snout', 'snuck', 'snuff', 'soaks', 'soaps', 'soapy', 'soars',
  'sober', 'socks', 'sodas', 'soggy', 'solar', 'soled', 'soles', 'solid', 'solve', 'sonar',
  'sonic', 'sooty', 'soppy', 'sores', 'sorry', 'sorts', 'souls', 'sound', 'soups', 'soupy',
  'sours', 'south', 'sowed', 'space', 'spade', 'spake', 'spank', 'spans', 'spare', 'spark',
  'spasm', 'spawn', 'speak', 'spear', 'speck', 'speed', 'spell', 'spelt', 'spend', 'spent',
  'spicy', 'spied', 'spies', 'spill', 'spilt', 'spine', 'spins', 'spiny', 'spire', 'spite',
  'spits', 'spoil', 'spoke', 'spoof', 'spook', 'spool', 'spoon', 'spore', 'sport', 'spots',
  'spout', 'spray', 'spree', 'sprig', 'spunk', 'spurn', 'spurs', 'spurt', 'squad', 'squat',
  'squib', 'squid', 'stack', 'staff', 'stage', 'staid', 'stain', 'stair', 'stake', 'stale',
  'stalk', 'stall', 'stamp', 'stand', 'stank', 'staph', 'stare', 'stark', 'start', 'stash',
  'state', 'stave', 'stays', 'stead', 'steak', 'steal', 'steam', 'steed', 'steel', 'steep',
  'steer', 'stein', 'stern', 'stews', 'stick', 'stiff', 'sting', 'stink', 'stint', 'stirs',
  'stock', 'stoic', 'stoke', 'stole', 'stomp', 'stone', 'stony', 'stood', 'stool', 'stoop',
  'stops', 'store', 'story', 'stout', 'stove', 'stows', 'strap', 'straw', 'stray', 'strew',
  'stria', 'strip', 'strop', 'strut', 'stuck', 'studs', 'stuff', 'stump', 'stung', 'stunk',
  'stuns', 'stunt', 'style', 'suave', 'sucks', 'suing', 'suite', 'sulky', 'sully', 'super',
  'surge', 'surly', 'sushi', 'swabs', 'swags', 'swain', 'swami', 'swamp', 'swank', 'swans',
  'swaps', 'sward', 'swarm', 'swash', 'swath', 'sways', 'swear', 'sweat', 'sweep', 'swell',
  'swept', 'swift', 'swigs', 'swine', 'swirl', 'swish', 'swiss', 'swoop', 'sword', 'swore',
  'sworn', 'swung', 'sylph', 'synod', 'tabby', 'table', 'taboo', 'tacks', 'tacky', 'tacos',
  'taffy', 'tails', 'taint', 'taken', 'takes', 'tales', 'tally', 'talon', 'tamer', 'tames',
  'tango', 'tanks', 'taped', 'tapes', 'tardy', 'tares', 'tarns', 'tarot', 'tarry', 'tarts',
  'tasks', 'taste', 'tatty', 'taunt', 'tawny', 'taxed', 'taxes', 'taxis', 'teach', 'teaks',
  'teals', 'teams', 'tears', 'tease', 'techs', 'teeth', 'tells', 'tempo', 'temps', 'tempt',
  'tenor', 'tents', 'terms', 'terns', 'terra', 'terse', 'tetra', 'texts', 'thank', 'thaws',
  'theft', 'their', 'theme', 'there', 'these', 'theta', 'thick', 'thief', 'thigh', 'thing',
  'think', 'third', 'thorn', 'those', 'three', 'threw', 'throb', 'thrum', 'thuds', 'thugs',
  'thumb', 'thump', 'thyme', 'tiara', 'ticks', 'tidal', 'tiers', 'tight', 'tilde', 'tiles',
  'tilts', 'timed', 'timer', 'times', 'timid', 'tints', 'tipsy', 'tired', 'tires', 'title',
  'toads', 'toddy', 'toffs', 'toils', 'token', 'tolls', 'tombs', 'tomes', 'tonal', 'toned',
  'tones', 'tongs', 'tonic', 'tools', 'tooth', 'topaz', 'topic', 'torch', 'torso', 'torts',
  'torus', 'total', 'totem', 'touch', 'tough', 'tours', 'touts', 'towel', 'tower', 'towns',
  'toxic', 'toyed', 'trace', 'track', 'tract', 'trade', 'trail', 'train', 'trait', 'tramp',
  'traps', 'trash', 'trawl', 'trays', 'tread', 'treat', 'treed', 'treks', 'trend', 'tress',
  'triad', 'trial', 'tribe', 'trick', 'tried', 'tries', 'trill', 'trims', 'trios', 'tripe',
  'trips', 'trite', 'troll', 'troop', 'trope', 'trots', 'trout', 'trove', 'truce', 'truck',
  'truer', 'truly', 'trump', 'trunk', 'truss', 'truth', 'tryst', 'tubas', 'tubes', 'tucks',
  'tufts', 'tulle', 'tummy', 'tumor', 'tuned', 'tuner', 'tunes', 'tunic', 'turbo', 'turfs',
  'turks', 'turns', 'tusks', 'tutor', 'tuxes', 'twang', 'tweak', 'tweed', 'twice', 'twigs',
  'twine', 'twins', 'twirl', 'twist', 'twits', 'tying', 'typed', 'types', 'udder', 'ulcer',
  'ultra', 'umbel', 'umbra', 'unapt', 'uncle', 'uncut', 'under', 'undue', 'unfit', 'unify',
  'union', 'unite', 'units', 'unity', 'unlit', 'unmet', 'untie', 'until', 'unwed', 'unzip',
  'upend', 'upped', 'upper', 'upset', 'urban', 'urged', 'urges', 'usage', 'users', 'usher',
  'using', 'usual', 'usurp', 'utile', 'utter', 'vague', 'vails', 'vales', 'valid', 'valor',
  'value', 'valve', 'vamps', 'vanes', 'vaped', 'vapor', 'vases', 'vault', 'veils', 'veins',
  'veldt', 'velum', 'venal', 'vents', 'venue', 'verbs', 'verge', 'verse', 'verso', 'verve',
  'vests', 'vetch', 'vexed', 'vexes', 'vials', 'vibes', 'vicar', 'video', 'views', 'vigil',
  'villa', 'vines', 'vinyl', 'viola', 'viper', 'viral', 'virus', 'visas', 'vises', 'visit',
  'visor', 'vista', 'vital', 'vivid', 'vixen', 'vocal', 'vodka', 'vogue', 'voice', 'voids',
  'voila', 'volts', 'voted', 'voter', 'votes', 'vowed', 'vowel', 'vower', 'vying', 'wacky',
  'wader', 'wades', 'wafer', 'waged', 'wager', 'wages', 'wagon', 'waist', 'waits', 'waive',
  'waked', 'waken', 'walls', 'wands', 'waned', 'wanes', 'wants', 'wards', 'wares', 'warms',
  'warns', 'warps', 'warts', 'wasps', 'waste', 'water', 'watts', 'waxed', 'waxes', 'waxen',
  'weary', 'weave', 'wedge', 'weeds', 'weedy', 'weeks', 'weepy', 'weigh', 'weird', 'welch',
  'welds', 'wells', 'welts', 'wench', 'wends', 'wests', 'whams', 'wharf', 'whats', 'wheal',
  'wheat', 'wheel', 'whelp', 'whens', 'where', 'which', 'whiff', 'while', 'whims', 'whine',
  'whips', 'whirl', 'whirr', 'whisk', 'whist', 'whits', 'whole', 'whoop', 'whose', 'wicks',
  'widen', 'wider', 'widow', 'width', 'wield', 'wilds', 'wiles', 'wills', 'wilts', 'wimps',
  'wince', 'winch', 'winds', 'wines', 'wings', 'winks', 'winos', 'wiped', 'wiper', 'wipes',
  'wired', 'wires', 'wiser', 'wises', 'wisps', 'witty', 'wives', 'wizen', 'woken', 'wolfs',
  'woman', 'women', 'wombs', 'wonky', 'woody', 'wooed', 'woofs', 'wools', 'wooly', 'wordy',
  'works', 'world', 'worms', 'worry', 'worse', 'worth', 'wound', 'woven', 'wowed', 'wraps',
  'wrath', 'wreak', 'wreck', 'wrest', 'wring', 'wrist', 'write', 'wrong', 'wrote', 'wrung',
  'yacht', 'yacks', 'yahoo', 'yanks', 'yards', 'yarns', 'yawed', 'yawls', 'yawns', 'yearn',
  'years', 'yeast', 'yells', 'yelps', 'yield', 'yodel', 'yogas', 'yokes', 'yolks', 'young',
  'youth', 'yowls', 'yucca', 'zeals', 'zeros', 'zests', 'zesty', 'zincs', 'zines', 'zings',
  'zippy', 'zonal', 'zones', 'zooms', 'zulus',
];

// --- Pure helpers ---

const VALID_SET = new Set(VALID_WORDS);

export function isValidGuess(word) {
  return typeof word === 'string' && word.length === WORD_LENGTH && VALID_SET.has(word.toLowerCase());
}

// FNV-1a hash, the same idea as photo-of-the-day: a date always maps to
// the same word, so Alex and Chloe get the same puzzle each day.
export function hashString(str) {
  var hash = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

// The day's word, from a 'YYYY-MM-DD' key.
export function pickWordForDate(dateKey) {
  return ANSWERS[hashString(dateKey) % ANSWERS.length];
}

// Local 'YYYY-MM-DD' for a Date (defaults to now).
export function todayKey(date) {
  var d = date || new Date();
  var month = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + month + '-' + day;
}

// Whole days since the epoch, for streak maths.
export function dayNumber(dateKey) {
  var parts = dateKey.split('-');
  return Math.floor(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86400000);
}

export function isYesterday(prevKey, dateKey) {
  if (!prevKey || !dateKey) return false;
  return dayNumber(dateKey) - dayNumber(prevKey) === 1;
}

var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '2026-11-30' -> '30 Nov 2026'.
export function formatDateKey(dateKey) {
  var parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  var month = MONTHS[Number(parts[1]) - 1];
  if (!month) return dateKey;
  return Number(parts[2]) + ' ' + month + ' ' + parts[0];
}

// Score one guess against the answer, Wordle-style: 'correct' (right letter,
// right spot), 'present' (in the word, wrong spot), 'absent'. Repeated
// letters are capped by how many times they appear in the answer, so a
// guess with two E's against an answer with one E scores one 'present'
// at most (after any 'correct' E is counted first).
export function evaluateGuess(guess, answer) {
  var g = guess.toLowerCase();
  var a = answer.toLowerCase();
  var result = Array(WORD_LENGTH).fill('absent');
  var remaining = {};

  for (var i = 0; i < WORD_LENGTH; i++) {
    if (g[i] === a[i]) {
      result[i] = 'correct';
    } else {
      remaining[a[i]] = (remaining[a[i]] || 0) + 1;
    }
  }

  for (var j = 0; j < WORD_LENGTH; j++) {
    if (result[j] === 'correct') continue;
    if (remaining[g[j]] > 0) {
      result[j] = 'present';
      remaining[g[j]] -= 1;
    }
  }

  return result;
}

var SHARE_TILE = { correct: '🟩', present: '🟨', absent: '⬜' };

// The shareable grid, e.g. "Our Word — 30 Nov 2026\n3/6\n🟩🟨⬜⬜⬜\n…".
export function buildShareGrid(guesses, answer, dateKey) {
  var won = guesses.length > 0 && guesses[guesses.length - 1].toLowerCase() === answer.toLowerCase();
  var score = won ? String(guesses.length) + '/' + MAX_GUESSES : 'X/' + MAX_GUESSES;
  var lines = ['Our Word — ' + formatDateKey(dateKey), score, ''];

  guesses.forEach(function (guess) {
    lines.push(evaluateGuess(guess, answer).map(function (s) {
      return SHARE_TILE[s];
    }).join(''));
  });

  lines.push('', '💙🩷 Chloe & Alex');
  return lines.join('\n');
}

// --- Streak + saved state (localStorage) ---

export function emptyStreak() {
  return { current: 0, best: 0, lastWonDate: null };
}

export function loadStreak(storage) {
  try {
    var raw = storage.getItem(STREAK_KEY);
    if (!raw) return emptyStreak();

    var parsed = JSON.parse(raw);
    return {
      current: Number(parsed.current) || 0,
      best: Number(parsed.best) || 0,
      lastWonDate: typeof parsed.lastWonDate === 'string' ? parsed.lastWonDate : null,
    };
  } catch (e) {
    return emptyStreak();
  }
}

export function saveStreak(storage, streak) {
  try {
    storage.setItem(STREAK_KEY, JSON.stringify(streak));
  } catch (e) {
    /* Streak is a nice-to-have; keep playing if storage fails. */
  }
}

// A win today: keep the streak going only when yesterday was also a win.
export function recordWin(streak, dateKey) {
  var next = {
    current: streak.current,
    best: streak.best,
    lastWonDate: streak.lastWonDate
  };

  if (next.lastWonDate === dateKey) return next; // already counted today

  next.current = isYesterday(next.lastWonDate, dateKey) ? next.current + 1 : 1;
  next.best = Math.max(next.best, next.current);
  next.lastWonDate = dateKey;
  return next;
}

// A loss today breaks the streak.
export function recordLoss(streak) {
  return { current: 0, best: streak.best, lastWonDate: streak.lastWonDate };
}

export function emptyState(dateKey) {
  return { date: dateKey, guesses: [], status: 'playing' };
}

// Today's saved game, or a fresh one when the day (or the data) changed.
export function loadState(storage, dateKey) {
  try {
    var raw = storage.getItem(STATE_KEY);
    if (!raw) return emptyState(dateKey);

    var parsed = JSON.parse(raw);
    if (parsed.date !== dateKey) return emptyState(dateKey);
    if (!Array.isArray(parsed.guesses)) return emptyState(dateKey);

    var guesses = parsed.guesses.filter(function (g) {
      return typeof g === 'string' && g.length === WORD_LENGTH;
    }).slice(0, MAX_GUESSES);

    var status = parsed.status === 'won' || parsed.status === 'lost' ? parsed.status : 'playing';
    if (status === 'playing' && guesses.length >= MAX_GUESSES) status = 'lost';

    return { date: dateKey, guesses: guesses, status: status };
  } catch (e) {
    return emptyState(dateKey);
  }
}

export function saveState(storage, state) {
  try {
    storage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (e) {
    /* Progress is a nice-to-have; keep playing if storage fails. */
  }
}

// --- Page wiring (browser only) ---

if (typeof document !== 'undefined') {
  (function () {
    var boardEl = document.getElementById('wordBoard');
    if (!boardEl) return;

    var keyboardEl = document.getElementById('wordKeyboard');
    var statusEl = document.getElementById('wordStatus');
    var tokenEl = document.getElementById('tokenCount');
    var streakEl = document.getElementById('streakCount');
    var bestEl = document.getElementById('bestStreak');
    var shareBtn = document.getElementById('wordShare');
    var wordDateEl = document.getElementById('wordDate');
    var confettiEl = document.getElementById('wordConfetti');

    var user = 'Unknown';
    try {
      user = localStorage.getItem('charlotte-user') || 'Unknown';
    } catch (e) {}

    var dateKey = todayKey();
    var answer = pickWordForDate(dateKey);

    if (wordDateEl) wordDateEl.textContent = formatDateKey(dateKey);

    var state = loadState(localStorage, dateKey);
    var streak = loadStreak(localStorage);
    var current = ''; // letters typed for the row in progress
    var over = state.status !== 'playing';
    var tokenBalance = 0;
    var pendingTokens = 0;
    var flushTimer = null;
    var tiles = [];
    var keys = {};

    // Live sharing: each player's guesses for today live in the room,
    // so the other phone sees them as they happen. If the room has not
    // been updated with the live game yet, the page keeps today's
    // on-this-device game and the other player's progress stays hidden.
    var live = false;
    var livePlayers = {};
    var online = [];
    var wordSocket = null;
    var wordPingTimer = null;
    var wordReconnectTimer = null;
    var theirEl = document.getElementById('wordTheirProgress');

    function updateTokenCount() {
      if (tokenEl) tokenEl.textContent = tokenBalance;
    }

    function flushTokens() {
      if (pendingTokens <= 0) return;

      var amount = pendingTokens;
      pendingTokens = 0;

      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }

      fetch('/api/question-room', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'playful-award',
          user: user,
          amount: Math.min(amount, 50)
        })
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (j) {
          if (j && j.state) {
            tokenBalance = j.state.tokens[user] || 0;
            updateTokenCount();
          }
        })
        .catch(function () {
          pendingTokens += amount;
        }); // re-queue on failure
    }

    function scheduleFlush() {
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = setTimeout(flushTokens, 800);
    }

    function addTokens(n) {
      tokenBalance += n;
      pendingTokens += n;
      updateTokenCount();
      scheduleFlush();
    }

    function loadTokens() {
      fetch('/api/question-room?view=playful-state', { cache: 'no-store' })
        .then(function (r) {
          return r.json();
        })
        .then(function (s) {
          tokenBalance = (s.tokens && s.tokens[user]) || 0;
          updateTokenCount();
        })
        .catch(function () {});
    }

    loadTokens();
    window.addEventListener('beforeunload', flushTokens);

    function renderStreak() {
      if (streakEl) streakEl.textContent = streak.current;
      if (bestEl) bestEl.textContent = streak.best;
    }

    // How the other player is doing today, live. Only shows while the
    // room is sharing the game.
    function renderTheirProgress() {
      if (!theirEl) return;
      if (!live) {
        theirEl.textContent = '';
        return;
      }

      var other = user === 'Alex' ? 'Chloe' : 'Alex';
      var theirs = livePlayers[other];

      if (!theirs) {
        theirEl.textContent = '';
        return;
      }

      var onlineNow = online.indexOf(other) >= 0;
      var suffix = onlineNow ? ' · online now' : '';

      if (theirs.status === 'won') {
        theirEl.textContent = other + ' got it in ' + theirs.guesses.length + ' 🎉' + suffix;
      } else if (theirs.status === 'lost') {
        theirEl.textContent = other + ' didn’t get today’s word.' + suffix;
      } else if (theirs.guesses.length > 0) {
        theirEl.textContent = other + ' has ' + theirs.guesses.length +
          (theirs.guesses.length === 1 ? ' guess' : ' guesses') + ' so far.' + suffix;
      } else {
        theirEl.textContent = onlineNow
          ? other + ' is here — they haven’t guessed yet.'
          : other + ' hasn’t played today yet.';
      }
    }

    // Clear every tile and key, then paint today's saved guesses again.
    function repaintBoard() {
      for (var r = 0; r < MAX_GUESSES; r++) {
        for (var c = 0; c < WORD_LENGTH; c++) {
          var tile = tiles[r][c];
          tile.textContent = '';
          tile.classList.remove('correct', 'present', 'absent', 'filled');
        }
      }

      Object.keys(keys).forEach(function (letter) {
        keys[letter].classList.remove('correct', 'present', 'absent');
      });

      state.guesses.forEach(function (guess, i) {
        paintRow(i, guess);
      });

      paintCurrentRow();
    }

    // Take the room's shared game as the truth: our guesses and streak,
    // and the other player's progress.
    function applyServerWord(data) {
      if (!data || !data.players) return;

      livePlayers = data.players;

      if (data.streaks && data.streaks[user]) {
        streak = {
          current: Number(data.streaks[user].current) || 0,
          best: Number(data.streaks[user].best) || 0,
          lastWonDate: typeof data.streaks[user].lastWonDate === 'string'
            ? data.streaks[user].lastWonDate
            : null
        };
        renderStreak();
      }

      var mine = livePlayers[user] || { guesses: [], status: 'playing' };

      if (
        JSON.stringify(mine.guesses) !== JSON.stringify(state.guesses) ||
        mine.status !== state.status
      ) {
        state = {
          date: dateKey,
          guesses: mine.guesses.slice(),
          status: mine.status
        };

        current = '';
        repaintBoard();
        over = state.status !== 'playing';

        if (state.status === 'won') {
          if (statusEl) {
            statusEl.textContent = 'Already solved today in ' + state.guesses.length +
              ' — come back tomorrow for a new word.';
          }
          showShare();
        } else if (state.status === 'lost') {
          if (statusEl) {
            statusEl.textContent = 'Today’s word was ' + answer.toUpperCase() +
              '. Come back tomorrow for a new one.';
          }
          showShare();
        }
      }

      renderTheirProgress();
    }

    async function loadLiveState() {
      try {
        var response = await fetch('/api/question-room?view=our-word', { cache: 'no-store' });
        var json = await response.json();

        if (!response.ok) throw new Error(json.error || 'Live game unavailable');

        live = true;
        online = Array.isArray(json.online) ? json.online : [];
        applyServerWord(json);
        connectWord();
      } catch (error) {
        // The room has not been updated yet: keep today's
        // on-this-device game, with no live progress shown.
        live = false;
      }
    }

    function connectWord() {
      var protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';

      wordSocket = new WebSocket(
        protocol + '//' + location.host +
        '/api/question-room?user=' + encodeURIComponent(user) +
        '&sessionDate=' + LIVE_SESSION
      );

      wordSocket.onmessage = function (event) {
        var message;

        try {
          message = JSON.parse(event.data);
        } catch (e) {
          return;
        }

        if (message.type === 'our-word') {
          applyServerWord(message);
        } else if (
          message.type === 'state' &&
          message.sessionDate === LIVE_SESSION &&
          Array.isArray(message.online)
        ) {
          online = message.online;
          renderTheirProgress();
        }
      };

      wordSocket.onopen = function () {
        clearTimeout(wordReconnectTimer);

        wordPingTimer = setInterval(function () {
          if (wordSocket.readyState === WebSocket.OPEN) {
            wordSocket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      wordSocket.onclose = function () {
        clearInterval(wordPingTimer);
        wordReconnectTimer = setTimeout(connectWord, 2500);
      };
    }

    // Build the 6x5 board.
    for (var r = 0; r < MAX_GUESSES; r++) {
      var rowEl = document.createElement('div');
      rowEl.className = 'word-row';
      tiles[r] = [];

      for (var c = 0; c < WORD_LENGTH; c++) {
        var tile = document.createElement('div');
        tile.className = 'word-tile';
        rowEl.appendChild(tile);
        tiles[r][c] = tile;
      }

      boardEl.appendChild(rowEl);
    }

    // On-screen keyboard.
    ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].forEach(function (letters, i) {
      var kbRow = document.createElement('div');
      kbRow.className = 'word-kb-row';

      if (i === 2) {
        var enter = document.createElement('button');
        enter.type = 'button';
        enter.className = 'word-key wide';
        enter.textContent = 'ENTER';
        enter.addEventListener('click', function () {
          handleKey('ENTER');
        });
        kbRow.appendChild(enter);
      }

      letters.split('').forEach(function (letter) {
        var key = document.createElement('button');
        key.type = 'button';
        key.className = 'word-key';
        key.textContent = letter;
        key.setAttribute('aria-label', 'Letter ' + letter);
        key.addEventListener('click', function () {
          handleKey(letter);
        });
        kbRow.appendChild(key);
        keys[letter] = key;
      });

      if (i === 2) {
        var back = document.createElement('button');
        back.type = 'button';
        back.className = 'word-key wide';
        back.textContent = '⌫';
        back.setAttribute('aria-label', 'Delete');
        back.addEventListener('click', function () {
          handleKey('BACKSPACE');
        });
        kbRow.appendChild(back);
      }

      keyboardEl.appendChild(kbRow);
    });

    document.addEventListener('keydown', function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      var key = event.key.toUpperCase();
      if (
        key === 'ENTER' ||
        key === 'BACKSPACE' ||
        (key.length === 1 && key >= 'A' && key <= 'Z')
      ) {
        handleKey(key);
      }
    });

    function paintRow(rowIndex, guess) {
      var scores = evaluateGuess(guess, answer);

      for (var c = 0; c < WORD_LENGTH; c++) {
        var tile = tiles[rowIndex][c];
        tile.textContent = guess[c].toUpperCase();
        tile.classList.add(scores[c]);

        var key = keys[guess[c].toUpperCase()];
        if (key) {
          // Green beats yellow beats grey on the keyboard.
          if (scores[c] === 'correct') {
            key.classList.add('correct');
          } else if (scores[c] === 'present' && !key.classList.contains('correct')) {
            key.classList.add('present');
          } else if (
            scores[c] === 'absent' &&
            !key.classList.contains('correct') &&
            !key.classList.contains('present')
          ) {
            key.classList.add('absent');
          }
        }
      }
    }

    function paintCurrentRow() {
      var rowIndex = state.guesses.length;

      for (var c = 0; c < WORD_LENGTH; c++) {
        tiles[rowIndex][c].textContent = current[c] ? current[c].toUpperCase() : '';
        tiles[rowIndex][c].classList.toggle('filled', !!current[c]);
      }
    }

    function shakeRow(rowIndex) {
      var row = boardEl.children[rowIndex];
      if (!row) return;

      row.classList.remove('shake');
      void row.offsetWidth; // restart the shake animation
      row.classList.add('shake');
    }

    var CONFETTI_EMOJI = ['🎉', '✨', '💙', '🩷', '⭐', '💫'];

    function launchConfetti() {
      if (!confettiEl) return;

      confettiEl.innerHTML = '';

      for (var i = 0; i < 26; i++) {
        var piece = document.createElement('span');
        piece.textContent = CONFETTI_EMOJI[i % CONFETTI_EMOJI.length];
        piece.style.left = (Math.random() * 100).toFixed(1) + '%';
        piece.style.fontSize = (14 + Math.random() * 12).toFixed(0) + 'px';
        piece.style.animationDuration = (1.8 + Math.random() * 1.2).toFixed(2) + 's';
        piece.style.animationDelay = (Math.random() * 0.5).toFixed(2) + 's';
        confettiEl.appendChild(piece);
      }

      setTimeout(function () {
        if (confettiEl) confettiEl.innerHTML = '';
      }, 3600);
    }

    function showShare() {
      if (shareBtn) shareBtn.style.display = '';
    }

    function endGame(won) {
      over = true;

      if (won) {
        state.status = 'won';

        // Live: the room already moved the streak when the winning
        // guess landed. Local: keep today's on-device streak.
        if (!live) {
          streak = recordWin(streak, dateKey);
          saveStreak(localStorage, streak);
        }

        renderStreak();
        addTokens(WIN_TOKENS);
        launchConfetti();

        if (statusEl) {
          statusEl.textContent = 'You got it in ' + state.guesses.length +
            ' — +' + WIN_TOKENS +
            ' tokens! 🎉 Same word for both of you today, so go compare.';
        }
      } else {
        state.status = 'lost';

        if (!live) {
          streak = recordLoss(streak);
          saveStreak(localStorage, streak);
        }

        renderStreak();

        if (statusEl) {
          statusEl.textContent = 'Out of guesses — today\'s word was ' +
            answer.toUpperCase() + '. Come back tomorrow for a new one.';
        }
      }

      if (!live) saveState(localStorage, state);
      showShare();
    }

    var submitting = false;

    async function submitGuess() {
      if (over || submitting) return;

      if (current.length < WORD_LENGTH) {
        if (statusEl) statusEl.textContent = 'Not enough letters yet.';
        shakeRow(state.guesses.length);
        return;
      }

      var guess = current.toLowerCase();

      if (!isValidGuess(guess)) {
        if (statusEl) statusEl.textContent = 'Not in the word list — try another word.';
        shakeRow(state.guesses.length);
        return;
      }

      var rowIndex = state.guesses.length;
      var statusAfter = guess === answer
        ? 'won'
        : (state.guesses.length + 1 >= MAX_GUESSES ? 'lost' : 'playing');

      if (live) {
        // The room saves the guess first, so a guess can never land on
        // this phone without landing for both of us.
        submitting = true;

        try {
          var response = await fetch('/api/question-room', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              action: 'our-word-guess',
              user: user,
              guess: guess,
              status: statusAfter
            })
          });

          var json = await response.json();
          if (!response.ok) throw new Error(json.error || 'Could not save that guess.');

          state.guesses.push(guess);
          state.status = statusAfter;
          current = '';
          paintRow(rowIndex, guess);
          applyServerWord(json);

          if (statusAfter === 'won') {
            endGame(true);
          } else if (statusAfter === 'lost') {
            endGame(false);
          } else if (statusEl) {
            statusEl.textContent = 'Guess ' + (state.guesses.length + 1) +
              ' of ' + MAX_GUESSES + ' — keep going!';
          }
        } catch (error) {
          if (statusEl) statusEl.textContent = error.message;
          shakeRow(rowIndex);
        } finally {
          submitting = false;
        }

        return;
      }

      state.guesses.push(guess);
      paintRow(rowIndex, guess);
      current = '';
      saveState(localStorage, state);

      if (guess === answer) {
        endGame(true);
      } else if (state.guesses.length >= MAX_GUESSES) {
        endGame(false);
      } else if (statusEl) {
        statusEl.textContent = 'Guess ' + (state.guesses.length + 1) +
          ' of ' + MAX_GUESSES + ' — keep going!';
      }
    }

    function handleKey(key) {
      if (over) return;

      if (key === 'ENTER') {
        submitGuess();
      } else if (key === 'BACKSPACE') {
        current = current.slice(0, -1);
        paintCurrentRow();
      } else if (current.length < WORD_LENGTH) {
        current += key.toLowerCase();
        paintCurrentRow();
      }
    }

    function shareGrid() {
      var text = buildShareGrid(state.guesses, answer, dateKey);

      function done() {
        if (statusEl) {
          statusEl.textContent = 'Copied! Send it to the other one and compare. 💙🩷';
        }
      }

      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();

        try {
          document.execCommand('copy');
          done();
        } catch (e) {
          if (statusEl) {
            statusEl.textContent = 'Copy didn\'t work — here is your grid:\n' + text;
          }
        }

        document.body.removeChild(ta);
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else {
        fallback();
      }
    }

    if (shareBtn) {
      shareBtn.addEventListener('click', shareGrid);
    }

    // Restore today's saved guesses (a refresh mid-game picks up where it left off).
    state.guesses.forEach(function (guess, i) {
      paintRow(i, guess);
    });

    renderStreak();
    loadLiveState();

    if (state.status === 'won') {
      over = true;
      if (statusEl) {
        statusEl.textContent = 'Already solved today in ' + state.guesses.length +
          ' — come back tomorrow for a new word.';
      }
      showShare();
    } else if (state.status === 'lost') {
      over = true;
      if (statusEl) {
        statusEl.textContent = 'Today\'s word was ' + answer.toUpperCase() +
          '. Come back tomorrow for a new one.';
      }
      showShare();
    } else if (state.guesses.length > 0 && statusEl) {
      statusEl.textContent = 'Welcome back — guess ' + (state.guesses.length + 1) +
        ' of ' + MAX_GUESSES + '.';
    }
  })();
}
