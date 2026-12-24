export interface LocalGeoConfig {
  country: string;
  divisionLabel: string;
  divisions: string[];
  districtLabel: string;
  districtsByDivision: Record<string, string[]>;
  universities: string[];
}

export const LOCAL_GEO_CONFIG: Record<string, LocalGeoConfig> = {
  Bangladesh: {
    country: 'Bangladesh',
    divisionLabel: 'Division',
    divisions: [
      'Any Division',
      'Dhaka',
      'Chattogram',
      'Rajshahi',
      'Khulna',
      'Sylhet',
      'Barishal',
      'Rangpur',
      'Mymensingh',
    ],
    districtLabel: 'District',
    districtsByDivision: {
      Dhaka: ['Any District', 'Dhaka', 'Gazipur', 'Narayanganj', 'Tangail', 'Narsingdi', 'Faridpur'],
      Chattogram: ['Any District', 'Chattogram', 'Cox’s Bazar', 'Cumilla', 'Noakhali', 'Feni', 'Brahmanbaria'],
      Rajshahi: ['Any District', 'Rajshahi', 'Bogura', 'Pabna', 'Sirajganj', 'Naogaon'],
      Khulna: ['Any District', 'Khulna', 'Jessore', 'Kushtia', 'Satkhira', 'Bagerhat'],
      Sylhet: ['Any District', 'Sylhet', 'Moulvibazar', 'Habiganj', 'Sunamganj'],
      Barishal: ['Any District', 'Barishal', 'Patuakhali', 'Bhola', 'Pirojpur'],
      Rangpur: ['Any District', 'Rangpur', 'Dinajpur', 'Nilphamari', 'Gaibandha'],
      Mymensingh: ['Any District', 'Mymensingh', 'Jamalpur', 'Netrokona', 'Sherpur'],
    },
    universities: [
      'Any University',
      'University of Dhaka (DU)',
      'BUET',
      'North South University (NSU)',
      'BRAC University',
      'Independent University (IUB)',
      'Jahangirnagar University (JU)',
      'CUET',
      'RUET',
      'KUET',
      'SUST',
      'University of Chittagong (CU)',
      'Rajshahi University (RU)',
      'East West University (EWU)',
      'AIUB',
      'UIU',
    ],
  },
  'United States': {
    country: 'United States',
    divisionLabel: 'State',
    divisions: [
      'Any State',
      'California',
      'New York',
      'Texas',
      'Florida',
      'Illinois',
      'Washington',
      'Massachusetts',
    ],
    districtLabel: 'City / Metro',
    districtsByDivision: {
      California: ['Any City', 'Los Angeles', 'San Francisco', 'San Diego', 'San Jose'],
      'New York': ['Any City', 'New York City', 'Brooklyn', 'Buffalo', 'Albany'],
      Texas: ['Any City', 'Austin', 'Houston', 'Dallas', 'San Antonio'],
      Florida: ['Any City', 'Miami', 'Orlando', 'Tampa', 'Jacksonville'],
      Illinois: ['Any City', 'Chicago', 'Naperville', 'Evanston'],
      Washington: ['Any City', 'Seattle', 'Bellevue', 'Tacoma'],
      Massachusetts: ['Any City', 'Boston', 'Cambridge', 'Worcester'],
    },
    universities: [
      'Any University',
      'Harvard University',
      'MIT',
      'Stanford University',
      'UC Berkeley',
      'UCLA',
      'NYU',
      'Columbia University',
      'UT Austin',
      'University of Washington',
    ],
  },
  India: {
    country: 'India',
    divisionLabel: 'State',
    divisions: [
      'Any State',
      'West Bengal',
      'Maharashtra',
      'Delhi NCR',
      'Karnataka',
      'Tamil Nadu',
      'Telangana',
      'Uttar Pradesh',
    ],
    districtLabel: 'City / District',
    districtsByDivision: {
      'West Bengal': ['Any City', 'Kolkata', 'Howrah', 'Siliguri', 'Durgapur'],
      Maharashtra: ['Any City', 'Mumbai', 'Pune', 'Nagpur', 'Thane'],
      'Delhi NCR': ['Any City', 'New Delhi', 'Gurugram', 'Noida', 'Faridabad'],
      Karnataka: ['Any City', 'Bengaluru', 'Mysuru', 'Mangaluru'],
      'Tamil Nadu': ['Any City', 'Chennai', 'Coimbatore', 'Madurai'],
      Telangana: ['Any City', 'Hyderabad', 'Warangal'],
      'Uttar Pradesh': ['Any City', 'Lucknow', 'Kanpur', 'Varanasi', 'Agra'],
    },
    universities: [
      'Any University',
      'IIT Delhi',
      'IIT Bombay',
      'Jadavpur University',
      'University of Calcutta',
      'Delhi University (DU)',
      'IISc Bengaluru',
      'NIT Trichy',
      'Presidency University',
    ],
  },
  'United Kingdom': {
    country: 'United Kingdom',
    divisionLabel: 'Region',
    divisions: ['Any Region', 'London', 'South East', 'North West', 'Scotland', 'Wales'],
    districtLabel: 'City',
    districtsByDivision: {
      London: ['Any City', 'Central London', 'East London', 'West London'],
      'South East': ['Any City', 'Oxford', 'Brighton', 'Reading'],
      'North West': ['Any City', 'Manchester', 'Liverpool'],
      Scotland: ['Any City', 'Edinburgh', 'Glasgow'],
      Wales: ['Any City', 'Cardiff', 'Swansea'],
    },
    universities: [
      'Any University',
      'University of Oxford',
      'University of Cambridge',
      'Imperial College London',
      'UCL',
      'University of Edinburgh',
      'University of Manchester',
    ],
  },
  Canada: {
    country: 'Canada',
    divisionLabel: 'Province',
    divisions: ['Any Province', 'Ontario', 'British Columbia', 'Quebec', 'Alberta'],
    districtLabel: 'City',
    districtsByDivision: {
      Ontario: ['Any City', 'Toronto', 'Ottawa', 'Waterloo'],
      'British Columbia': ['Any City', 'Vancouver', 'Victoria'],
      Quebec: ['Any City', 'Montreal', 'Quebec City'],
      Alberta: ['Any City', 'Calgary', 'Edmonton'],
    },
    universities: [
      'Any University',
      'University of Toronto',
      'UBC',
      'McGill University',
      'University of Waterloo',
      'McMaster University',
    ],
  },
  Japan: {
    country: 'Japan',
    divisionLabel: 'Prefecture',
    divisions: ['Any Prefecture', 'Tokyo', 'Osaka', 'Kyoto', 'Kanagawa', 'Hokkaido'],
    districtLabel: 'Ward / City',
    districtsByDivision: {
      Tokyo: ['Any City', 'Shibuya', 'Shinjuku', 'Minato', 'Setagaya'],
      Osaka: ['Any City', 'Umeda', 'Namba', 'Sakai'],
      Kyoto: ['Any City', 'Kyoto City', 'Uji'],
      Kanagawa: ['Any City', 'Yokohama', 'Kawasaki'],
      Hokkaido: ['Any City', 'Sapporo', 'Otaru'],
    },
    universities: [
      'Any University',
      'University of Tokyo',
      'Kyoto University',
      'Waseda University',
      'Keio University',
      'Osaka University',
    ],
  },
};

