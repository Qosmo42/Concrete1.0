import type { MenuItem } from '@/types/models';

// Mock menu data for the MVP. All photos are local assets shown with expo-image.
export const MENU_ITEMS: MenuItem[] = [
  {
    id: 'tashkent-plov',
    name: 'Tashkent Plov',
    category: 'Plov',
    description:
      'Our house plov: fluffy devzira rice slow-cooked with tender beef, yellow carrots, chickpeas and barberries. Finished with roasted garlic and quail eggs.',
    price: 45000,
    prepTime: 60,
    image: require('@/assets/images/tashkent-plov.jpg'),
    isAvailable: true,
  },
  {
    id: 'achichuk-salad',
    name: 'Achichuk Salad',
    category: 'Salads',
    description:
      'Paper-thin tomatoes and sweet red onion with fresh basil, a crackle of black pepper and a light drizzle of oil.',
    price: 15000,
    prepTime: 10,
    image: require('@/assets/images/achichuk-salad.jpg'),
    isAvailable: true,
  },
  {
    id: 'samarkand-plov',
    name: 'Samarkand Plov',
    category: 'Plov',
    description:
      'A lighter, golden plov from Samarkand with tender beef, chickpeas, barberries and whole roasted garlic.',
    price: 52000,
    prepTime: 65,
    image: require('@/assets/images/samarkand-plov.jpg'),
    isAvailable: true,
  },
  {
    id: 'bukhara-beef-plov',
    name: 'Bukhara Beef Plov',
    category: 'Plov',
    description:
      'A generous celebration plov for sharing: beef, yellow carrots, chickpeas, raisins and quail eggs piled high on patterned rice.',
    price: 55000,
    prepTime: 70,
    image: require('@/assets/images/festival-plov.jpg'),
    isAvailable: true,
  },
  {
    id: 'spring-shakarob',
    name: 'Spring Shakarob Salad',
    category: 'Salads',
    description:
      'Spring shakarob: chopped ripe tomatoes, onion, fresh basil and dill with a bright, light dressing.',
    price: 18000,
    prepTime: 10,
    image: require('@/assets/images/spring-salad.jpg'),
    isAvailable: true,
  },
  {
    id: 'carrot-salad',
    name: 'Carrot Salad (Markovcha)',
    category: 'Salads',
    description:
      'Crunchy julienned carrots with garlic, sesame seeds and fresh herbs — a bright, refreshing side.',
    price: 16000,
    prepTime: 10,
    image: require('@/assets/images/carrot-salad.jpg'),
    isAvailable: true,
  },
];
