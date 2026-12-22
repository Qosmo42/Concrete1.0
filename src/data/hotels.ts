import type { Hotel, Room } from "@/types/hotel";

const baseHotels: Omit<Hotel, "rooms">[] = [
  {
    id: "azure-shore-goa",
    name: "Azure Shore Resort",
    location: "Calangute, Goa",
    description:
      "Beachfront resort with a lagoon pool, sunset deck and a spa, a short walk from the shore.",
    images: [
      "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 5,
    guestRating: 9.1,
    amenities: ["Pool", "Spa", "Free Wi-Fi", "Beach access"],
    pricePerNight: 12500,
  },
  {
    id: "lakeview-palace-udaipur",
    name: "Lakeview Palace Hotel",
    location: "Lake Pichola, Udaipur",
    description:
      "Heritage-style hotel with lake-facing rooms, a rooftop restaurant and evening cultural shows.",
    images: [
      "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 5,
    guestRating: 9.4,
    amenities: ["Lake view", "Rooftop dining", "Free Wi-Fi", "Airport pickup"],
    pricePerNight: 18900,
  },
  {
    id: "pink-city-haveli-jaipur",
    name: "Pink City Haveli",
    location: "Old City, Jaipur",
    description:
      "Restored haveli with courtyard dining and easy access to the City Palace and bazaars.",
    images: [
      "https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 4,
    guestRating: 8.7,
    amenities: ["Courtyard", "Breakfast included", "Free Wi-Fi"],
    pricePerNight: 6800,
  },
  {
    id: "misty-hills-munnar",
    name: "Misty Hills Retreat",
    location: "Munnar, Kerala",
    description:
      "Cottages above the tea gardens with valley views, a bonfire area and guided plantation walks.",
    images: [
      "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 4,
    guestRating: 8.9,
    amenities: ["Valley view", "Bonfire", "Free parking", "Guided walks"],
    pricePerNight: 7400,
  },
    {
    id: "sea-breeze-palolem",
    name: "Sea Breeze Inn",
    location: "Palolem, Goa",
    description:
      "Simple, friendly beach inn with garden rooms and a breakfast cafe, 200 metres from the sand.",
    images: [
      "https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 3,
    guestRating: 8.2,
    amenities: ["Breakfast included", "Free Wi-Fi", "Garden"],
    pricePerNight: 3200,
  },
  {
    id: "marine-drive-grand-mumbai",
    name: "Marine Drive Grand",
    location: "Marine Drive, Mumbai",
    description:
      "Business and leisure hotel facing the Arabian Sea, with a skyline bar and a 24-hour gym.",
    images: [
      "https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 5,
    guestRating: 8.8,
    amenities: ["Sea view", "Gym", "Skyline bar", "Free Wi-Fi"],
    pricePerNight: 15800,
  },
  {
    id: "rajputana-courtyard-jaipur",
    name: "Rajputana Courtyard",
    location: "C-Scheme, Jaipur",
    description:
      "Comfortable mid-range stay with a quiet courtyard, near the city's cafes and shopping streets.",
    images: [
      "https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 3,
    guestRating: 8.0,
    amenities: ["Courtyard", "Free Wi-Fi", "Free parking"],
    pricePerNight: 4100,
  },
  {
    id: "tea-estate-bungalow-munnar",
    name: "Tea Estate Bungalow",
    location: "Munnar, Kerala",
    description:
      "Colonial-style bungalow inside a working tea estate, with home-cooked meals and sunrise walks.",
    images: [
      "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1200&q=80",
    ],
    starRating: 4,
    guestRating: 9.0,
    amenities: ["Home-cooked meals", "Valley view", "Guided walks"],
    pricePerNight: 9600,
  },
];
const sharedGallery = [
  "https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1200&q=80",
];

function buildRooms(hotelId: string, basePrice: number): Room[] {
  const round100 = (n: number) => Math.round(n / 100) * 100;
  return [
    {
      id: `${hotelId}-standard`,
      roomType: "Standard Room",
      capacity: 2,
      pricePerNight: basePrice,
      totalRooms: 10,
      amenities: ["Air conditioning", "Free Wi-Fi", "TV"],
    },
    {
      id: `${hotelId}-deluxe`,
      roomType: "Deluxe Room",
      capacity: 3,
      pricePerNight: round100(basePrice * 1.4),
      totalRooms: 6,
      amenities: ["Air conditioning", "Free Wi-Fi", "Breakfast included", "Mini bar"],
    },
    {
      id: `${hotelId}-suite`,
      roomType: "Family Suite",
      capacity: 4,
      pricePerNight: round100(basePrice * 2),
      totalRooms: 3,
      amenities: ["Air conditioning", "Free Wi-Fi", "Breakfast included", "Living area"],
    },
  ];
}

const galleryPool = Array.from(
  new Set([...baseHotels.map((h) => h.images[0]), ...sharedGallery])
);

export const hotels: Hotel[] = baseHotels.map((hotel, index) => {
  const others = galleryPool.filter((url) => url !== hotel.images[0]);
  return {
    ...hotel,
    images: [
      hotel.images[0],
      others[index % others.length],
      others[(index + 3) % others.length],
    ],
    rooms: buildRooms(hotel.id, hotel.pricePerNight),
  };
});