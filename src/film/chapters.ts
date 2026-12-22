export type ChapterId =
  | 'prologue'
  | 'search'
  | 'gmail'
  | 'maps'
  | 'translate'
  | 'youtube'
  | 'chrome'
  | 'android'
  | 'photos'
  | 'opensource'
  | 'cloud'
  | 'pixel'
  | 'nest'
  | 'waymo'
  | 'deepmind'
  | 'quantum'
  | 'energy'
  | 'ai'
  | 'finale';

export type EraGroup = 'all' | 'foundations' | 'media' | 'hardware' | 'frontiers';

export interface FilmChapter {
  id: ChapterId;
  index: string;
  title: string;
  shortLabel: string;
  year: string;
  eraLabel: string;
  eraGroup: Exclude<EraGroup, 'all'>;
  start: number;
  end: number;
  accent: string;
  image: string;
  headline: string;
  summary: string;
  longStory: string;
  breakthrough: string;
  subProjects: string[];
  metric: string;
  metricDetail: string;
  connectsFrom?: ChapterId;
  connectsTo?: ChapterId;
  bridgeNote?: string;
}

export const TOTAL_DURATION = 160.0;

export const GOOGLE_COLORS = {
  blue: '#4285F4',
  red: '#EA4335',
  yellow: '#FBBC04',
  green: '#34A853',
} as const;

