/**
 * Central portfolio data — generated from Jagdish's resume.
 * Every fact on the site comes from this file. Update it here and the whole site follows.
 * Nothing here should be added unless it appears on the resume.
 */

export type Palette = { from: string; via: string; to: string; accent: string };

export const profile = {
  fullName: 'JAGDISH KHANDERAO PHAD',
  displayName: 'JAGDISH PHAD',
  firstName: 'JAGDISH',
  seriesTag: 'THE SERIES',
  /** Fictional studio card shown at the very start of the opening sequence. */
  originalLabel: 'JAGDISH PHAD ORIGINALS',
  role: 'Full-Stack Developer & WordPress Specialist',
  tagline: ['Computer Engineering Student & Freelance Web Developer'],
  intro:
    'Final-year Computer Engineering student and freelance Web Developer specializing in WordPress, Elementor, and WooCommerce. Skilled in building responsive client websites, high-converting landing pages, and troubleshooting technical site issues, while actively refining software engineering fundamentals in Python, SQL, and core algorithms.',
  email: 'jagdishphadofficial@gmail.com',
  links: {
    linkedin: 'https://linkedin.com/in/jagdishphad',
    github: 'https://github.com/JagdishPhad',
  },
  location: 'Pune, India',
  phone: '+91 7887627918',
  resumePdf: '/assets/resume.pdf',
  portrait: {
    src: '/assets/portrait-720.webp',
    srcSet: '/assets/portrait-420.webp 420w, /assets/portrait-720.webp 720w, /assets/portrait-1100.webp 1100w',
    alt: 'Portrait of Jagdish Phad',
  },
  interests: ['System Design', 'Cloud Computing (AWS)', 'Machine Learning'],
};

export const education = [
  {
    school: 'MIT Sambhajinagar',
    place: 'Sambhajinagar, Maharashtra',
    degree: 'Diploma in Computer Engineering',
    period: '2019 – 2022',
    score: 'First Class',
  },
  {
    school: 'Sahyadri Valley College',
    place: 'Pune, Maharashtra (SPPU)',
    degree: 'Bachelor of Engineering — Computer Engineering',
    period: '2022 – Present',
    score: '—',
  },
];

export const experience = [
  {
    company: 'Freelance',
    role: 'Web Developer & WordPress Specialist',
    place: 'Pune, India',
    period: '2022 – Present',
    points: [
      'Building responsive client websites, high-converting landing pages, and troubleshooting technical site issues.',
      'Specializing in WordPress, Elementor, Elementor Pro, and WooCommerce for end-to-end site delivery.',
      'Managing client communication, requirement gathering, design implementation, and deployment.',
    ],
  },
];

export type Metric = { value: string; label: string };

export type Project = {
  id: string;
  title: string;
  year: string;
  genre: string;
  logline: string;
  stack: string[];
  build: string[];
  features: string[];
  metrics: Metric[];
  /** Omit when the repository isn't public — the GitHub button is hidden instead of linking to a 404. */
  github?: string;
  palette: Palette;
  motif: 'shield' | 'flow' | 'tenants';
};

