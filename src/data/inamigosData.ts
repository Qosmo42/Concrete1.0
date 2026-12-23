export type ProjectCategory = 'all' | 'humanitarian' | 'education' | 'empowerment';

export interface NgoProject {
  id: string;
  index: string;
  name: string;
  focusArea: string;
  category: Exclude<ProjectCategory, 'all'>;
  headline: string;
  shortDescription: string;
  objective: string;
  activities: string[];
  socialImpact: string;
  reachStat: string;
  reachLabel: string;
  image: string;
  imageAlt: string;
  caption: string;
  hashtag: string;
}

export interface ImpactMetric {
  value: string;
  label: string;
  context: string;
}

export interface CampaignStory {
  date: string;
  category: string;
  title: string;
  summary: string;
  location: string;
}

export const IMPACT_METRICS: ImpactMetric[] = [
  {
    value: '50,000+',
    label: 'Lives Impacted',
    context: 'Meals, clothing, education kits, and community aid delivered PAN-India',
  },
  {
    value: '30,000+',
    label: 'Interns Onboarded',
    context: 'From 100,000+ youth engaged through Project Vikas skill pathways',
  },
  {
    value: '20,000+',
    label: 'Saplings Planted',
    context: 'Community-led plantation and ecological stewardship drives',
  },
  {
    value: '28 States',
    label: 'National Footprint',
    context: 'Rooted in Bilaspur, Chhattisgarh and active across India',
  },
];

export const CORE_PROJECTS: NgoProject[] = [
  {
    id: 'sewa',
    index: '01',
    name: 'Project Sewa',
    focusArea: 'Food & Clothing',
    category: 'humanitarian',
    headline: 'Serving humanity with compassion.',
    shortDescription:
      'Regular volunteer-led distribution drives providing warm meals, ration kits, and essential clothing to underprivileged and unhoused communities.',
    objective:
      'Address immediate hunger and seasonal vulnerability among marginalized families, daily-wage workers, and elderly residents.',
    activities: [
      'Packaged cooked meal drives prepared and labelled by local volunteer chapters',
      'Dry ration kit distributions for low-income households',
      'Seasonal clothing and blanket collection drives across urban and rural wards',
    ],
    socialImpact:
      'More than 50,000 meals and essential clothing items delivered directly into community hands with dignity and zero middlemen.',
    reachStat: '50,000+',
    reachLabel: 'Meals & essentials shared',
    image: '/images/sewa.webp',
    imageAlt: 'Packed InAmigos Foundation meal containers and biscuit packets prepared for Project Sewa distribution',
    caption: 'Fig. 2 — Volunteer-packed meal containers prepared for a Project Sewa distribution drive.',
    hashtag: '#ProjectSewa',
  },
  {
    id: 'bachpanshala',
    index: '02',
    name: 'Project BachpanShala',
    focusArea: 'Children & Education',
    category: 'education',
    headline: 'Nurturing young minds. Building bright futures.',
    shortDescription:
      'Grassroots learning sessions, academic mentorship, healthcare check-ups, and school supplies for children from underserved families.',
    objective:
      'Bridge foundational literacy and learning gaps so every child can remain in school with confidence and safe community mentorship.',
    activities: [
      'Community learning circles focused on reading, numeracy, and creative expression',
      'Distribution of notebooks, slates, textbooks, and stationery kits',
      'Preventive child nutrition and basic health awareness sessions',
    ],
    socialImpact:
      'Sustains consistent classroom engagement and equips first-generation learners with essential materials and supportive role models.',
    reachStat: '1,200+',
    reachLabel: 'Young learners supported',
    image: '/images/bachpanshala.webp',
    imageAlt: 'Smiling children at Project BachpanShala holding a slate reading Right to Education',
    caption: 'Fig. 3 — Students participating in a Project BachpanShala foundational learning session.',
    hashtag: '#BachpanShala',
  },
  {
    id: 'jeev',
    index: '03',
    name: 'Project Jeev',
    focusArea: 'Animal Welfare',
    category: 'humanitarian',
    headline: 'Compassion for every life.',
    shortDescription:
      'Daily feeding programs, emergency medical coordination, rescue assistance, and shelter care for stray and neglected animals.',
    objective:
      'Protect vulnerable community animals from starvation, road injuries, and seasonal distress through neighbourhood care networks.',
    activities: [
      'Daily nutritious feeding routes for stray dogs and community animals',
      'First-aid, vaccination coordination, and veterinary treatment referrals',
      'Community empathy workshops encouraging humane coexistence',
    ],
    socialImpact:
      'Over 50 stray animals receive consistent daily meals alongside timely rescue and medical care across volunteer neighbourhoods.',
    reachStat: '50+ Daily',
    reachLabel: 'Stray animals fed & cared for',
    image: '/images/jeev.webp',
    imageAlt: 'Community street dogs gathered around a meal during a Project Jeev feeding drive',
    caption: 'Fig. 4 — Morning community feeding route conducted by Project Jeev volunteers.',
    hashtag: '#ProjectJeev',
  },
  {
    id: 'udaan',
    index: '04',
    name: 'Project Udaan',
    focusArea: 'Women Empowerment',
    category: 'empowerment',
    headline: 'Skills today. Independence tomorrow.',
    shortDescription:
      'Vocational tailoring, handicrafts, digital literacy, self-help group mentorship, and menstrual health & legal rights awareness.',
    objective:
      'Enable rural and semi-urban women to achieve sustainable household income, financial literacy, and agency over their futures.',
    activities: [
      'Hands-on tailoring, stitching, and artisan craft training workshops',
      'Micro-enterprise and self-help group (SHG) financial literacy sessions',
      'Community dialogues on menstrual hygiene, health, and legal rights',
    ],
    socialImpact:
      'Transforms craft and vocational abilities into dignified livelihoods while strengthening women’s collective voice in local communities.',
    reachStat: '3,500+',
    reachLabel: 'Women trained & mentored',
    image: '/src/assets/images/project_udaan_women_1797780835235.jpg',
    imageAlt: 'Rural Indian women learning tailoring and stitching skills during a Project Udaan vocational workshop',
    caption: 'Fig. 5 — Women’s tailoring and livelihood cohort in a Project Udaan community workshop.',
    hashtag: '#ProjectUdaan',
  },
  {
    id: 'prakriti',
    index: '05',
    name: 'Project Prakriti',
    focusArea: 'Environment & Mission LiFE',
    category: 'empowerment',
    headline: 'Plant for a better tomorrow.',
    shortDescription:
      'Large-scale native sapling plantations, neighbourhood clean-up drives, water conservation campaigns, and Mission LiFE sustainability workshops.',
    objective:
      'Restore local green cover and cultivate everyday climate responsibility aligned with the national Mission LiFE framework.',
    activities: [
      'Monsoon and community sapling plantation drives with survival follow-up',
      'Save Water, Save Life and World Water Day conservation campaigns',
      'Plastic-reduction and public park clean-up initiatives with youth volunteers',
    ],
    socialImpact:
      'More than 20,000 saplings planted alongside practical ecological literacy programmes across schools and civic neighbourhoods.',
    reachStat: '20,000+',
    reachLabel: 'Native saplings planted',
    image: '/images/prakriti.webp',
    imageAlt: 'A volunteer hand gently watering a newly planted green sapling for Project Prakriti',
    caption: 'Fig. 6 — Sapling nurturing and water conservation stewardship under Project Prakriti.',
    hashtag: '#ProjectPrakriti',
  },
  {
    id: 'vikas',
    index: '06',
    name: 'Project Vikas',
    focusArea: 'Youth & Skill Development',
    category: 'education',
    headline: 'Transforming careers, one internship at a time.',
    shortDescription:
      'Structured PAN-India internship programmes across content, social outreach, research, and management to build real-world employability.',
    objective:
      'Bridge academic learning and purposeful civic work by training students and young graduates in practical workplace skills.',
    activities: [
      '1,000+ structured internship cohorts spanning communication, strategy, and outreach',
      'Mentored field research, awareness writing, and campaign execution tasks',
      'Career readiness workshops and verified certification upon completion',
    ],
    socialImpact:
      'Over 100,000 youth engaged and 30,000+ interns onboarded across India, multiplying grassroots awareness for every foundation cause.',
    reachStat: '30,000+',
    reachLabel: 'Interns onboarded PAN-India',
    image: '/src/assets/images/project_vikas_youth_1797780837119.jpg',
    imageAlt: 'Young Indian interns and coordinators collaborating around laptops and notebooks during Project Vikas',
    caption: 'Fig. 7 — Youth interns planning outreach campaigns under Project Vikas.',
    hashtag: '#ProjectVikas',
  },
];

