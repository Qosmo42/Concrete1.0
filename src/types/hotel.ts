export type Room = {
  id: string;
  roomType: string;
  capacity: number;
  pricePerNight: number;
  totalRooms: number;
  amenities: string[];
};

export type Hotel = {
  id: string;
  name: string;
  location: string;
  description: string;
  images: string[];
  starRating: number;
  guestRating: number;
  amenities: string[];
  pricePerNight: number; // starting price; equals the cheapest room
  rooms: Room[];
};