export const FILM_CHAPTERS: FilmChapter[] = [
  {
    id: 'prologue',
    index: '00',
    title: 'Origin',
    shortLabel: '1996',
    year: '1996',
    eraLabel: 'The First Spark',
    eraGroup: 'foundations',
    start: 0.0,
    end: 8.0,
    accent: GOOGLE_COLORS.yellow,
    image: '/src/assets/images/scene_origin_garage_1797761216529.jpg',
    headline: 'Every leap begins with a single question.',
    summary:
      'From Stanford’s BackRub research project to a quiet Menlo Park garage, the mission took shape: bring clarity to a rapidly expanding web.',
    longStory:
      'In 1996, Stanford graduate students Larry Page and Sergey Brin began analyzing the web’s link graph on borrowed workstations and custom-wired hard drives. By measuring how pages cited one another, they realized relevance lived inside the collective structure of human curiosity itself. Two years later, Google incorporated inside a suburban garage in Menlo Park, California.',
    breakthrough: 'Link-based citation ranking (BackRub → PageRank)',
    subProjects: ['BackRub', 'Menlo Park Garage', 'Early Web Crawler', 'Stanford CS'],
    metric: '1996',
    metricDetail: 'First crawl of the modern web',
    connectsTo: 'search',
    bridgeNote: 'Link graph evolves into Search',
  },
  {
    id: 'search',
    index: '01',
    title: 'Search',
    shortLabel: 'Search',
    year: '1998',
    eraLabel: 'Information at Speed',
    eraGroup: 'foundations',
    start: 8.0,
    end: 17.0,
    accent: GOOGLE_COLORS.blue,
    image: '/src/assets/images/scene_search_datacenter_1797761216698.jpg',
    headline: 'Organize the world’s information.',
    summary:
      'PageRank turned scattered hyperlinks into a living constellation of knowledge, delivering instant answers across languages and devices.',
    longStory:
      'In an era of cluttered portals, Google offered a quiet white box and astonishing speed. Over the following decades, Search expanded from keywords into semantic understanding — adding Knowledge Graph, Google Scholar, Books, Voice Search, Google Lens visual queries, and AI-powered overviews across trillions of web documents.',
    breakthrough: 'Real-time distributed indexing & semantic Knowledge Graph',
    subProjects: ['PageRank', 'Knowledge Graph', 'Scholar & Books', 'Google Lens', 'Voice Search'],
    metric: 'Trillions',
    metricDetail: 'Web pages indexed globally',
    connectsFrom: 'prologue',
    connectsTo: 'gmail',
    bridgeNote: 'Instant search moves into your inbox',
  },
  {
    id: 'gmail',
    index: '02',
    title: 'Gmail',
    shortLabel: 'Gmail',
    year: '2004',
    eraLabel: 'Modern Correspondence',
    eraGroup: 'foundations',
    start: 17.0,
    end: 25.0,
    accent: GOOGLE_COLORS.red,
    image: '/src/assets/images/scene_gmail_correspondence_1797761218330.jpg',
    headline: 'Every conversation, kept forever.',
    summary:
      'Launching on April 1, 2004 with 1 gigabyte of free storage, Gmail reimagined email around threaded conversations and built-in Search.',
    longStory:
      'Before Gmail, people spent hours deleting attachments to stay beneath tiny 2–10 MB mailbox limits. Built around fast AJAX interactivity, conversation threads, spam filtering, and instant Search, Gmail permanently changed how individuals, schools, and enterprises communicate.',
    breakthrough: '1 GB free cloud mailbox & threaded web app architecture',
    subProjects: ['Conversation View', 'Smart Spam Shield', 'Labels & Search', 'Smart Compose'],
    metric: '1.8B+',
    metricDetail: 'Active global users today',
    connectsFrom: 'search',
    connectsTo: 'maps',
    bridgeNote: 'Messages connect people across places',
  },
  {
    id: 'maps',
    index: '03',
    title: 'Maps & Earth',
    shortLabel: 'Maps',
    year: '2005',
    eraLabel: 'Planetary Navigation',
    eraGroup: 'foundations',
    start: 25.0,
    end: 34.0,
    accent: GOOGLE_COLORS.green,
    image: '/src/assets/images/scene_maps_earth_orbit_1797761218548.jpg',
    headline: 'See every corner of Earth.',
    summary:
      'Satellite imagery, real-time routing, and Street View turned static paper atlases into a living window onto the entire planet.',
    longStory:
      'Combining interactive tile streaming with aerial imagery, live traffic telemetry, transit timetables, and 360-degree Street View photography, Google Maps became an essential compass for billions of journeys every month — and eventually the spatial bedrock for autonomous driving.',
    breakthrough: 'Dynamic tiled cartography, Live Traffic & Street View',
    subProjects: ['Google Maps', 'Google Earth', 'Street View', 'Waze', 'Immersive View'],
    metric: '220+',
    metricDetail: 'Countries & territories mapped',
    connectsFrom: 'gmail',
    connectsTo: 'translate',
    bridgeNote: 'Crossing borders demanded universal language',
  },
  {
    id: 'translate',
    index: '04',
    title: 'Translate',
    shortLabel: 'Translate',
    year: '2006',
    eraLabel: 'Universal Language',
    eraGroup: 'media',
    start: 34.0,
    end: 42.0,
    accent: GOOGLE_COLORS.blue,
    image: '/src/assets/images/scene_translate_scripts_1797773919814.jpg',
    headline: 'Break every barrier between voices.',
    summary:
      'From statistical phrase matching to neural translation across 249 languages, Translate lets ideas travel effortlessly across borders.',
    longStory:
      'Launched in 2006 to help people read the web regardless of native script, Google Translate evolved into one of the first planetary-scale demonstrations of neural machine learning — enabling instant camera text translation, live two-way conversation mode, and preservation of low-resource languages.',
    breakthrough: 'Neural Machine Translation (GNMT) & zero-shot bridging',
    subProjects: ['249 Languages', 'Live Camera AR', 'Conversation Mode', 'Zero-Shot NMT'],
    metric: '249',
    metricDetail: 'Languages bridged in real time',
    connectsFrom: 'maps',
    connectsTo: 'youtube',
    bridgeNote: 'Shared language unlocks global storytelling',
  },
  {
    id: 'youtube',
    index: '05',
    title: 'YouTube',
    shortLabel: 'YouTube',
    year: '2005–2006',
    eraLabel: 'Global Storytelling',
    eraGroup: 'media',
    start: 42.0,
    end: 51.0,
    accent: GOOGLE_COLORS.red,
    image: '/src/assets/images/scene_youtube_cinema_1797761854986.jpg',
    headline: 'Every voice, broadcast to the world.',
    summary:
      'Joining Google in 2006, YouTube transformed passive viewing into the planet’s largest stage for creators, classrooms, concerts, and curiosity.',
    longStory:
      'With global CDN delivery, adaptive streaming codecs (VP9 / AV1), automated captions, and multilingual dubbing, YouTube turned anyone with a camera into a global storyteller — powering documentaries, live performances, tutorials, music, Shorts, and living-room cinema.',
    breakthrough: 'Adaptive global video streaming & creator ecosystem',
    subProjects: ['YouTube Music', 'YouTube Shorts', 'Auto-Captions & Dubbing', 'VP9 / AV1 Video'],
    metric: '500+ hrs',
    metricDetail: 'Video uploaded every minute',
    connectsFrom: 'translate',
    connectsTo: 'chrome',
    bridgeNote: 'Rich video demanded a faster browser',
  },
  {
    id: 'chrome',
    index: '06',
    title: 'Chrome',
    shortLabel: 'Chrome',
    year: '2008',
    eraLabel: 'A Faster Web Canvas',
    eraGroup: 'media',
    start: 51.0,
    end: 59.0,
    accent: GOOGLE_COLORS.blue,
    image: '/src/assets/images/scene_chrome_aperture_1797761856776.jpg',
    headline: 'Built for the speed of modern apps.',
    summary:
      'Re-engineered around the V8 JavaScript engine, isolated multi-process tabs, and minimal framing, Chrome turned the browser into a platform.',
    longStory:
      'Released in September 2008 alongside an explanatory comic book, Chrome treated the browser like a lightweight operating system. Process isolation stopped one crashing tab from taking down the whole window, while V8 and WebGL enabled full design tools, maps, video editors, and games inside a URL.',
    breakthrough: 'V8 just-in-time compiler & sandboxed multi-process tabs',
    subProjects: ['V8 Engine', 'Chromium', 'ChromeOS', 'WebGL & WebAssembly', 'DevTools'],
    metric: '3.4B+',
    metricDetail: 'People browsing the open web',
    connectsFrom: 'youtube',
    connectsTo: 'android',
    bridgeNote: 'The open web moves into every pocket',
  },
  {
    id: 'android',
    index: '07',
    title: 'Android',
    shortLabel: 'Android',
    year: '2008',
    eraLabel: 'Open Mobile Computing',
    eraGroup: 'hardware',
    start: 59.0,
    end: 67.0,
    accent: GOOGLE_COLORS.green,
    image: '/src/assets/images/scene_android_hardware_1797761220381.jpg',
    headline: 'An open platform in billions of pockets.',
    summary:
      'Created so hardware makers everywhere could innovate together, Android put computing, photography, and connectivity into billions of hands.',
    longStory:
      'Backed by an open-source foundation and the Open Handset Alliance, Android brought affordable smartphones to every continent — expanding across phones, foldables, tablets, Wear OS watches, Android TV, and Android Auto with Material Design’s expressive visual craft.',
    breakthrough: 'Open mobile OS ecosystem spanning thousands of makers',
    subProjects: ['Google Play', 'Material Design', 'Wear OS', 'Android Auto', 'Foldables'],
    metric: '3B+',
    metricDetail: 'Active Android devices worldwide',
    connectsFrom: 'chrome',
    connectsTo: 'photos',
    bridgeNote: 'Billions of cameras sparked shared memories',
  },
  {
    id: 'photos',
    index: '08',
    title: 'Photos & Workspace',
    shortLabel: 'Photos',
    year: '2012–2015',
    eraLabel: 'Memories & Collaboration',
    eraGroup: 'media',
    start: 67.0,
    end: 75.0,
    accent: GOOGLE_COLORS.yellow,
    image: '/src/assets/images/scene_photos_workspace_1797761855201.jpg',
    headline: 'Keep every memory and create together.',
    summary:
      'Drive, Docs, Sheets, Meet, and Google Photos united visual memory search with real-time multiplayer creation across teams and families.',
    longStory:
      'Google Docs replaced emailing static attachments with simultaneous live cursors in the cloud. Shortly after, Google Photos applied deep neural vision so people could search their entire lifetime of images by feeling, place, or moment — no manual folders required.',
    breakthrough: 'Real-time cloud collaboration & neural photo memory search',
    subProjects: ['Google Photos', 'Google Drive', 'Docs / Sheets / Slides', 'Google Meet'],
    metric: '4T+',
    metricDetail: 'Photos & videos safeguarded',
    connectsFrom: 'android',
    connectsTo: 'opensource',
    bridgeNote: 'Shared platforms fueled open engineering',
  },
  {
    id: 'opensource',
    index: '09',
    title: 'Open Source',
    shortLabel: 'OpenSrc',
    year: '2009–2015',
    eraLabel: 'Shared Foundations',
    eraGroup: 'frontiers',
    start: 75.0,
    end: 83.0,
    accent: GOOGLE_COLORS.green,
    image: '/src/assets/images/scene_opensource_architecture_1797773919388.jpg',
    headline: 'Building the common tools of the web.',
    summary:
      'Go, Kubernetes, TensorFlow, Chromium, Flutter, and WebRTC turned Google’s internal breakthroughs into open standards for every developer.',
    longStory:
      'Many of the technologies running the modern internet began as open-source releases from Google engineering teams: Go simplifies high-concurrency cloud software, Kubernetes orchestrates containers at global scale, TensorFlow opened deep learning to millions, and Flutter unified mobile and web UI craft.',
    breakthrough: 'Container orchestration, open ML & modern languages',
    subProjects: ['Kubernetes', 'Go (Golang)', 'TensorFlow', 'Flutter', 'WebRTC', 'Angular'],
    metric: '50M+',
    metricDetail: 'Developers building on open tools',
    connectsFrom: 'photos',
    connectsTo: 'cloud',
    bridgeNote: 'Open foundations scaled into Cloud & TPUs',
  },
  {
    id: 'cloud',
    index: '10',
    title: 'Cloud & Silicon',
    shortLabel: 'Cloud',
    year: '2016',
    eraLabel: 'Infrastructure of Scale',
    eraGroup: 'frontiers',
    start: 83.0,
    end: 91.0,
    accent: GOOGLE_COLORS.blue,
    image: '/src/assets/images/scene_cloud_silicon_1797761856327.jpg',
    headline: 'Custom silicon engineered for intelligence.',
    summary:
      'Private subsea optical cables, 40+ global Cloud regions, and custom Tensor Processing Units built the hardware backbone of modern AI.',
    longStory:
      'Recognizing that neural networks demanded fundamentally different math than general-purpose CPUs, Google engineered the first Tensor Processing Unit (TPU) in just 15 months. Linked across optical-circuit-switched superpods and private transoceanic fiber, Google Cloud serves startups, researchers, and global enterprises.',
    breakthrough: 'Purpose-built Tensor Processing Units (TPU) & subsea fiber',
    subProjects: ['Google Cloud', 'TPU Superpods', 'BigQuery', 'Spanner', 'Subsea Cables'],
    metric: '40+',
    metricDetail: 'Global Cloud regions & custom TPUs',
    connectsFrom: 'opensource',
    connectsTo: 'pixel',
    bridgeNote: 'Custom Tensor silicon reaches your hand',
  },
  {
    id: 'pixel',
    index: '11',
    title: 'Pixel',
    shortLabel: 'Pixel',
    year: '2016–2026',
    eraLabel: 'Hardware Meets AI',
    eraGroup: 'hardware',
    start: 91.0,
    end: 100.0,
    accent: GOOGLE_COLORS.yellow,
    image: '/src/assets/images/scene_pixel_visor_1797761857348.jpg',
    headline: 'Computational craft designed around you.',
    summary:
      'Uniting custom Tensor silicon, the signature machined camera visor, Night Sight optics, and on-device AI inside one flagship family.',
    longStory:
      'First unveiled in 2016, Pixel redefined mobile photography by fusing dozens of raw exposures in software rather than relying only on massive glass lenses. With custom Google Tensor chips, Pixel expanded into watches, earbuds, tablets, and foldables built around quiet, helpful everyday intelligence.',
    breakthrough: 'HDR+ computational optics & Google Tensor mobile silicon',
    subProjects: ['Pixel Phones', 'Tensor SoC', 'Night Sight', 'Pixel Watch', 'Pixel Buds'],
    metric: '10 Gen',
    metricDetail: 'Hardware & computational optics fused',
    connectsFrom: 'cloud',
    connectsTo: 'nest',
    bridgeNote: 'Personal craft expands into living spaces',
  },
  {
    id: 'nest',
    index: '12',
    title: 'Ambient Home',
    shortLabel: 'Home',
    year: '2014–2026',
    eraLabel: 'Quiet Everyday Help',
    eraGroup: 'hardware',
    start: 100.0,
    end: 108.0,
    accent: GOOGLE_COLORS.yellow,
    image: '/src/assets/images/scene_nest_ambient_1797773918756.jpg',
    headline: 'Technology that recedes into calm.',
    summary:
      'Nest thermostats, Chromecast, smart displays, and woven-fabric speakers bring adaptive warmth, sound, and energy savings home.',
    longStory:
      'Designed around the idea of ambient computing — helpful when needed, invisible when not — Google Home and Nest learned household rhythms to save heating and cooling energy, stream music effortlessly via Cast, and connect rooms cleanly over open Matter standards.',
    breakthrough: 'Adaptive home energy learning & Matter ambient devices',
    subProjects: ['Nest Learning Thermostat', 'Chromecast', 'Google Home', 'Nest Hub', 'Matter'],
    metric: '140B+ kWh',
    metricDetail: 'Home energy saved with Nest',
    connectsFrom: 'pixel',
    connectsTo: 'waymo',
    bridgeNote: 'Ambient intelligence moves onto city streets',
  },
  {
    id: 'waymo',
    index: '13',
    title: 'Waymo',
    shortLabel: 'Waymo',
    year: '2009–2026',
    eraLabel: 'Autonomous Mobility',
    eraGroup: 'hardware',
    start: 108.0,
    end: 116.0,
    accent: GOOGLE_COLORS.green,
    image: '/src/assets/images/scene_waymo_night_1797761858374.jpg',
    headline: 'Reimagining how cities move safely.',
    summary:
      'Born from Google’s self-driving car project and Street View mapping, Waymo pairs 360° LiDAR, radar, and vision across millions of rides.',
    longStory:
      'Starting as an ambitious moonshot inside Google X in 2009, the Waymo Driver logs millions of autonomous miles on public streets — perceiving cyclists, pedestrians, intersections, and rain-slicked curves continuously in real time to make everyday transportation calmer and safer.',
    breakthrough: 'Multi-sensor 360° LiDAR + vision autonomous driving stack',
    subProjects: ['Waymo Driver', 'Waymo One', '360° LiDAR', 'Simulation Miles'],
    metric: '10M+',
    metricDetail: 'Autonomous rider-only trips',
    connectsFrom: 'nest',
    connectsTo: 'deepmind',
    bridgeNote: 'Autonomous perception meets scientific AI',
  },
  {
    id: 'deepmind',
    index: '14',
    title: 'DeepMind & Science',
    shortLabel: 'Science',
    year: '2014–2026',
    eraLabel: 'Discovery Accelerated',
    eraGroup: 'frontiers',
    start: 116.0,
    end: 125.0,
    accent: GOOGLE_COLORS.blue,
    image: '/src/assets/images/scene_deepmind_science_1797773920846.jpg',
    headline: 'Solving nature’s hardest puzzles.',
    summary:
      'From AlphaGo’s historic move 37 to AlphaFold mapping 200M+ proteins, GraphCast weather forecasting, and GNoME materials discovery.',
    longStory:
      'Joining Google in 2014, DeepMind treated intelligence as a scientific instrument. AlphaFold unlocked a 50-year grand challenge in biology (recognized with the 2024 Nobel Prize in Chemistry), while GraphCast forecasts extreme weather days ahead and GNoME proposes millions of stable new crystals for batteries and clean energy.',
    breakthrough: 'AlphaFold protein folding & physics-scale scientific AI',
    subProjects: ['AlphaGo', 'AlphaFold 2 & 3', 'GraphCast', 'GNoME Crystals', 'Fusion Control'],
    metric: '200M+',
    metricDetail: 'Protein structures mapped with AI',
    connectsFrom: 'waymo',
    connectsTo: 'quantum',
    bridgeNote: 'Scientific rigor opens the quantum frontier',
  },
  {
    id: 'quantum',
    index: '15',
    title: 'Quantum',
    shortLabel: 'Quantum',
    year: '2019–2026',
    eraLabel: 'Beyond Classical Bits',
    eraGroup: 'frontiers',
    start: 125.0,
    end: 134.0,
    accent: GOOGLE_COLORS.yellow,
    image: '/src/assets/images/scene_quantum_chandelier_1797773919169.jpg',
    headline: 'Computing at the edge of physics.',
    summary:
      'Suspended at near absolute zero, Sycamore and Willow superconducting processors demonstrate exponential quantum error correction.',
    longStory:
      'Operating colder than deep space inside intricate golden dilution chandeliers, Google Quantum AI reached beyond-classical milestones with Sycamore in 2019 and achieved below-threshold quantum error correction with Willow — opening future paths toward simulating chemistry, medicine, and clean materials.',
    breakthrough: 'Below-threshold quantum error correction (Sycamore → Willow)',
    subProjects: ['Sycamore Chip', 'Willow Processor', 'Cryogenic Lab', 'Error Correction'],
    metric: '15 mK',
    metricDetail: 'Colder than interstellar space',
    connectsFrom: 'deepmind',
    connectsTo: 'energy',
    bridgeNote: 'Planetary ambition powered sustainably',
  },
  {
    id: 'energy',
    index: '16',
    title: 'Clean Energy',
    shortLabel: 'Energy',
    year: '2007–2026',
    eraLabel: 'Carbon-Free Scale',
    eraGroup: 'frontiers',
    start: 134.0,
    end: 142.0,
    accent: GOOGLE_COLORS.green,
    image: '/src/assets/images/scene_clean_energy_1797773919639.jpg',
    headline: 'Powering curiosity cleanly.',
    summary:
      'Decades of wind, solar, geothermal, and AI-cooled data centers driving toward 24/7 carbon-free energy on every grid.',
    longStory:
      'Carbon neutral in operations since 2007 and matching 100% of annual electricity with renewables since 2017, Google uses machine learning to optimize cooling efficiency, forecast wind generation, and pioneer enhanced geothermal power across global computing regions.',
    breakthrough: '24/7 hour-by-hour carbon-free grid matching & AI cooling',
    subProjects: ['Solar & Wind PPAs', 'AI Cooling', 'Geothermal', 'Water Stewardship'],
    metric: '24/7',
    metricDetail: 'Carbon-free energy grid ambition',
    connectsFrom: 'quantum',
    connectsTo: 'ai',
    bridgeNote: 'Every pillar converges into multimodal AI',
  },
  {
    id: 'ai',
    index: '17',
    title: 'Artificial Intelligence',
    shortLabel: 'AI',
    year: '2017–2026',
    eraLabel: 'The Connected Era',
    eraGroup: 'frontiers',
    start: 142.0,
    end: 152.0,
    accent: GOOGLE_COLORS.blue,
    image: '/src/assets/images/scene_ai_prism_1797761218990.jpg',
    headline: 'Every thread, united in intelligence.',
    summary:
      'All sixteen eras — Search through Clean Energy — weave together inside multimodal AI models grounded in real-world helpfulness.',
    longStory:
      'Sparked by Google’s 2017 Transformer paper (“Attention Is All You Need”), modern AI now reasons fluidly across text, images, video, audio, code, and science. Every breakthrough across the past three decades reinforces the next, creating a seamless, helpful ecosystem.',
    breakthrough: 'Transformer architecture & unified multimodal reasoning',
    subProjects: ['Transformers', 'Gemini Family', 'Multimodal Vision & Audio', 'On-Device AI'],
    metric: '16 Eras',
    metricDetail: 'Orbiting one unified intelligence',
    connectsFrom: 'energy',
    connectsTo: 'finale',
    bridgeNote: 'Thirty years leading to what’s next',
  },
  {
    id: 'finale',
    index: '18',
    title: 'What’s Next',
    shortLabel: 'Finale',
    year: '1996–2026',
    eraLabel: 'Closing Title',
    eraGroup: 'frontiers',
    start: 152.0,
    end: 160.0,
    accent: GOOGLE_COLORS.blue,
    image: '/src/assets/images/scene_ai_prism_1797761218990.jpg',
    headline: 'Thirty years. One connected journey.',
    summary:
      'Built for the questions asked yesterday, the discoveries unfolding today, and everything humanity imagines next.',
    longStory:
      'From two workstations in a quiet garage to 249 languages, autonomous city streets, protein structures, superconducting qubits, and multimodal intelligence — the journey remains grounded in one simple promise: keep building what helps.',
    breakthrough: 'Three decades of compounding curiosity',
    subProjects: ['1996–2026', 'Global Community', 'Open Research', 'What’s Next'],
    metric: '1996–2026',
    metricDetail: 'Three decades of innovation',
    connectsFrom: 'ai',
  },
];

