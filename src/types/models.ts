import type { ImageSource } from 'expo-image';

// Plain data types shared by the menu, tables, bookings and screens.
// They follow the class diagram in docs/uml/.

// Local images are required with `require(...)` (a number) and can also be an
// expo-image source object.
export type MenuImageSource = number | ImageSource;

export type BookingStatus = 'requested' | 'confirmed' | 'cancelled';

export type Customer = {
  name: string;
  phone: string;
};

export type Table = {
  id: string;
  number: number;
  seats: number;
};

export type MenuCategory = 'Plov' | 'Salads';

export type MenuItem = {
  id: string;
  name: string;
  category: MenuCategory;
  description: string;
  price: number; // UZS
  prepTime: number; // minutes
  image: MenuImageSource;
  isAvailable: boolean;
};

export type OrderItem = {
  id: string;
  menuItemId: string;
  quantity: number;
};

export type PreOrder = {
  notes: string;
  items: OrderItem[];
};

export type Booking = {
  id: string;
  confirmationNumber: string; // "SRK-1042"
  date: string; // YYYY-MM-DD
  time: string; // HH:mm (Asia/Tashkent)
  guests: number;
  status: BookingStatus;
  customer: Customer;
  tableId: string;
  preOrder?: PreOrder;
  createdAt: string; // ISO timestamp
};

// In-memory booking draft that lives across screens until the guest leaves the
// confirmation screen. It is not saved to AsyncStorage.
export type BookingDraft = {
  date: string;
  time: string;
  guests: number;
  tableId: string;
  tableNumber: number;
  items: OrderItem[];
  customer: Customer;
  notes: string;
};

// A dish picked on Dish details before a booking draft (table) exists.
export type PendingDish = {
  menuItemId: string;
  quantity: number;
};