export const projects: Project[] = [
  {
    id: 'real-estate-platform',
    title: 'Real Estate Web Platform',
    year: '2024',
    genre: 'WordPress • Elementor • Real Estate',
    logline: 'A responsive WordPress property listing platform built with Elementor and custom CSS, optimized for basic SEO.',
    stack: ['WordPress', 'Elementor', 'CSS', 'SEO'],
    build: [
      'Built a fully responsive real estate website on WordPress using Elementor for visual page building and custom CSS for fine-tuned styling.',
      'Implemented basic SEO best practices including meta tags, clean URLs, and image optimization to improve search visibility for property listings.',
    ],
    features: [
      'Responsive property listings with search and filters',
      'Elementor Pro page builder for easy content updates',
      'Custom CSS for branding and layout polish',
      'Basic SEO setup for better discoverability',
      'Contact forms and agent inquiry capture',
    ],
    metrics: [
      { value: '50+', label: 'properties listed' },
      { value: '100%', label: 'mobile responsive' },
      { value: '3', label: 'property categories' },
    ],
    github: 'https://github.com/JagdishPhad/real-estate-platform',
    palette: { from: '#0f172a', via: '#1e3a8a', to: '#0b0f19', accent: '#4cc9ff' },
    motif: 'shield',
  },
  {
    id: 'oxstitch-store',
    title: 'OXSTITCH E-Commerce Fashion Store',
    year: '2024',
    genre: 'WooCommerce • WordPress • Fashion',
    logline: 'A WooCommerce-powered fashion e-commerce store built on WordPress with PHP customizations for a seamless shopping experience.',
    stack: ['WooCommerce', 'WordPress', 'PHP'],
    build: [
      'Developed a complete fashion e-commerce store using WooCommerce on WordPress, handling product catalog, cart, and checkout workflows.',
      'Extended functionality with custom PHP snippets for product variations, pricing rules, and payment gateway integration.',
    ],
    features: [
      'WooCommerce product catalog with categories and variations',
      'Secure checkout with multiple payment options',
      'Custom PHP extensions for pricing and inventory logic',
      'Responsive product and category pages',
      'Order management and customer accounts',
    ],
    metrics: [
      { value: '100+', label: 'products listed' },
      { value: '5', label: 'payment methods' },
      { value: '100%', label: 'mobile friendly' },
    ],
    github: 'https://github.com/JagdishPhad/oxstitch-store',
    palette: { from: '#1a0d02', via: '#8a4a07', to: '#0a0806', accent: '#ffb547' },
    motif: 'flow',
  },
  {
    id: 'digital-growth-landing',
    title: 'Digital Growth Marketing Landing Page',
    year: '2024',
    genre: 'Elementor Pro • UI/UX • Lead Gen',
    logline: 'A high-converting landing page built with Elementor Pro, focused on clean UI/UX design and lead generation.',
    stack: ['Elementor Pro', 'UI/UX', 'Lead Gen'],
    build: [
      'Designed and built a conversion-focused landing page using Elementor Pro with a mobile-first UI/UX approach.',
      'Integrated lead capture forms and call-to-action elements optimized for digital growth marketing campaigns.',
    ],
    features: [
      'Conversion-optimized layout with clear call-to-action',
      'Elementor Pro widgets for dynamic content and animations',
      'Lead capture form with email integration',
      'Mobile-responsive design across all breakpoints',
      'Fast-loading, lightweight page structure',
    ],
    metrics: [
      { value: '5', label: 'lead capture fields' },
      { value: '100%', label: 'mobile responsive' },
      { value: '3', label: 'CTA sections' },
    ],
    palette: { from: '#2a0610', via: '#7a0f24', to: '#0b0710', accent: '#ff3d5a' },
    motif: 'shield',
  },
  {
    id: 'ai-recruitment-assistant',
    title: 'AI Recruitment Assistant MVP',
    year: '2024',
    genre: 'Python • SQLite • OOP',
    logline: 'A Python-based MVP for recruitment assistance using SQLite and object-oriented programming to streamline candidate screening.',
    stack: ['Python', 'SQLite', 'OOP'],
    build: [
      'Built a minimum viable recruitment assistant in Python using OOP principles for modular, maintainable code.',
      'Used SQLite as a lightweight database to store candidate records, job descriptions, and screening results.',
    ],
    features: [
      'Object-oriented design with classes for candidates, jobs, and screenings',
      'SQLite database for persistent candidate and job storage',
      'Keyword-based resume screening and matching logic',
      'Command-line interface for recruiter interaction',
      'Exportable screening reports in CSV format',
    ],
    metrics: [
      { value: '100%', label: 'OOP design' },
      { value: '0', label: 'external dependencies' },
      { value: '3', label: 'core modules' },
    ],
    github: 'https://github.com/JagdishPhad/ai-recruitment-assistant',
    palette: { from: '#04121f', via: '#0f4c6e', to: '#05080d', accent: '#46e3a8' },
    motif: 'tenants',
  },
  {
    id: 'data-extraction-scripts',
    title: 'Data Extraction & Processing Scripts',
    year: '2024',
    genre: 'Python • Pandas • CSV',
    logline: 'Python scripts for data extraction and processing using Pandas and CSV file handling, automating repetitive data tasks.',
    stack: ['Python', 'Pandas', 'CSV'],
    build: [
      'Wrote Python scripts to extract, clean, and process structured data from CSV files using the Pandas library.',
      'Automated repetitive data wrangling tasks including filtering, aggregation, and transformation for faster analysis.',
    ],
    features: [
      'CSV parsing and validation with Pandas DataFrames',
      'Data cleaning, deduplication, and type conversion',
      'Filtering and aggregation logic for summary reports',
      'Modular script design for reuse across datasets',
      'Error handling for malformed or missing data',
    ],
    metrics: [
      { value: '100%', label: 'automated processing' },
      { value: '5+', label: 'script modules' },
      { value: '0', label: 'manual data entry' },
    ],
    github: 'https://github.com/JagdishPhad/data-extraction-scripts',
    palette: { from: '#120822', via: '#3d1a6e', to: '#07060c', accent: '#b98bff' },
    motif: 'flow',
  },
];