export interface EcosystemNode {
  id: ChapterId;
  label: string;
  year: string;
  x: number;
  y: number;
  accent: string;
  seekTime: number;
}

export interface EcosystemLink {
  from: ChapterId;
  to: ChapterId;
  reason: string;
}

export const ECOSYSTEM_NODES: EcosystemNode[] = [
  { id: 'prologue', label: 'Origin', year: '1996', x: 6, y: 50, accent: GOOGLE_COLORS.yellow, seekTime: 0.4 },
  { id: 'search', label: 'Search', year: '1998', x: 16, y: 50, accent: GOOGLE_COLORS.blue, seekTime: 8.5 },
  { id: 'gmail', label: 'Gmail', year: '2004', x: 26, y: 24, accent: GOOGLE_COLORS.red, seekTime: 17.5 },
  { id: 'maps', label: 'Maps', year: '2005', x: 26, y: 76, accent: GOOGLE_COLORS.green, seekTime: 25.5 },
  { id: 'translate', label: 'Translate', year: '2006', x: 36, y: 42, accent: GOOGLE_COLORS.blue, seekTime: 34.5 },
  { id: 'youtube', label: 'YouTube', year: '2006', x: 43, y: 66, accent: GOOGLE_COLORS.red, seekTime: 42.5 },
  { id: 'chrome', label: 'Chrome', year: '2008', x: 48, y: 22, accent: GOOGLE_COLORS.blue, seekTime: 51.5 },
  { id: 'android', label: 'Android', year: '2008', x: 54, y: 78, accent: GOOGLE_COLORS.green, seekTime: 59.5 },
  { id: 'photos', label: 'Photos & Docs', year: '2015', x: 59, y: 36, accent: GOOGLE_COLORS.yellow, seekTime: 67.5 },
  { id: 'opensource', label: 'Open Source', year: '2014', x: 64, y: 16, accent: GOOGLE_COLORS.green, seekTime: 75.5 },
  { id: 'cloud', label: 'Cloud & TPU', year: '2016', x: 69, y: 50, accent: GOOGLE_COLORS.blue, seekTime: 83.5 },
  { id: 'pixel', label: 'Pixel', year: '2016', x: 69, y: 82, accent: GOOGLE_COLORS.yellow, seekTime: 91.5 },
  { id: 'nest', label: 'Ambient Home', year: '2014', x: 78, y: 82, accent: GOOGLE_COLORS.yellow, seekTime: 100.5 },
  { id: 'waymo', label: 'Waymo', year: '2009', x: 79, y: 63, accent: GOOGLE_COLORS.green, seekTime: 108.5 },
  { id: 'deepmind', label: 'DeepMind', year: '2014', x: 80, y: 24, accent: GOOGLE_COLORS.blue, seekTime: 116.5 },
  { id: 'quantum', label: 'Quantum', year: '2019', x: 88, y: 18, accent: GOOGLE_COLORS.yellow, seekTime: 125.5 },
  { id: 'energy', label: 'Clean Energy', year: '2017', x: 88, y: 74, accent: GOOGLE_COLORS.green, seekTime: 134.5 },
  { id: 'ai', label: 'Multimodal AI', year: '2026', x: 94, y: 44, accent: GOOGLE_COLORS.blue, seekTime: 142.5 },
];