export const INTERNATIONAL_COUNTRIES = [
  'Bangladesh',
  'United States',
  'United Kingdom',
  'Canada',
  'India',
  'Japan',
  'Sweden',
  'France',
  'Australia',
  'South Korea',
  'Germany',
  'Brazil',
  'Singapore',
  'UAE',
];

export const AGE_RANGE_OPTIONS = ['18 – 24', '18 – 30', '18 – 40', '25 – 45', '18+'];

export interface InterestCategory {
  id: string;
  label: string;
  items: string[];
}

export const INTEREST_CATEGORIES: InterestCategory[] = [
  {
    id: 'music',
    label: 'Music & Vibes',
    items: ['Lo-fi', 'Indie', 'Pop', 'Rock', 'Hip-Hop', 'Classical', 'Late Night Talk', 'Podcasts'],
  },
  {
    id: 'entertainment',
    label: 'Entertainment & Culture',
    items: ['Movies', 'Anime', 'Gaming', 'K-Drama', 'Series', 'Stand-up Comedy', 'Photography'],
  },
  {
    id: 'tech',
    label: 'Tech & Career',
    items: ['Programming', 'AI & Tech', 'Startups', 'Design', 'Finance', 'Productivity'],
  },
  {
    id: 'lifestyle',
    label: 'Lifestyle & Travel',
    items: ['Travel', 'Coffee', 'Food', 'Fitness', 'Fashion', 'Minimalism', 'Nature'],
  },
  {
    id: 'creative',
    label: 'Books & Creative',
    items: ['Books', 'Writing', 'Art', 'Philosophy', 'History', 'Languages'],
  },
  {
    id: 'sports',
    label: 'Sports & Outdoors',
    items: ['Football', 'Cricket', 'Basketball', 'Cycling', 'Hiking', 'Chess'],
  },
];

export interface VibeRoom {
  id: string;
  title: string;
  subtitle: string;
  interestTag: string;
  activeCount: number;
  mode: 'voice' | 'chat';
}

export const HOME_VIBE_ROOMS: VibeRoom[] = [
  {
    id: 'room-night-owl',
    title: 'Late Night Talk',
    subtitle: 'Calm voice conversations after dark',
    interestTag: 'Late Night Talk',
    activeCount: 284,
    mode: 'voice',
  },
  {
    id: 'room-language',
    title: 'Language Exchange',
    subtitle: 'Practice English, Japanese, French & more',
    interestTag: 'Languages',
    activeCount: 196,
    mode: 'voice',
  },
  {
    id: 'room-tech',
    title: 'Tech & Startups',
    subtitle: 'Builders, designers & curious minds',
    interestTag: 'Startups',
    activeCount: 142,
    mode: 'chat',
  },
  {
    id: 'room-music',
    title: 'Music & Cinema',
    subtitle: 'Share playlists, films & creative picks',
    interestTag: 'Movies',
    activeCount: 218,
    mode: 'chat',
  },
];

export function detectLocalCountry(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.includes('Dhaka')) return 'Bangladesh';
    if (tz.includes('Kolkata') || tz.includes('Calcutta')) return 'India';
    if (tz.includes('Tokyo')) return 'Japan';
    if (tz.includes('London')) return 'United Kingdom';
    if (tz.includes('Toronto') || tz.includes('Vancouver')) return 'Canada';
    if (tz.startsWith('America/')) return 'United States';
  } catch {
    // Fallback below
  }
  return 'Bangladesh';
}
