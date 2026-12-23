import { IMAGES, type ProductReview } from './catalog';

export interface StoreOutlet {
  id: string;
  name: string;
  region: 'Queensland, Australia';
  address: string;
  phone: string;
  hours: string;
  isFlagship?: boolean;
  pickupReady: string;
  coordinates: { lat: number; lng: number };
}

export const STORE_ADDRESS = 'Everleigh Estate Greenbank, Australia';

export const STORE_OUTLETS: StoreOutlet[] = [
  {
    id: 'everleigh-greenbank',
    name: 'OneBakeVilla Studio',
    region: 'Queensland, Australia',
    address: 'Everleigh Estate Greenbank, Australia',
    phone: '+61-430-401-154',
    hours: 'Mon–Sun: 8:00 AM – 8:00 PM',
    isFlagship: true,
    pickupReady: 'Ready in 45 mins',
    coordinates: { lat: -27.7388, lng: 152.9888 },
  },
];

export const INITIAL_REVIEWS: ProductReview[] = [
  {
    id: 'rev-1',
    author: 'Alimat Olanrewaju',
    location: 'Greenbank, QLD',
    rating: 5,
    date: 'December 2026',
    comment: 'Good and tasty — OneBakeVilla team are doing well. The marble cake stayed moist two days after the party.',
    productHandle: 'marble-cake',
  },
  {
    id: 'rev-2',
    author: 'Miracle Adedoyin',
    location: 'Everleigh Estate, Greenbank',
    rating: 5,
    date: 'December 2026',
    comment: 'It has been an amazing experience. I love the fast WhatsApp response, neat inscription, and attention to details.',
    productHandle: 'onebakevilla-premium',
  },
  {
    id: 'rev-3',
    author: 'Oredipe Damilare',
    location: 'Springfield Lakes, QLD',
    rating: 5,
    date: 'November 2026',
    comment: 'Great delivery every single time! They always come through within the promised slot—already booked next month too.',
    productHandle: 'onebakevilla-classic',
  },
  {
    id: 'rev-4',
    author: 'Timothy Aderogba',
    location: 'Park Ridge, QLD',
    rating: 5,
    date: 'November 2026',
    comment: 'Their cakes are the best available in the area. Delivered chilled and intact right before our anniversary dinner.',
    productHandle: 'double-delight-high',
  },
  {
    id: 'rev-5',
    author: 'Timmy Balogun',
    location: 'Logan Reserve, QLD',
    rating: 5,
    date: 'October 2026',
    comment: 'Ordered Chocolate Magic at noon and had it on our table by 3 PM. The ganache was rich without being overly sweet.',
    productHandle: 'chocolate-magic',
  },
  {
    id: 'rev-6',
    author: 'Chidinma Okafor',
    location: 'Brisbane South, QLD',
    rating: 4,
    date: 'October 2026',
    comment: 'Picked up two boxes of Signature Cupcakes and Banana Loaves from Everleigh Estate. Fresh out of the oven and well packaged.',
    productHandle: 'banana-loaves',
  },
];

