import { ImageSourcePropType } from 'react-native';

/**
 * Domain model types matching docs/uml/class-diagram.png
 */

export type BookingStatus = 'requested' | 'confirmed' | 'cancelled';

export type MenuCategory =
  | 'Plov & Mains'
  | 'Salads'
  | 'Soups'
  | 'Tea & Drinks';

export interface Customer {
  name: string;
  phone: string;
}

export interface Table {
  number: number;
  seats: number;
}

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  priceUZS: number;
  prepTimeMinutes: number;
  description: string;
  image: ImageSourcePropType;
}

export interface OrderItem {
  menuItemId: string;
  quantity: number;
}

export interface PreOrder {
  items: OrderItem[];
  submittedAt: string;
  notes: string;
  totalUZS: number;
  kitchenStartTime: string;
}

export interface Booking {
  id: string;
  confirmationNumber: string;
  customer: Customer;
  tableNumber: number;
  tableSeats: number;
  date: string;      // e.g. "Fri, Dec 25"
  time: string;      // e.g. "19:00"
  guests: number;
  status: BookingStatus;
  preOrder?: PreOrder;
  createdAt: string;
}
