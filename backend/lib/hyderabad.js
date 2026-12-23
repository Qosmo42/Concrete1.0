/**
 * Hyderabad, Telangana Geographic Hierarchy, Wards/Localities & Authority Routing
 * All names, coordinates, and boundaries are approximate demo data.
 */

export const HYDERABAD_CENTER = { lat: 17.3850, lng: 78.4867, zoom: 11 };

export const GEO_HIERARCHY = {
  country: 'India',
  state: 'Telangana',
  districts: ['Hyderabad', 'Medchal-Malkajgiri', 'Rangareddy'],
  zones: [
    'Charminar',
    'Khairatabad',
    'LB Nagar',
    'Secunderabad',
    'Serilingampally',
    'Kukatpally',
  ],
};

export const HYDERABAD_WARDS = [
  {
    id: 'ward_charminar',
    name: 'Charminar',
    zone: 'Charminar',
    district: 'Hyderabad',
    lat: 17.3616,
    lng: 78.4747,
    length_km: 14.5,
    health_score: 54,
    footpath_coverage_percent: 42,
    ward_office: 'GHMC Charminar Circle Office',
  },
  {
    id: 'ward_khairatabad',
    name: 'Khairatabad',
    zone: 'Khairatabad',
    district: 'Hyderabad',
    lat: 17.4106,
    lng: 78.4608,
    length_km: 18.2,
    health_score: 76,
    footpath_coverage_percent: 68,
    ward_office: 'GHMC Khairatabad Circle Office',
  },
  {
    id: 'ward_banjara_hills',
    name: 'Banjara Hills',
    zone: 'Khairatabad',
    district: 'Hyderabad',
    lat: 17.4156,
    lng: 78.4347,
    length_km: 21.0,
    health_score: 84,
    footpath_coverage_percent: 74,
    ward_office: 'GHMC Jubilee/Banjara Hills Circle Office',
  },
  {
    id: 'ward_ameerpet',
    name: 'Ameerpet',
    zone: 'Khairatabad',
    district: 'Hyderabad',
    lat: 17.4375,
    lng: 78.4483,
    length_km: 15.8,
    health_score: 58,
    footpath_coverage_percent: 55,
    ward_office: 'GHMC Ameerpet Circle Office',
  },
  {
    id: 'ward_mehdipatnam',
    name: 'Mehdipatnam',
    zone: 'Khairatabad',
    district: 'Hyderabad',
    lat: 17.3958,
    lng: 78.4312,
    length_km: 16.4,
    health_score: 48,
    footpath_coverage_percent: 46,
    ward_office: 'GHMC Mehdipatnam Circle Office',
  },
  {
    id: 'ward_lb_nagar',
    name: 'LB Nagar',
    zone: 'LB Nagar',
    district: 'Rangareddy',
    lat: 17.3457,
    lng: 78.5522,
    length_km: 22.5,
    health_score: 63,
    footpath_coverage_percent: 52,
    ward_office: 'GHMC LB Nagar Circle Office',
  },
  {
    id: 'ward_dilsukhnagar',
    name: 'Dilsukhnagar',
    zone: 'LB Nagar',
    district: 'Hyderabad',
    lat: 17.3688,
    lng: 78.5247,
    length_km: 14.0,
    health_score: 51,
    footpath_coverage_percent: 48,
    ward_office: 'GHMC Dilsukhnagar Circle Office',
  },
  {
    id: 'ward_uppal',
    name: 'Uppal',
    zone: 'LB Nagar',
    district: 'Medchal-Malkajgiri',
    lat: 17.4018,
    lng: 78.5602,
    length_km: 19.6,
    health_score: 43,
    footpath_coverage_percent: 40,
    ward_office: 'GHMC Uppal Circle Office',
  },
  {
    id: 'ward_secunderabad',
    name: 'Secunderabad',
    zone: 'Secunderabad',
    district: 'Hyderabad',
    lat: 17.4399,
    lng: 78.4983,
    length_km: 20.3,
    health_score: 79,
    footpath_coverage_percent: 71,
    ward_office: 'GHMC Secunderabad Circle Office',
  },
  {
    id: 'ward_madhapur',
    name: 'Madhapur',
    zone: 'Serilingampally',
    district: 'Rangareddy',
    lat: 17.4486,
    lng: 78.3908,
    length_km: 24.0,
    health_score: 82,
    footpath_coverage_percent: 78,
    ward_office: 'GHMC Madhapur Circle Office',
  },
  {
    id: 'ward_gachibowli',
    name: 'Gachibowli',
    zone: 'Serilingampally',
    district: 'Rangareddy',
    lat: 17.4401,
    lng: 78.3489,
    length_km: 26.5,
    health_score: 86,
    footpath_coverage_percent: 82,
    ward_office: 'GHMC Serilingampally Circle Office',
  },
  {
    id: 'ward_kukatpally',
    name: 'Kukatpally',
    zone: 'Kukatpally',
    district: 'Medchal-Malkajgiri',
    lat: 17.4849,
    lng: 78.4138,
    length_km: 23.1,
    health_score: 64,
    footpath_coverage_percent: 58,
    ward_office: 'GHMC Kukatpally Circle Office',
  },
];

export function findNearestWard(lat, lng) {
  let best = HYDERABAD_WARDS[0];
  let bestDist = Infinity;
  for (const w of HYDERABAD_WARDS) {
    const d = Math.hypot(w.lat - Number(lat), w.lng - Number(lng));
    if (d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return best;
}

/**
 * Automatic authority routing chain from geotag, category, and road owner.
 */
export function resolveAuthorityChain({ ward, category, road }) {
  const matchedWard =
    HYDERABAD_WARDS.find((w) => w.name.toLowerCase() === String(ward || '').toLowerCase()) ||
    HYDERABAD_WARDS[0];

  const roadName = road?.name || 'Local Stretch';
  const ownerType = road?.owner_type || 'GHMC';
  const cat = String(category || '');

  if (cat === 'Drainage Issue' || cat === 'Waterlogging') {
    return {
      primaryAuthority: 'HMWSSB (Hyderabad Metropolitan Water Supply & Sewerage Board)',
      chain: [
        roadName,
        matchedWard.ward_office,
        'HMWSSB (Hyderabad Metropolitan Water Supply & Sewerage Board)',
      ],
    };
  }

  if (ownerType === 'HMDA' || /outer ring road|orr/i.test(roadName)) {
    return {
      primaryAuthority: 'HMDA (Hyderabad Metropolitan Development Authority)',
      chain: [
        roadName,
        'ORR Corridor Operations',
        'HMDA (Hyderabad Metropolitan Development Authority)',
      ],
    };
  }

  if (ownerType === 'Telangana R&B' || /highway/i.test(road?.road_type || '')) {
    return {
      primaryAuthority: 'Telangana R&B (Roads & Buildings) Department',
      chain: [
        roadName,
        matchedWard.ward_office,
        'Telangana R&B (Roads & Buildings) Department',
      ],
    };
  }

  return {
    primaryAuthority: 'GHMC Engineering (Roads & Maintenance) Department',
    chain: [
      roadName,
      matchedWard.ward_office,
      'GHMC Engineering (Roads & Maintenance) Department',
    ],
  };
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