export interface FaqItem {
  id: string;
  category:
    | 'Cake Flavours'
    | 'Custom Orders'
    | 'Delivery'
    | 'Pickup'
    | 'Payments'
    | 'Cancellations'
    | 'Advance Bookings'
    | 'Promotions';
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-1',
    category: 'Cake Flavours',
    question: 'What sponge flavours are baked daily for ready-to-order cakes?',
    answer:
      'Every OneBakeVilla outlet bakes Vanilla, Classic Marble, Double Delight (Vanilla & Chocolate), Red Velvet & Chocolate, Chocolate Magic, and Spiced Fruit Cake fresh daily.',
  },
  {
    id: 'faq-2',
    category: 'Cake Flavours',
    question: 'Do you offer non-alcoholic fruit cakes or nut-free options?',
    answer:
      'Yes. Our fruit cakes can be prepared completely alcohol-free using natural citrus juice maceration. Let us know in the order note at checkout if you require a nut-free sponge.',
  },
  {
    id: 'faq-3',
    category: 'Custom Orders',
    question: 'How far in advance should I book a custom or fondant cake?',
    answer:
      'Buttercream customisations usually need 24 hours notice, while sculpted fondant cakes and tiered wedding cakes require 48 to 72 hours so our decorators can craft sugar flowers and toppers properly.',
  },
  {
    id: 'faq-4',
    category: 'Custom Orders',
    question: 'Can I match my cake colours to an event theme or brand palette?',
    answer:
      'Yes. On any cake product page you can select your preferred decoration style or include colour and inscription notes for our cake studio team at checkout.',
  },
  {
    id: 'faq-5',
    category: 'Delivery',
    question: 'How does same-day delivery work?',
    answer:
      'Orders placed before 3:00 PM for ready-today cakes qualify for same-day delivery in chilled vehicles from our Everleigh Estate Greenbank, Australia studio within 2–5 hours, depending on your zone.',
  },
  {
    id: 'faq-6',
    category: 'Delivery',
    question: 'What areas do you deliver to around Greenbank?',
    answer:
      'We bake and dispatch directly from Everleigh Estate Greenbank, Australia, serving Greenbank, Springfield Lakes, Park Ridge, Logan, and greater Brisbane suburbs.',
  },
  {
    id: 'faq-7',
    category: 'Pickup',
    question: 'Is store pickup free and how quickly is my cake ready?',
    answer:
      'Studio pickup at Everleigh Estate Greenbank, Australia is always $0. Ready-today catalog cakes are packed and ready for collection within 45–60 minutes of order confirmation.',
  },
  {
    id: 'faq-8',
    category: 'Payments',
    question: 'How do payments work after I book my order?',
    answer:
      'Once you send your booking on WhatsApp, our bakery team confirms availability for your date and time and shares direct payment instructions inside WhatsApp—no online card details are collected on the site.',
  },
  {
    id: 'faq-9',
    category: 'Cancellations',
    question: 'Can I reschedule or cancel an order?',
    answer:
      'Date or delivery-slot changes are free up to 24 hours before dispatch. Custom orders already in decoration cannot be cancelled, though we can reschedule delivery within 48 hours.',
  },
  {
    id: 'faq-10',
    category: 'Advance Bookings',
    question: 'Can I book a birthday or wedding cake weeks in advance?',
    answer:
      'Yes—choose any future delivery or pickup date when booking your order via WhatsApp. Wedding cakes over $350 can also be scheduled with our Greenbank studio team weeks ahead.',
  },
  {
    id: 'faq-11',
    category: 'Promotions',
    question: 'Are there loyalty discounts or promo codes available?',
    answer:
      'Yes! Returning shoppers earn OneBakeVilla Rewards points automatically, and you can apply active codes such as VILLA10 (10% off) or CELEBRATE5 (5% off) directly in your bag or checkout.',
  },
];

export interface JournalArticle {
  slug: string;
  title: string;
  category: 'Celebration Guides' | 'Behind the Bakery' | 'Flavour Notes';
  date: string;
  readTime: string;
  author: string;
  excerpt: string;
  image: string;
  featured?: boolean;
  body: string[];
}