export const ECOSYSTEM_LINKS: EcosystemLink[] = [
  { from: 'prologue', to: 'search', reason: 'BackRub link graph launches Google Search' },
  { from: 'search', to: 'gmail', reason: 'Search architecture powers infinite searchable email' },
  { from: 'search', to: 'maps', reason: 'Local Search anchors planetary geography' },
  { from: 'search', to: 'translate', reason: 'Web corpus trains statistical & neural translation' },
  { from: 'maps', to: 'waymo', reason: 'Street View mapping anchors autonomous driving' },
  { from: 'translate', to: 'youtube', reason: 'Global language unlocks cross-border video creators' },
  { from: 'youtube', to: 'chrome', reason: 'Adaptive streaming web video drives V8 browser speed' },
  { from: 'gmail', to: 'photos', reason: 'Cloud accounts unite Drive, Docs & Photos' },
  { from: 'chrome', to: 'android', reason: 'Open web rendering powers mobile computing' },
  { from: 'chrome', to: 'opensource', reason: 'Chromium & V8 set the open-source template' },
  { from: 'android', to: 'photos', reason: 'Smartphone cameras capture 4 trillion memories' },
  { from: 'android', to: 'pixel', reason: 'OS & custom silicon merge in Pixel flagships' },
  { from: 'opensource', to: 'cloud', reason: 'Kubernetes & TensorFlow anchor Google Cloud' },
  { from: 'cloud', to: 'pixel', reason: 'TPU research spawns mobile Tensor processors' },
  { from: 'cloud', to: 'deepmind', reason: 'Superpods train AlphaFold & GraphCast' },
  { from: 'cloud', to: 'energy', reason: 'Planetary compute drives 24/7 carbon-free grids' },
  { from: 'pixel', to: 'nest', reason: 'Ambient voice & camera craft move into the home' },
  { from: 'deepmind', to: 'quantum', reason: 'AI accelerates quantum simulation & calibration' },
  { from: 'deepmind', to: 'ai', reason: 'Research breakthroughs merge into foundation models' },
  { from: 'quantum', to: 'ai', reason: 'Next-gen physics explores future computation' },
  { from: 'waymo', to: 'ai', reason: 'Real-world perception informs multimodal reasoning' },
  { from: 'energy', to: 'ai', reason: 'Clean power sustains responsible AI growth' },
  { from: 'cloud', to: 'ai', reason: 'Custom TPU clusters train frontier Gemini models' },
  { from: 'translate', to: 'ai', reason: 'Neural sequence modeling paved the way for Transformers' },
];

