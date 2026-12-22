export interface CouplePhoto {
  id: string;
  src: string;
  alt: string;
  caption: string;
  subtitle: string;
  objectPosition?: string;
}

export interface WeddingEvent {
  id: string;
  title: string;
  marathiTitle: string;
  date: string;
  day: string;
  time: string;
  venue: string;
  address: string;
  description: string;
  mapUrl: string;
  iconType: 'nanmukh' | 'sakshagandha' | 'wedding' | 'dinner';
}

export const COUPLE_DATA = {
  groom: {
    honorific: 'Upasak',
    name: 'Tushar',
    fullName: 'Tushar Badrinath Rane',
    qualification: 'B.E., MBA',
    grandparents: 'Grandson of Smt. Tulsabai & Late Shenu Tukaram Rane',
    parents: 'Eldest son of Smt. Nita & Shri Badrinath Shenu Rane',
    address: '402 Vrindavan Park, A Wing, Vitthalwadi, Dehu-Alandi Road, Pune',
  },
  bride: {
    honorific: 'Upasika',
    name: 'Sakshi',
    fullName: 'Sakshi Ashok Sawant',
    qualification: 'B.E., MBA',
    grandparents: 'Granddaughter of Late Phulabai & Late Hanumant Narsu Sawant',
    parents: 'Eldest daughter of Smt. Sandhya & Shri Ashok Hanumant Sawant',
    address: '303 Vardant Park, Mukai Chowk, Kiwale, Dist. Pune',
  },
  weddingDateIso: '2027-02-14T18:05:00+05:30',
  weddingDateDisplay: 'Sunday, 14 February 2027',
  weddingTimeDisplay: '6:05 PM',
  paliMotto: 'Prajna · Sheel · Karuna',
  triratnaGreeting: 'With warm Jai Bhim, following the Triple Gem — Buddha, Dhamma & Sangha',
  witnessStatement:
    'Bearing witness to the sacred portraits of Tathagata Mahakaruni Bhagwan Gautam Buddha and Vishwaratna Dr. Babasaheb Ambedkar, on Sunday, 14th February 2027 at 6:05 PM.',
  invitationBody:
    'With the blessings of the Buddha, Dhamma and Sangha, and with the love and blessings of our elders, we cordially invite you to grace the auspicious occasion of the wedding of',
  invitationClosing:
    'We humbly request your gracious presence along with your family to shower your auspicious blessings upon the bride and groom on this sacred occasion.',
};

export const COUPLE_PHOTOS: CouplePhoto[] = [
  {
    id: 'hero-portrait',
    src: '/assets/aistudio/tushar_6_b28b6d77.jpg',
    alt: 'Tushar and Sakshi gazing lovingly at each other in traditional attire',
    caption: 'A Promise in Green & Gold',
    subtitle: 'Together in Dhamma and Love',
    objectPosition: '50% 22%',
  },
  {
    id: 'forehead-blessing',
    src: '/assets/aistudio/tushar2_70a8f136.jpg',
    alt: 'Tushar and Sakshi touching foreheads while holding hands',
    caption: 'Serenity & Togetherness',
    subtitle: 'Two hearts guided by Prajna and Karuna',
    objectPosition: '50% 20%',
  },
  {
    id: 'gentle-embrace',
    src: '/assets/aistudio/tushar3_0e049d7f.jpg',
    alt: 'Tushar and Sakshi sharing a warm smile together',
    caption: 'Radiant Joy',
    subtitle: 'Celebrating a lifelong bond of respect',
    objectPosition: '50% 22%',
  },
  {
    id: 'monsoon-walk',
    src: '/assets/aistudio/tushar4_2f32692d.jpg',
    alt: 'Tushar and Sakshi walking hand in hand down a tree-lined stone pathway',
    caption: 'Walking Together',
    subtitle: 'Stepping toward Sunday, 14 February 2027',
    objectPosition: '50% 18%',
  },
  {
    id: 'timeless-monochrome',
    src: '/assets/aistudio/tushar1_04a194ea.jpg',
    alt: 'Black and white editorial photograph of Tushar and Sakshi strolling through tall palms',
    caption: 'Timeless Companionship',
    subtitle: 'Side by side on every path ahead',
    objectPosition: '50% 22%',
  },
];

export const VENUE_DATA = {
  primaryName: 'Shri Bapdev Maharaj Lawns',
  primaryMarathi: 'श्री बापदेव महाराज लॉन्स',
  primaryAddress: 'At Post Kiwale, Tal. Haveli, Dist. Pune, Maharashtra',
  primaryShort: 'Kiwale, Tal. Haveli, Dist. Pune',
  primaryMapQuery: 'Shri Bapdev Maharaj Lawns, Kiwale, Pune, Maharashtra',
  primaryDirectionsUrl:
    'https://www.google.com/maps/search/?api=1&query=Shri+Bapdev+Maharaj+Lawns+Kiwale+Pune+Maharashtra',
  primaryEmbedUrl:
    'https://maps.google.com/maps?q=Shri%20Bapdev%20Maharaj%20Lawns,%20Kiwale,%20Pune&t=&z=14&ie=UTF8&iwloc=&output=embed',
  secondaryName: 'Sant Tukaram Lawns',
  secondaryAddress: 'Dehu, Dist. Pune, Maharashtra',
  secondaryDirectionsUrl:
    'https://www.google.com/maps/search/?api=1&query=Sant+Tukaram+Lawns+Dehu+Pune+Maharashtra',
};