export type Achievement = {
  id: string;
  title: string;
  org: string;
  detail: string;
  laurel: string;
  link?: string;
};

export const achievements: Achievement[] = [
  {
    id: 'wordpress-specialist',
    title: 'WordPress Specialist',
    org: 'Freelance Web Development',
    detail: 'Specializing in WordPress, Elementor, Elementor Pro, and WooCommerce for client websites and e-commerce stores.',
    laurel: 'WordPress Specialist',
  },
  {
    id: 'freelance-developer',
    title: 'Freelance Web Developer',
    org: 'Self-Employed, Pune',
    detail: 'Building responsive client websites, high-converting landing pages, and troubleshooting technical site issues since 2022.',
    laurel: 'Freelancer',
  },
  {
    id: 'responsive-design',
    title: 'Responsive Design',
    org: 'Client Projects',
    detail: 'Delivered 100% mobile-responsive websites across WordPress, Elementor, and custom HTML/CSS projects.',
    laurel: '100% Responsive',
  },
  {
    id: 'python-programming',
    title: 'Python Programming',
    org: 'Self-Taught',
    detail: 'Building automation scripts and MVPs using Python, Pandas, SQLite, and object-oriented programming.',
    laurel: 'Python Developer',
  },
];

export type Certification = { issuer: string; name: string; link: string };

export const certifications: Certification[] = [
  { issuer: 'Cisco', name: 'Python Essentials 1', link: 'https://www.credly.com/badges/0e21e3eb-d8ef-4770-95d7-dcbd6f8696b1/public_url' },
  { issuer: 'Pearson', name: 'IT Specialist – HTML and CSS', link: 'https://www.credly.com/badges/e4a55298-e396-41d8-a032-283aafe9fab7/public_url' },
  { issuer: 'Udemy', name: 'WordPress Development Fundamentals', link: 'https://www.udemy.com/certificate/wordpress-fundamentals' },
];

export type Skill = { name: string; mono: string; note?: string };
export type SkillCategory = { id: string; title: string; subtitle: string; skills: Skill[] };

