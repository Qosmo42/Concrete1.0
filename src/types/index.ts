export type FuelType = 'Petrol' | 'Diesel' | 'Gasoline' | 'Hybrid' | 'Electric';
export type TransmissionType = 'Automatic' | 'Manual';
export type BodyType = 'SUV' | 'Sedan' | 'Hatchback' | 'Coupe' | 'Electric' | 'Pickup';
export type VehicleStatus = 'Available' | 'Reserved' | 'Sold';

export interface Car {
  id: string;
  slug: string;
  make: string;
  model: string;
  trim: string;
  year: number;
  price: number;
  mileage: number;
  fuel: FuelType;
  transmission: TransmissionType;
  bodyType: BodyType;
  color: string;
  paintHex?: string;
  hasExactPhoto?: boolean;
  interiorColor: string;
  engine: string;
  horsepower: number;
  drivetrain: string;
  seats: number;
  acceleration: string;
  images: string[];
  features: string[];
  status: VehicleStatus;
  featured: boolean;
  description: string;
}

export interface CarFilterParams {
  q?: string;
  make?: string;
  model?: string;
  bodyType?: string;
  fuel?: string;
  transmission?: string;
  status?: string;
  minYear?: number;
  maxYear?: number;
  minPrice?: number;
  maxPrice?: number;
  featured?: boolean;
  sort?: 'price_asc' | 'price_desc' | 'year_desc' | 'mileage_asc' | 'featured';
  page?: number;
  limit?: number;
}

export interface PaginatedCarsResponse {
  items: Car[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets: {
    makes: string[];
    bodyTypes: BodyType[];
    fuels: FuelType[];
    transmissions: TransmissionType[];
    statuses: VehicleStatus[];
    yearRange: [number, number];
    priceRange: [number, number];
  };
}

export interface TestDriveBooking {
  id: string;
  carId: string;
  carLabel: string;
  date: string;
  timeSlot: string;
  name: string;
  phone: string;
  email: string;
  notes?: string;
  createdAt: string;
  webhookForwarded: boolean;
}

export interface LeadInquiry {
  id: string;
  date: string;
  name: string;
  phone?: string;
  email: string;
  interestedCar?: string;
  budget?: string;
  notes: string;
  subject?: string;
  message?: string;
  source: 'contact' | 'finance' | 'assistant';
  createdAt: string;
  webhookForwarded: boolean;
}

export interface ChatActionLink {
  label: string;
  href: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  links?: ChatActionLink[];
}
