export interface IndianCity {
  name: string;
  state: string;
  lat: number;
  lon: number;
  tier: 'popular' | 'regional';
  aliases: string[];
}

export const INDIAN_CITIES: IndianCity[] = [
  {
    name: 'Pune',
    state: 'Maharashtra',
    lat: 18.5204,
    lon: 73.8567,
    tier: 'popular',
    aliases: ['pune', 'hinjewadi', 'kharadi', 'magarpatta', 'baner', 'pimpri', 'chinchwad', 'wakad', 'viman nagar'],
  },
  {
    name: 'Delhi NCR',
    state: 'Delhi / NCR',
    lat: 28.6139,
    lon: 77.209,
    tier: 'popular',
    aliases: ['delhi', 'new delhi', 'delhi ncr', 'ncr', 'gurugram', 'gurgaon', 'noida', 'greater noida', 'faridabad', 'ghaziabad'],
  },
  {
    name: 'Hyderabad',
    state: 'Telangana',
    lat: 17.385,
    lon: 78.4867,
    tier: 'popular',
    aliases: ['hyderabad', 'hitec city', 'gachibowli', 'madhapur', 'kondapur', 'secunderabad'],
  },
  {
    name: 'Bengaluru',
    state: 'Karnataka',
    lat: 12.9716,
    lon: 77.5946,
    tier: 'popular',
    aliases: ['bengaluru', 'bangalore', 'whitefield', 'koramangala', 'indiranagar', 'electronic city', 'hsr layout', 'bellandur'],
  },
  {
    name: 'Mumbai',
    state: 'Maharashtra',
    lat: 19.076,
    lon: 72.8777,
    tier: 'popular',
    aliases: ['mumbai', 'navi mumbai', 'thane', 'bandra', 'bkc', 'andheri', 'powai', 'lower parel', 'goregaon'],
  },
  {
    name: 'Lucknow',
    state: 'Uttar Pradesh',
    lat: 26.8467,
    lon: 80.9462,
    tier: 'popular',
    aliases: ['lucknow', 'gomti nagar', 'hazratganj'],
  },
  {
    name: 'Chennai',
    state: 'Tamil Nadu',
    lat: 13.0827,
    lon: 80.2707,
    tier: 'popular',
    aliases: ['chennai', 'omr', 'guindy', 'tidel park', 'adyar', 'sholinganallur'],
  },
  {
    name: 'Kolkata',
    state: 'West Bengal',
    lat: 22.5726,
    lon: 88.3639,
    tier: 'popular',
    aliases: ['kolkata', 'calcutta', 'salt lake', 'new town', 'rajarhat'],
  },
  {
    name: 'Ahmedabad',
    state: 'Gujarat',
    lat: 23.0225,
    lon: 72.5714,
    tier: 'popular',
    aliases: ['ahmedabad', 'gandhinagar', 'gift city', 'sg highway', 'prahlad nagar'],
  },
  {
    name: 'Jaipur',
    state: 'Rajasthan',
    lat: 26.9124,
    lon: 75.7873,
    tier: 'regional',
    aliases: ['jaipur', 'malviya nagar', 'sitapura'],
  },
  {
    name: 'Chandigarh',
    state: 'Chandigarh / Tricity',
    lat: 30.7333,
    lon: 76.7794,
    tier: 'regional',
    aliases: ['chandigarh', 'mohali', 'panchkula', 'tricity'],
  },
  {
    name: 'Kochi',
    state: 'Kerala',
    lat: 9.9312,
    lon: 76.2673,
    tier: 'regional',
    aliases: ['kochi', 'cochin', 'infopark', 'kakkanad', 'ernakulam'],
  },
  {
    name: 'Indore',
    state: 'Madhya Pradesh',
    lat: 22.7196,
    lon: 75.8577,
    tier: 'regional',
    aliases: ['indore', 'vijay nagar'],
  },
  {
    name: 'Bhubaneswar',
    state: 'Odisha',
    lat: 20.2961,
    lon: 85.8245,
    tier: 'regional',
    aliases: ['bhubaneswar', 'patia', 'infocity'],
  },
  {
    name: 'Nagpur',
    state: 'Maharashtra',
    lat: 21.1458,
    lon: 79.0882,
    tier: 'regional',
    aliases: ['nagpur', 'mihan'],
  },
  {
    name: 'Surat',
    state: 'Gujarat',
    lat: 21.1702,
    lon: 72.8311,
    tier: 'regional',
    aliases: ['surat', 'vesu'],
  },
  {
    name: 'Remote (India)',
    state: 'Pan-India',
    lat: 20.5937,
    lon: 78.9629,
    tier: 'popular',
    aliases: ['remote', 'remote india', 'remote - india', 'work from home', 'india remote', 'anywhere in india', 'india'],
  },
];

export function matchIndianCity(rawLocation: string): string | null {
  if (!rawLocation) return null;
  const lower = rawLocation.toLowerCase();
  for (const city of INDIAN_CITIES) {
    if (city.name === 'Remote (India)') continue;
    for (const alias of city.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (regex.test(lower)) {
        return city.name;
      }
    }
  }
  if (/\bindia\b/i.test(lower) && /\b(remote|work from home|wfh|hybrid|anywhere)\b/i.test(lower)) {
    return 'Remote (India)';
  }
  return null;
}

export function findNearestIndianCity(lat: number, lon: number): IndianCity {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let best = INDIAN_CITIES[0];
  let bestDist = Infinity;

  for (const city of INDIAN_CITIES) {
    if (city.name === 'Remote (India)') continue;
    const dLat = toRad(city.lat - lat);
    const dLon = toRad(city.lon - lon);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat)) * Math.cos(toRad(city.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const dist = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (dist < bestDist) {
      bestDist = dist;
      best = city;
    }
  }
  return best;
}

export function getQueryCityName(cityName: string): string {
  if (cityName === 'Delhi NCR') return 'Delhi';
  if (cityName === 'Remote (India)') return 'India';
  return cityName;
}