export const skillCategories: SkillCategory[] = [
  {
    id: 'languages',
    title: 'Languages',
    subtitle: 'C, C++, Python, SQL',
    skills: [
      { name: 'C', mono: 'C' },
      { name: 'C++', mono: 'Cpp' },
      { name: 'Python', mono: 'Py', note: 'Primary' },
      { name: 'SQL', mono: 'Sq' },

    ],
  },
  {
    id: 'frontend',
    title: 'Frontend',
    subtitle: 'WordPress, Elementor & the web platform',
    skills: [
      { name: 'WordPress', mono: 'Wp', note: 'Primary' },
      { name: 'Elementor', mono: 'El' },
      { name: 'Elementor Pro', mono: 'Ep' },
      { name: 'HTML', mono: 'Ht' },
      { name: 'CSS', mono: 'Cs' },
    ],
  },
  {
    id: 'ecommerce',
    title: 'E-Commerce',
    subtitle: 'Online stores & payments',
    skills: [
      { name: 'WooCommerce', mono: 'Wc', note: 'Primary' },
      { name: 'WordPress', mono: 'Wp' },

    ],
  },
  {
    id: 'tools',
    title: 'Tools & Version Control',
    subtitle: 'Shipping & collaboration',
    skills: [
      { name: 'Git', mono: 'Gt' },
      { name: 'GitHub', mono: 'Gh' },
      { name: 'cPanel', mono: 'Cp' },
      { name: 'Vercel', mono: 'VL' },
      { name: 'Railway', mono: 'RY' },
    ],
  },
  {
    id: 'fundamentals',
    title: 'CS Fundamentals',
    subtitle: 'The foundations',
    skills: [
      { name: 'DSA', mono: 'Ds' },
      { name: 'Algorithms', mono: 'Al' },
      { name: 'OOPs', mono: 'Oo' },
      { name: 'DBMS', mono: 'Db' },
    ],
  },
];

/**
 * Factual cross-references shown when a skill card is hovered/tapped:
 * where the skill appears in the projects, certifications or achievements on the resume.
 */
export const skillEvidence: Record<string, string[]> = {
  Python: ['AI Recruitment Assistant MVP', 'Data Extraction & Processing Scripts', 'Cisco Python Essentials 1'],
  SQL: ['AI Recruitment Assistant MVP', 'Data Extraction & Processing Scripts'],
  PHP: ['OXSTITCH E-Commerce Fashion Store'],
  JavaScript: ['Digital Growth Marketing Landing Page'],
  WordPress: ['Real Estate Web Platform', 'OXSTITCH E-Commerce Fashion Store'],
  Elementor: ['Real Estate Web Platform', 'Digital Growth Marketing Landing Page'],
  'Elementor Pro': ['Digital Growth Marketing Landing Page'],
  HTML: ['Real Estate Web Platform', 'Pearson IT Specialist – HTML and CSS'],
  CSS: ['Real Estate Web Platform', 'Pearson IT Specialist – HTML and CSS'],
  WooCommerce: ['OXSTITCH E-Commerce Fashion Store'],
  Git: ['GitHub Foundations'],
  'GitHub': ['GitHub Foundations'],
  DSA: ['AI Recruitment Assistant MVP'],
  Algorithms: ['AI Recruitment Assistant MVP'],
  OOPs: ['AI Recruitment Assistant MVP'],
  DBMS: ['AI Recruitment Assistant MVP', 'Data Extraction & Processing Scripts'],
  Pandas: ['Data Extraction & Processing Scripts'],
  CSV: ['Data Extraction & Processing Scripts'],
  SQLite: ['AI Recruitment Assistant MVP'],
};

export type Episode = {
  code: string;
  title: string;
  description: string;
  tags: string[];
  runtime: string;
  palette: Palette;
};

export type Season = {
  number: number;
  title: string;
  period: string;
  synopsis: string;
  episodes: Episode[];
};

const crimson: Palette = { from: '#24060b', via: '#6e0d1d', to: '#09070a', accent: '#ff3d5a' };
const amber: Palette = { from: '#1c1003', via: '#6b3c06', to: '#0a0806', accent: '#ffb547' };
const ocean: Palette = { from: '#04121f', via: '#0f4c6e', to: '#05080d', accent: '#4cc9ff' };
const violet: Palette = { from: '#120822', via: '#3d1a6e', to: '#07060c', accent: '#b98bff' };
const jade: Palette = { from: '#03150f', via: '#0d5a40', to: '#050a08', accent: '#46e3a8' };

