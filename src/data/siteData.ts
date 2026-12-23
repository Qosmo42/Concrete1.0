export type IconName =
  | 'arrow'
  | 'drop'
  | 'down'
  | 'menu'
  | 'close'
  | 'search'
  | 'plus'
  | 'phone'
  | 'whatsapp'
  | 'pin'
  | 'mail'
  | 'globe'
  | 'check'
  | 'pause'
  | 'play'
  | 'tools'
  | 'spin'
  | 'water'
  | 'vibration'
  | 'warning';

export interface FaultCardData {
  art: string;
  detail: string;
  name: string;
  link: string;
  color: string;
  text: string;
  buttonBg: string;
}

export interface RepairStepData {
  title: string;
  text: string;
  art: string;
  alt: string;
}

export interface MachineTypeData {
  name: string;
  headline: string;
  description: string;
  art: string;
  alt: string;
}

export interface SymptomOption {
  label: string;
  icon: IconName;
}

export interface NavGroup {
  id: string;
  name: string;
  links: Array<[string, string]>;
}

export const SITE_NAME = 'Fazal A/C Shop';
export const PHONE_DISPLAY = '+971 58 631 8746';
export const PHONE_HREF = 'tel:+971586318746';
export const CONTACT_EMAIL = 'contact@fazalit.tech';
export const CONTACT_EMAIL_HREF = `mailto:${CONTACT_EMAIL}`;
export const WHATSAPP_HREF =
  'https://wa.me/971586318746?text=Hello%20Fazal%20A%2FC%20Shop%2C%20I%20need%20washing%20machine%20repair%20in%20Sharjah.';
export const SHOP_ADDRESS =
  '8CMG+Q23 - Al Shahba - Mughaider Suburb - Sharjah - United Arab Emirates';
export const MAP_QUERY = encodeURIComponent(SHOP_ADDRESS);
export const MAP_SEARCH_URL = `https://www.google.com/maps/search/?api=1&query=${MAP_QUERY}&hl=en`;
export const MAP_EMBED_URL = `https://maps.google.com/maps?q=${MAP_QUERY}&z=15&hl=en&output=embed`;

export const CONTAINER_CLASS = 'mx-auto w-full max-w-[1360px] px-4 sm:px-8 lg:px-14';
export const SECTION_TITLE_CLASS =
  'text-balance text-[26px] font-semibold leading-[1.2] sm:text-[34px] sm:leading-[1.25] md:text-[48px]';