export const WEDDING_EVENTS: WeddingEvent[] = [
  {
    id: 'nanmukh',
    title: 'Nanmukh & Haldi Ceremony',
    marathiTitle: 'नानमुख समारंभ',
    date: '13 February 2027',
    day: 'Saturday',
    time: '5:30 PM',
    venue: 'Sant Tukaram Lawns',
    address: 'Dehu, Dist. Pune',
    description:
      'An auspicious pre-wedding gathering of family elders and well-wishers to bless the couple ahead of the sacred union.',
    mapUrl: VENUE_DATA.secondaryDirectionsUrl,
    iconType: 'nanmukh',
  },
  {
    id: 'sakshagandha',
    title: 'Sakshagandha Ceremony',
    marathiTitle: 'साक्षगंध समारंभ',
    date: '14 February 2027',
    day: 'Sunday',
    time: '5:30 PM',
    venue: 'Shri Bapdev Maharaj Lawns',
    address: 'At Post Kiwale, Tal. Haveli, Dist. Pune',
    description:
      'The formal ceremonial betrothal and joyous exchange of blessings between both families at the wedding venue.',
    mapUrl: VENUE_DATA.primaryDirectionsUrl,
    iconType: 'sakshagandha',
  },
  {
    id: 'wedding',
    title: 'Mangal Parinay (Wedding)',
    marathiTitle: 'मंगल परिणय',
    date: '14 February 2027',
    day: 'Sunday',
    time: '6:05 PM',
    venue: 'Shri Bapdev Maharaj Lawns',
    address: 'At Post Kiwale, Tal. Haveli, Dist. Pune',
    description:
      'Traditional Buddhist wedding solemnized with Trisarana, Panchashila, and Mangalashtaka under the witness of Lord Buddha and Dr. Babasaheb Ambedkar.',
    mapUrl: VENUE_DATA.primaryDirectionsUrl,
    iconType: 'wedding',
  },
  {
    id: 'dinner',
    title: 'Bhojan Samarambh (Wedding Feast)',
    marathiTitle: 'भोजन समारंभ',
    date: '14 February 2027',
    day: 'Sunday',
    time: '6:00 PM – 10:00 PM',
    venue: 'Shri Bapdev Maharaj Lawns',
    address: 'At Post Kiwale, Tal. Haveli, Dist. Pune',
    description:
      'A warm celebratory dinner hosted with gratitude for all guests, relatives, and friends.',
    mapUrl: VENUE_DATA.primaryDirectionsUrl,
    iconType: 'dinner',
  },
];

export const FAMILY_DIRECTORY = {
  officiant: {
    title: 'Venerable Officiant (Vidhikarte)',
    names: ['Bhante Sudarshan'],
  },
  bauddhacharya: {
    title: 'Bauddhacharya',
    names: ['Shri Prakash Gaikwad', 'Shri Vijay Chavan'],
  },
  hosts: {
    title: 'Humble Hosts (Aaple Namra)',
    subtitle: 'Rane Family',
    couples: [
      'Sou. Nanda & Shri Bhagwan Shenu Rane',
      'Sou. Nita & Shri Badrinath Shenu Rane',
      'Sou. Satyabhama & Shri Ganesh Shenu Rane',
      'Sou. Manisha & Shri Vishwas Bhagwan Rane',
      'Sou. Pushpamitra & Shri Manohar Shenu Rane',
      'Sou. Puja & Shri Ankit Manohar Rane',
      'Sou. Lalita & Shri Ramesh Shenu Rane',
      'Sou. Usha & Shri Prakash Gadbad Rane',
      'Sou. Jyoti & Shri Kailas Gadbad Rane',
    ],
  },
  coordinators: {
    title: 'Coordinators (Karyavahak)',
    names: [
      'Shri Rushikesh Ramesh Rane',
      'Shri Mayur Manohar Rane',
      'Shri Nikhil Govinda Dahake',
      'Shri Abhishek Ganesh Rane',
      'Shri Sarthak Badrinath Rane',
      'Shri Shriganesh Ramratan Patil',
      'Shri Ajit Dilip Sawale',
      'Shri Sanskar Chandrakant Mali',
      'Shri Said Farukh Mulani',
      'Shri Suraj Bhagwan Raut',
    ],
  },
  chiefGuests: {
    title: 'Distinguished Guests (Pramukh Upasthiti)',
    guests: [
      { name: 'Shri Prasad Deshpande', affiliation: 'Bekaert, India' },
      { name: 'Shri Rahul Ghumare', affiliation: 'CIE, India' },
    ],
  },
  kilbilParivar: {
    title: 'Kilbil Parivar (Little Blessings)',
    names: ['Vinit', 'Mitali', 'Viraj', 'Julie'],
  },
  closingFamilyLine: 'All Members of the Rane Family & Beloved Relatives',
};