export interface MilestoneItem {
  year: string;
  title: string;
  description: string;
  chapterId: ChapterId;
  seekTime: number;
  accent: string;
  connection: string;
}

export const TIMELINE_MILESTONES: MilestoneItem[] = [
  { year: '1996', title: 'BackRub begins at Stanford', description: 'Larry Page and Sergey Brin build a crawler ranking pages by their link structure.', chapterId: 'prologue', seekTime: 0.5, accent: GOOGLE_COLORS.yellow, connection: 'Seed of Search' },
  { year: '1998', title: 'Google incorporates in Menlo Park', description: 'A quiet homepage and PageRank speed replace cluttered web portals overnight.', chapterId: 'search', seekTime: 8.5, accent: GOOGLE_COLORS.blue, connection: 'From BackRub' },
  { year: '2004', title: 'Gmail launches with 1 GB free', description: 'Conversation threading and built-in Search eliminate deleting old messages.', chapterId: 'gmail', seekTime: 17.5, accent: GOOGLE_COLORS.red, connection: 'Built on Search' },
  { year: '2004', title: 'Google Scholar & Books debut', description: 'Academic papers and digitized libraries become universally searchable.', chapterId: 'search', seekTime: 13.0, accent: GOOGLE_COLORS.blue, connection: 'Search Expansion' },
  { year: '2005', title: 'Google Maps & Earth arrive', description: 'Dynamic map tiles and satellite imagery bring the globe into every browser.', chapterId: 'maps', seekTime: 25.5, accent: GOOGLE_COLORS.green, connection: 'Local Search → Earth' },
  { year: '2006', title: 'Google Translate launches', description: 'Breaking language barriers across websites, documents, and conversations.', chapterId: 'translate', seekTime: 34.5, accent: GOOGLE_COLORS.blue, connection: 'Global Web' },
  { year: '2006', title: 'YouTube joins Google', description: 'The planet’s creative video stage scales to billions of monthly viewers.', chapterId: 'youtube', seekTime: 42.5, accent: GOOGLE_COLORS.red, connection: 'Stories of Earth' },
  { year: '2007', title: 'Street View & Carbon Neutrality', description: 'Ground-level imagery maps streets while operations reach carbon neutrality.', chapterId: 'maps', seekTime: 30.0, accent: GOOGLE_COLORS.green, connection: 'Seeds Waymo & Energy' },
  { year: '2008', title: 'Chrome reimagines the browser', description: 'V8 speed and multi-process tabs turn websites into native-grade apps.', chapterId: 'chrome', seekTime: 51.5, accent: GOOGLE_COLORS.blue, connection: 'Built for Video' },
  { year: '2008', title: 'Android ships worldwide', description: 'An open mobile OS invites thousands of makers to connect billions.', chapterId: 'android', seekTime: 59.5, accent: GOOGLE_COLORS.green, connection: 'Open Web → Mobile' },
  { year: '2009', title: 'Self-driving project & Go language', description: 'Waymo’s LiDAR moonshot begins alongside Go for scalable cloud systems.', chapterId: 'waymo', seekTime: 108.5, accent: GOOGLE_COLORS.green, connection: 'Maps + Systems' },
  { year: '2012', title: 'Knowledge Graph & Drive launch', description: 'Search understands real-world entities while Drive unites Docs & Sheets.', chapterId: 'photos', seekTime: 69.5, accent: GOOGLE_COLORS.yellow, connection: 'Search → Workspace' },
  { year: '2014', title: 'DeepMind, Nest & Kubernetes', description: 'Breakthrough AI research, ambient home energy, and container orchestration unite.', chapterId: 'opensource', seekTime: 75.5, accent: GOOGLE_COLORS.green, connection: 'Open Infrastructure' },
  { year: '2015', title: 'Google Photos & TensorFlow', description: 'Neural vision organizes trillions of memories while TensorFlow opens ML to all.', chapterId: 'photos', seekTime: 67.5, accent: GOOGLE_COLORS.yellow, connection: 'Android → Open ML' },
  { year: '2016', title: 'AlphaGo, Custom TPUs & Pixel', description: 'A landmark year uniting AI victory, custom data-center chips, and flagship hardware.', chapterId: 'cloud', seekTime: 83.5, accent: GOOGLE_COLORS.blue, connection: 'Silicon + Hardware' },
  { year: '2016', title: 'Pixel computational photography', description: 'Software-fused HDR+ and iconic hardware define Google’s flagship line.', chapterId: 'pixel', seekTime: 91.5, accent: GOOGLE_COLORS.yellow, connection: 'Android + Optics' },
  { year: '2017', title: 'Transformer & 100% Renewables', description: '“Attention Is All You Need” launches modern AI while electricity hits 100% renewable match.', chapterId: 'energy', seekTime: 134.5, accent: GOOGLE_COLORS.green, connection: 'AI + Sustainability' },
  { year: '2019', title: 'Sycamore quantum milestone', description: 'Superconducting qubits suspended at millikelvin temperatures cross a classical threshold.', chapterId: 'quantum', seekTime: 125.5, accent: GOOGLE_COLORS.yellow, connection: 'Beyond Silicon' },
  { year: '2020', title: 'AlphaFold solves protein folding', description: 'DeepMind predicts over 200 million protein structures, transforming biology.', chapterId: 'deepmind', seekTime: 116.5, accent: GOOGLE_COLORS.blue, connection: 'AI for Science' },
  { year: '2023', title: 'GraphCast & GNoME materials', description: 'AI predicts global weather and discovers millions of candidate crystal structures.', chapterId: 'deepmind', seekTime: 120.5, accent: GOOGLE_COLORS.green, connection: 'Earth Science' },
  { year: '2024', title: 'Willow quantum error correction', description: 'Exponential reduction in errors unlocks a new chapter for scalable quantum chips.', chapterId: 'quantum', seekTime: 129.5, accent: GOOGLE_COLORS.yellow, connection: 'Sycamore → Willow' },
  { year: '2024', title: 'Nobel recognition for AlphaFold', description: 'Computational structure prediction celebrated among chemistry’s defining achievements.', chapterId: 'deepmind', seekTime: 122.0, accent: GOOGLE_COLORS.blue, connection: 'Science Milestone' },
  { year: '2025', title: '10M+ Waymo rider-only trips', description: 'Autonomous vehicles become everyday public transit across major cities.', chapterId: 'waymo', seekTime: 112.0, accent: GOOGLE_COLORS.green, connection: '2009 Moonshot Realized' },
  { year: '2026', title: 'One unified multimodal ecosystem', description: 'All sixteen eras connect through helpful AI across text, vision, code, sound, and science.', chapterId: 'ai', seekTime: 142.5, accent: GOOGLE_COLORS.blue, connection: 'All 18 Chapters United' },
];

export const IMPACT_METRICS = [
  { value: '30 Years', label: '1996 – 2026', detail: 'Continuous innovation' },
  { value: '19 Scenes', label: '02:40 Runtime', detail: '1080p · 60–120 fps' },
  { value: '3B+', label: 'Android Devices', detail: 'Active worldwide' },
  { value: '249', label: 'Languages', detail: 'Connected via Translate' },
  { value: '200M+', label: 'Protein Structures', detail: 'Mapped by AlphaFold' },
  { value: '24/7', label: 'Clean Energy', detail: 'Carbon-free grid ambition' },
];

export function getChapterAtTime(t: number): FilmChapter {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION - 0.001, t));
  for (let i = FILM_CHAPTERS.length - 1; i >= 0; i--) {
    if (clamped >= FILM_CHAPTERS[i].start) {
      return FILM_CHAPTERS[i];
    }
  }
  return FILM_CHAPTERS[0];
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION, seconds));
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
