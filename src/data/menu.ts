import { MenuCategory, MenuItem } from '@/models/types';

export const MENU_CATEGORIES: MenuCategory[] = [
  'Plov & Mains',
  'Salads',
  'Soups',
  'Tea & Drinks',
];

export const MENU_ITEMS: MenuItem[] = [
  {
    id: 'tashkent-plov',
    name: 'Tashkent Wedding Plov',
    category: 'Plov & Mains',
    priceUZS: 65000,
    prepTimeMinutes: 60,
    description:
      'Our signature slow-cooked cauldron plov with fragrant rice, tender lamb, sweet yellow carrots, chickpeas, whole roasted garlic, and quail eggs.',
    image: require('@/assets/images/dishes/plov.jpg'),
  },
  {
    id: 'lamb-shashlik',
    name: 'Charcoal Lamb Shashlik',
    category: 'Plov & Mains',
    priceUZS: 55000,
    prepTimeMinutes: 30,
    description:
      'Marinated lamb grilled over saxaul charcoal, served with pickled sweet onions, pomegranate seeds, fresh herbs, and warm tandoor bread.',
    image: require('@/assets/images/dishes/shashlik.jpg'),
  },
  {
    id: 'uyghur-lagman',
    name: 'Hand-Pulled Lagman',
    category: 'Plov & Mains',
    priceUZS: 48000,
    prepTimeMinutes: 35,
    description:
      'Freshly stretched noodles topped with slow-braised beef, crisp bell peppers, ripe tomatoes, garlic, and aromatic Uzbek spices.',
    image: require('@/assets/images/dishes/lagman.jpg'),
  },
  {
    id: 'tandoor-samsa',
    name: 'Tandoor Samsa (3 pcs)',
    category: 'Plov & Mains',
    priceUZS: 36000,
    prepTimeMinutes: 25,
    description:
      'Flaky clay-oven pastries filled with hand-chopped spiced beef and sweet onion, brushed with sesame seeds and served with tomato-herb sauce.',
    image: require('@/assets/images/dishes/samsa.jpg'),
  },
  {
    id: 'achichuk-salad',
    name: 'Achichuk Salad',
    category: 'Salads',
    priceUZS: 20000,
    prepTimeMinutes: 10,
    description:
      'The classic crisp companion to Tashkent plov: paper-thin ripe tomatoes, sweet white onions, fresh basil, dill, and a light touch of chili.',
    image: require('@/assets/images/dishes/achichuk.jpg'),
  },
  {
    id: 'mastava-soup',
    name: 'Mastava Rice Soup',
    category: 'Soups',
    priceUZS: 32000,
    prepTimeMinutes: 25,
    description:
      'Hearty traditional Uzbek soup simmered with beef, rice, carrots, tomatoes, and herbs, finished with a spoonful of cool sour cream.',
    image: require('@/assets/images/dishes/mastava.jpg'),
  },
  {
    id: 'pakhta-green-tea',
    name: 'Pakhta Green Tea Pot',
    category: 'Tea & Drinks',
    priceUZS: 15000,
    prepTimeMinutes: 5,
    description:
      'Fragrant hot green tea brewed in a traditional blue-and-white cotton-flower porcelain teapot, served with piyola cups for the whole table.',
    image: require('@/assets/images/dishes/green-tea.jpg'),
  },
];

export function getMenuItemById(id: string): MenuItem | undefined {
  return MENU_ITEMS.find((item) => item.id === id);
}