export const JOURNAL_ARTICLES: JournalArticle[] = [
  {
    slug: 'choosing-the-right-cake-size-for-your-guest-list',
    title: 'How to Choose the Exact Cake Size for Your Guest List',
    category: 'Celebration Guides',
    date: 'December 4, 2026',
    readTime: '4 min read',
    author: 'OneBakeVilla Studio',
    excerpt:
      'From intimate 8-inch dinner cakes to three-tier wedding centrepieces, here is our baker-tested portion guide so nobody misses a slice.',
    image: IMAGES.anniversaryDouble,
    featured: true,
    body: [
      'One of the first questions customers ask our Greenbank studio team is simple: how many people will a Single 10-inch or Double 12-inch cake actually serve? Because celebrations often bring unexpected extra guests, choosing the right pan diameter and tier height makes all the difference.',
      'For intimate family dinners of 6 to 10 guests, a Single 8-inch buttercream cake gives generous celebration slices with little waste. Stepping up to a Single 10-inch serves 12 to 18 guests comfortably—our most popular birthday choice.',
      'Once your guest list crosses 30 people, height becomes your best friend. A Double 10-inch cake delivers two full stacked sponges (40–45 party portions) while maintaining dramatic visual presence on the table without taking up excessive width.',
      'For weddings, milestone 50th birthdays, and corporate launches above 80 guests, we recommend pairing a 2-tier or 3-tier display cake with pre-cut kitchen trays of Double Delight or Red Velvet so service stays fast and elegant.',
    ],
  },
  {
    slug: 'buttercream-vs-fondant-in-humid-weather',
    title: 'Buttercream vs. Fondant: Keeping Your Cake Crisp in Warm Weather',
    category: 'Behind the Bakery',
    date: 'November 19, 2026',
    readTime: '3 min read',
    author: 'Head Pastry Chef, OneBakeVilla',
    excerpt:
      'What happens inside our chilled kitchens and delivery vans to keep satin finishes sharp from studio to doorstep.',
    image: IMAGES.customFondant,
    body: [
      'Warm weather and humidity require deliberate pastry engineering. Whether you prefer whipped buttercream rosettes or sculpted satin fondant, temperature control from oven cooling to doorstep handover determines how clean your cake looks when photos start.',
      'Buttercream cakes offer melt-in-the-mouth richness and lighter sweetness. We whip ours with high-melting-point cultured butter blends and chill every crumb-coated tier before final pleating.',
      'Fondant shines when you need architectural edges, hand-sculpted bows, or outdoor reception durability. Underneath our rolled marshmallow fondant sits a thin chocolate ganache shield that locks moisture inside the sponge while keeping the exterior firm.',
    ],
  },
  {
    slug: 'inside-our-red-velvet-and-chocolate-magic-pairing',
    title: 'Why Double Delight & OneBakeVilla Mix Remain Our #1 Requested Flavours',
    category: 'Flavour Notes',
    date: 'November 2, 2026',
    readTime: '3 min read',
    author: 'OneBakeVilla Editorial',
    excerpt:
      'Balancing buttermilk cocoa tang, Madagascan vanilla, and 70% dark chocolate ganache for guests of every age.',
    image: IMAGES.dessertChocolateVelvet,
    body: [
      'Every celebration table has two camps: guests who swear by fluffy vanilla sponge and guests who reach straight for dark chocolate. That simple truth inspired our Double Delight and OneBakeVilla Mix combinations.',
      'In OneBakeVilla Mix, we pair crimson buttermilk red velvet with rich espresso-kissed chocolate fudge sponge, separated by whipped cream cheese frosting and finished under glossy dark ganache rosettes.',
      'The result cuts cleanly, photographs vividly, and keeps sweetness balanced so guests finish every forkful.',
    ],
  },
  {
    slug: 'same-day-cake-gifting-etiquette',
    title: 'Last-Minute Celebration? Our Same-Day Cake Gifting Checklist',
    category: 'Celebration Guides',
    date: 'October 14, 2026',
    readTime: '3 min read',
    author: 'OneBakeVilla Concierge',
    excerpt:
      'How to send a personalised buttercream cake, sparkler kit, and handwritten note in under four hours.',
    image: IMAGES.treatsLoafCupcakes,
    body: [
      'Forgotten anniversaries and surprise office promotions happen to the best of us. Because our bakeries stock freshly baked sponges every morning, same-day delivery never feels rushed.',
      'Place your order before 3:00 PM for ready-today buttercream, dessert cakes, cupcakes, or banana loaves, include the recipient phone number and custom inscription, and add our acrylic topper kit for instant celebration impact.',
    ],
  },
];