export const CAMPAIGN_STORIES: CampaignStory[] = [
  {
    date: '22 March 2025',
    category: 'Environment · Mission LiFE',
    title: 'World Water Day 2025: Save Water, Save Life',
    summary:
      'With less than 1% of Earth’s water accessible and safe for consumption, InAmigos hosted an interactive citizen session on household water conservation and responsible stewardship.',
    location: 'Online PAN-India',
  },
  {
    date: '20 March 2025',
    category: 'Community Well-Being',
    title: 'International Day of Happiness 2025',
    summary:
      'Supporters and youth volunteers explored how everyday acts of kindness, shared meals, and civic empathy create measurable well-being in local neighbourhoods.',
    location: 'Rohtak & Online',
  },
  {
    date: '11 February 2025',
    category: 'Education & Equity',
    title: 'International Day of Women & Girls in Science',
    summary:
      'A special programme celebrating women innovators in STEM while mentoring young girls from community classrooms to pursue scientific careers.',
    location: 'Community Chapters',
  },
  {
    date: 'Ongoing Initiative',
    category: 'Sustainability Charter',
    title: 'Mission LiFE: Lifestyle for Environment',
    summary:
      'Inspired by the COP26 Lifestyle for Environment pledge, InAmigos chapters integrate zero-waste habits, sapling care, and local conservation into daily youth outreach.',
    location: '28 States',
  },
];

export const CREDENTIALS = [
  { label: 'Legal Status', value: 'Section 8 Registered Non-Profit' },
  { label: 'Tax Exemption', value: '80G & 12A Certified' },
  { label: 'Corporate Social Responsibility', value: 'CSR-1 Registered' },
  { label: 'Public Registry', value: 'NITI Aayog Registered' },
  { label: 'Quality Standard', value: 'ISO 9001:2015 Certified' },
];

export const CONTACT_INFO = {
  founded: '23 September 2020',
  founder: 'Mr. Govind Shukla',
  address: 'Ward No. 5, Gram Post, Sipat Ujwal Nagar, Bilaspur, Chhattisgarh — 495555',
  phone: '+91 626 730 9902',
  email: 'support@inamigosfoundation.org.in',
  altEmail: 'inamigosfoundation@gmail.com',
  website: 'https://inamigosfoundation.org.in/',
  instagram: 'https://www.instagram.com/inamigos/',
  facebook: 'https://www.facebook.com/inamigos.inamigos',
};