export const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-12 items-center justify-center rounded-full bg-[#0b57d0] px-6 text-sm font-medium text-white hover:bg-[#0842a0] transition-colors';
export const TEXT_LINK_CLASS =
  'inline-flex min-h-11 items-center gap-2 font-medium text-[#0b57d0] hover:underline';

export function assetUrl(name: string, format: 'webp' | 'png' = 'webp'): string {
  return `/sharjah-repair/${name}.${format}`;
}

export const FAULT_CARDS: FaultCardData[] = [
  {
    art: 'pickup',
    detail: 'repair',
    name: 'Washer not draining or spinning?',
    link: 'Drainage or spin problems',
    color: 'bg-[#fce8e6]',
    buttonBg: 'bg-[#b3261e]',
    text: 'If clothes come out soaked or water stays in the drum, we check the filter, drain hose, pump, and spin system.',
  },
  {
    art: 'repair',
    detail: 'drum',
    name: 'Water leak repair',
    link: 'Water leaks',
    color: 'bg-[#fef7e0]',
    buttonBg: 'bg-[#865500]',
    text: 'We trace the leak to the hose, door seal, pump, or another connection and explain what needs fixing.',
  },
  {
    art: 'update',
    detail: 'drum',
    name: 'Washing machine drum repair',
    link: 'Drum noise or vibration',
    color: 'bg-[#e6f4ea]',
    buttonBg: 'bg-[#137333]',
    text: 'If the drum bangs, grinds, or shakes, we check the bearings, supports, and other moving parts before recommending a repair.',
  },
  {
    art: 'delivery',
    detail: 'update',
    name: 'Automatic washing machine repair',
    link: 'Automatic washer faults',
    color: 'bg-[#e8f0fe]',
    buttonBg: 'bg-[#0b57d0]',
    text: "We inspect front-load and top-load automatic washers that won't start, stop mid-cycle, or show an error code.",
  },
];

export const REPAIR_STEPS: RepairStepData[] = [
  {
    title: 'Pickup',
    text: 'We collect your washer in Sharjah.',
    art: 'pickup',
    alt: 'A technician moving a washing machine on a hand trolley',
  },
  {
    title: 'Repair',
    text: 'We identify the fault and fix it once you approve the quote.',
    art: 'repair',
    alt: 'A technician inspecting a washer in the workshop',
  },
  {
    title: 'Updates',
    text: 'We keep you updated on the repair.',
    art: 'update',
    alt: 'A technician checking a phone next to a washer',
  },
  {
    title: 'Return',
    text: 'We test your washer and bring it back to you.',
    art: 'delivery',
    alt: 'A front-load washing machine in a home laundry room',
  },
  {
    title: 'Payment',
    text: 'Review the invoice and pay at handover.',
    art: 'drum',
    alt: 'A clean washing machine drum',
  },
];

export const STORY_TILES = REPAIR_STEPS.slice(0, 4);

export const MACHINE_TYPES: MachineTypeData[] = [
  {
    name: 'Front-load washers',
    headline: 'Door, drum, and drainage faults',
    description:
      "We check for leaking door seals, cycles that won't finish, and water left in the drum.",
    art: 'delivery',
    alt: 'A white front-load washing machine',
  },
  {
    name: 'Top-load washers',
    headline: 'Filling, agitation, and spin faults',
    description:
      'Note whether the washer fills, agitates the clothes, and spins. That helps us narrow down the fault.',
    art: 'technician',
    alt: 'An appliance technician beside a washer',
  },
  {
    name: 'Washer-dryer combos',
    headline: 'Washing or drying problems',
    description:
      'Tell us where the cycle stops and whether an error code appears on the display.',
    art: 'repair',
    alt: 'A washer being inspected in the workshop',
  },
];

export const SYMPTOM_OPTIONS: SymptomOption[] = [
  { label: 'Won’t drain or spin', icon: 'spin' },
  { label: 'Water leak', icon: 'water' },
  { label: 'Noise or vibration', icon: 'vibration' },
  { label: 'Stops or shows an error', icon: 'warning' },
];

export const SYMPTOM_NOTES: string[] = [
  'Note whether water stays in the drum, whether the spin starts, and which cycle is affected.',
  'Note where the water appears and whether it leaks while filling, washing, or draining.',
  'Note whether the washer bangs, grinds, or shakes, and when it happens in the cycle.',
  'Write down the exact error code or note which lights come on when you try to start a cycle.',
];

export const FAQS: Array<[string, string]> = [
  [
    'Do you collect and return washers in Sharjah?',
    'Yes. We arrange pickup and return with you. Have your neighbourhood, building access details, and preferred time ready.',
  ],
  [
    'Will I get a quote before the repair?',
    'Yes. We inspect the washer, explain the work, and give you a quote. We only start repairs after you approve it.',
  ],
  [
    'How long does a repair take?',
    "It depends on the fault and parts availability. We'll give you an estimate after inspection and let you know if it changes.",
  ],
  [
    'What should I do if my washer is leaking?',
    "Stop using it. Turn off the water supply only if you can do so safely from a dry area. Don't touch the plug or controls if the area is wet.",
  ],
  [
    'When do I pay?',
    'You pay at handover, after reviewing the completed work and final invoice. Confirm the payment method with our team beforehand.',
  ],
];

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'about',
    name: 'About',
    links: [
      ['Experience and customer satisfaction', '#about'],
      ['Explore our service', '#intro-container'],
    ],
  },
  {
    id: 'repairs',
    name: 'Repairs',
    links: [
      ['Common washing machine faults', '#services'],
      ...FAULT_CARDS.map((card): [string, string] => [card.link, `#product-${card.art}-title`]),
      ['Washer types', '#machine-types'],
    ],
  },
  {
    id: 'process',
    name: 'How it works',
    links: [
      ['From pickup to payment', '#roadmap'],
      ['The repair journey', '#repair-videos'],
      ['Repair checklist', '#get-started'],
    ],
  },
  {
    id: 'help',
    name: 'Help',
    links: [
      ['Frequently asked questions', '#faqs'],
      ['What to prepare', '#get-started'],
      ['Customer care & contact form', '#contact'],
    ],
  },
];