export const seasons: Season[] = [
  {
    number: 1,
    title: 'The Diploma Years',
    period: '2019 – 2022',
    synopsis: 'Diploma in Computer Engineering at MIT Sambhajinagar, Sambhajinagar, Maharashtra — laying the technical foundation.',
    episodes: [
      {
        code: 'S01 E01',
        title: 'The Foundation',
        description: 'Diploma in Computer Engineering at MIT Sambhajinagar — finishing with First Class.',
        tags: ['Diploma', 'Computer Engineering', 'MIT Sambhajinagar'],
        runtime: '2019 – 2022',
        palette: amber,
      },
    ],
  },
  {
    number: 2,
    title: 'The Engineering Years',
    period: '2022 – Present',
    synopsis: 'Bachelor of Engineering in Computer Engineering at Sahyadri Valley College, SPPU — Pune, Maharashtra.',
    episodes: [
      {
        code: 'S02 E01',
        title: 'The Engineer',
        description: 'Bachelor of Engineering in Computer Engineering at Sahyadri Valley College, SPPU — Pune, Maharashtra.',
        tags: ['B.E.', 'Computer Engineering', 'SPPU'],
        runtime: '2022 – Present',
        palette: violet,
      },
    ],
  },
  {
    number: 3,
    title: 'Freelance Web Development',
    period: '2022 – Present',
    synopsis: 'Freelancing as a WordPress & WooCommerce specialist — building client websites, landing pages, and e-commerce stores.',
    episodes: [
      {
        code: 'S03 E01',
        title: 'The Freelancer',
        description: 'Building responsive client websites, high-converting landing pages, and troubleshooting technical site issues since 2022.',
        tags: ['WordPress', 'Elementor', 'WooCommerce', 'Freelance'],
        runtime: '2022 – Present',
        palette: ocean,
      },
      {
        code: 'S03 E02',
        title: 'The Developer',
        description: 'Specializing in WordPress, Elementor, Elementor Pro, and WooCommerce for end-to-end client site delivery.',
        tags: ['WordPress', 'Elementor Pro', 'WooCommerce', 'PHP'],
        runtime: 'Pune, India',
        palette: violet,
      },
      {
        code: 'S03 E03',
        title: 'The Problem Solver',
        description: 'Troubleshooting technical site issues, optimizing performance, and managing client communications from start to deployment.',
        tags: ['Troubleshooting', 'Client Management', 'Deployment'],
        runtime: 'Ongoing',
        palette: jade,
      },
    ],
  },
];

export type TopPick = { label: string; title: string; detail: string; palette: Palette };

export const topPicks: TopPick[] = [
  { label: 'The Real Estate Platform', title: 'Real Estate Web Platform', detail: 'WordPress • Elementor • SEO', palette: crimson },
  { label: 'The Fashion Store', title: 'OXSTITCH E-Commerce', detail: 'WooCommerce • WordPress • PHP', palette: amber },
  { label: 'The Landing Page', title: 'Digital Growth Marketing', detail: 'Elementor Pro • UI/UX • Lead Gen', palette: ocean },
  { label: 'The Recruiting MVP', title: 'AI Recruitment Assistant', detail: 'Python • SQLite • OOP', palette: violet },
  { label: 'The Data Scripts', title: 'Data Extraction & Processing', detail: 'Python • Pandas • CSV', palette: jade },
];

/** Slides for the "▶ Play Intro" cinematic sequence. */
export type IntroSlide = { kicker: string; title: string; lines: string[]; chips?: string[] };

export const introSlides: IntroSlide[] = [
  {
    kicker: 'About',
    title: "I'm Jagdish",
    lines: [
      'Final-year Computer Engineering student and freelance Web Developer.',
      'Specializing in WordPress, Elementor, and WooCommerce.',
      'Building responsive client websites and high-converting landing pages.',
    ],
  },
  {
    kicker: 'Journey',
    title: 'The Path',
    lines: [
      'Diploma — MIT Sambhajinagar, First Class',
      'B.E. — Sahyadri Valley College, SPPU (2022 – Present)',
      'Freelance Web Developer — Pune, India (2022 – Present)',
    ],
  },
  {
    kicker: 'Originals',
    title: 'Five Originals',
    lines: [
      'Real Estate Web Platform — WordPress • Elementor • SEO',
      'OXSTITCH E-Commerce — WooCommerce • WordPress • PHP',
      'Digital Growth Marketing — Elementor Pro • UI/UX • Lead Gen',
      'AI Recruitment Assistant MVP — Python • SQLite • OOP',
      'Data Extraction & Processing Scripts — Python • Pandas • CSV',
    ],
  },
  {
    kicker: 'Achievements',
    title: 'Top Moments',
    lines: ['WordPress Specialist', 'Freelance Web Developer', 'Responsive Design', 'Python Programming'],
  },
  {
    kicker: 'Certified',
    title: 'Certifications',
    lines: ['Cisco Python Essentials 1', 'Pearson IT Specialist – HTML and CSS', 'Udemy WordPress Fundamentals'],
  },
  {
    kicker: 'Current mission',
    title: 'Now exploring',
    lines: ['System Design · Cloud Computing (AWS) · Machine Learning'],
  },
];

export type ProfileId = 'jagdish' | 'recruiter' | 'developer' | 'creative';
export type SectionId = 'about' | 'journey' | 'originals' | 'picks' | 'skills' | 'moments' | 'story';

export const viewerProfiles: {
  id: ProfileId;
  name: string;
  blurb: string;
  color: string;
  order: SectionId[];
}[] = [
    {
      id: 'jagdish',
      name: 'Jagdish',
      blurb: 'The full series, in order',
      color: '#e5132b',
      order: ['about', 'journey', 'originals', 'picks', 'skills', 'moments', 'story'],
    },
    {
      id: 'recruiter',
      name: 'Recruiter',
      blurb: 'Resume, achievements & skills first',
      color: '#4cc9ff',
      order: ['story', 'moments', 'skills', 'originals', 'about', 'journey', 'picks'],
    },
    {
      id: 'developer',
      name: 'Developer',
      blurb: 'Projects, stack & GitHub first',
      color: '#46e3a8',
      order: ['originals', 'skills', 'journey', 'moments', 'about', 'picks', 'story'],
    },
    {
      id: 'creative',
      name: 'Creative',
      blurb: 'The story arc & highlights first',
      color: '#ffb547',
      order: ['journey', 'picks', 'originals', 'moments', 'about', 'skills', 'story'],
    },
  ];

export const sectionMeta: Record<SectionId, { nav: string; card: string; meta: string; palette: Palette }> = {
  about: { nav: 'About', card: 'About Me', meta: 'The Pilot • Education & training', palette: violet },
  journey: { nav: 'Journey', card: 'My Journey', meta: `${seasons.length} Seasons • ${seasons.reduce((n, s) => n + s.episodes.length, 0)} Episodes`, palette: amber },
  originals: { nav: 'Originals', card: 'My Projects', meta: `${projects.length} Originals • 2026`, palette: crimson },
  picks: { nav: 'Top Picks', card: 'Top Picks', meta: 'Top 10 from the resume', palette: jade },
  skills: { nav: 'Skills', card: 'My Skills', meta: `${skillCategories.length} Categories`, palette: ocean },
  moments: { nav: 'Moments', card: 'My Achievements', meta: `${achievements.length} Moments • ${certifications.length} Certifications`, palette: crimson },
  story: { nav: 'Resume', card: 'The Full Story', meta: 'Resume • View & download', palette: violet },
};
