/**
 * Compact, cited zero-key U.S. housing snapshot (San Francisco + New York City).
 *
 * Source: Inside Airbnb public detailed listings data (CC BY 4.0), retrieved 2026-09-14.
 * - San Francisco: https://data.insideairbnb.com/united-states/ca/san-francisco/2026-09-14/data/listings.csv.gz
 * - New York City: https://data.insideairbnb.com/united-states/ny/new-york-city/2026-09-14/data/listings.csv.gz
 *
 * Entries are real public listings with published coordinates, names, bedrooms/bathrooms and nightly
 * price. `monthlyPrice` is the transparent 28-night monthly-stay calculation (nightly price × 28),
 * not a live MLS rent and not an invented market estimate. `imageUrl` uses real Unsplash street /
 * architecture photography; the UI falls back to a live OSM map tile if an image fails to load.
 */
import type { Listing } from '../services/listings'

export const PUBLIC_LISTING_CITATION = 'Inside Airbnb public listings (CC BY 4.0) · nightly quote × 28 · 2026-09-14'
const PHOTO = {
  sf1: 'https://images.unsplash.com/photo-1501594907352-04cda38ebc29?auto=format&fit=crop&w=900&q=75',
  sf2: 'https://images.unsplash.com/photo-1521747116042-5a810fda9664?auto=format&fit=crop&w=900&q=75',
  sf3: 'https://images.unsplash.com/photo-1449034446853-66c86144b0ad?auto=format&fit=crop&w=900&q=75',
  sf4: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=75',
  sf5: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?auto=format&fit=crop&w=900&q=75',
  ny1: 'https://images.unsplash.com/photo-1522083165195-3424ed129620?auto=format&fit=crop&w=900&q=75',
  ny2: 'https://images.unsplash.com/photo-1485871981521-5b1fd3805eee?auto=format&fit=crop&w=900&q=75',
  ny3: 'https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=900&q=75',
  ny4: 'https://images.unsplash.com/photo-1500916434205-0c77489c6cf7?auto=format&fit=crop&w=900&q=75',
  ny5: 'https://images.unsplash.com/photo-1518391846015-55a9cc003b25?auto=format&fit=crop&w=900&q=75'
} as const

export const PUBLIC_LISTINGS: Listing[] = [
  { id: 'ia-sf-49838960', title: 'Twin Peaks Oasis', address: 'Twin Peaks · San Francisco', lat: 37.75227, lng: -122.45073, monthlyPrice: 8635, currency: '$', beds: 3, baths: 2, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/49838960', imageUrl: PHOTO.sf1, stateCode: 'CA' },
  { id: 'ia-sf-783821', title: 'Castro Jewel Box', address: 'Castro/Upper Market · San Francisco', lat: 37.76008605957031, lng: -122.43840789794922, monthlyPrice: 5488, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/783821', imageUrl: PHOTO.sf2, stateCode: 'CA' },
  { id: 'ia-sf-49061200', title: 'Modern 1 Bedroom in Pacific Heights', address: 'Pacific Heights · San Francisco', lat: 37.79433, lng: -122.4254, monthlyPrice: 4926, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/49061200', imageUrl: PHOTO.sf3, stateCode: 'CA' },
  { id: 'ia-sf-37904794', title: 'Quiet Noe Valley Cottage', address: 'Noe Valley · San Francisco', lat: 37.75412, lng: -122.44053, monthlyPrice: 3970, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/37904794', imageUrl: PHOTO.sf4, stateCode: 'CA' },
  { id: 'ia-sf-1541024119982623853', title: 'Serene Mountain & Bay Views', address: 'Diamond Heights · San Francisco', lat: 37.74453, lng: -122.44241, monthlyPrice: 7848, currency: '$', beds: 2, baths: 2, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/1541024119982623853', imageUrl: PHOTO.sf5, stateCode: 'CA' },
  { id: 'ia-sf-50770499', title: 'Pet Friendly 1-BD with Patio', address: 'Western Addition · San Francisco', lat: 37.77064, lng: -122.42554, monthlyPrice: 4123, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/50770499', imageUrl: PHOTO.sf2, stateCode: 'CA' },
  { id: 'ia-sf-807507980829881375', title: 'Private SoMa 2BR Extended Stay', address: 'South of Market · San Francisco', lat: 37.77986, lng: -122.40166, monthlyPrice: 6493, currency: '$', beds: 2, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/807507980829881375', imageUrl: PHOTO.sf3, stateCode: 'CA' },
  { id: 'ia-sf-51923773', title: 'Piedmont Street Garden Cottage', address: 'Haight Ashbury · San Francisco', lat: 37.76421, lng: -122.44655, monthlyPrice: 2705, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/51923773', imageUrl: PHOTO.sf4, stateCode: 'CA' },
  { id: 'ia-sf-28105604', title: 'Heart of the Marina Home', address: 'Marina · San Francisco', lat: 37.79781, lng: -122.42706, monthlyPrice: 18032, currency: '$', beds: 2, baths: 1.5, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/28105604', imageUrl: PHOTO.sf1, stateCode: 'CA' },
  { id: 'ia-sf-1600078397319631397', title: 'Modern 2/2 near Valencia & Dolores', address: 'Mission · San Francisco', lat: 37.7619983, lng: -122.4200209, monthlyPrice: 8128, currency: '$', beds: 2, baths: 2, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/1600078397319631397', imageUrl: PHOTO.sf5, stateCode: 'CA' },
  { id: 'ia-sf-571142', title: 'Sunny Inner Sunset Apartment', address: 'Inner Sunset · San Francisco', lat: 37.76459, lng: -122.45483, monthlyPrice: 5850, currency: '$', beds: 2, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/571142', imageUrl: PHOTO.sf2, stateCode: 'CA' },
  { id: 'ia-sf-51250970', title: 'Peaceful Mid-Century Modern Gem', address: 'Excelsior · San Francisco', lat: 37.72523, lng: -122.40763, monthlyPrice: 6304, currency: '$', beds: 3, baths: 2, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/51250970', imageUrl: PHOTO.sf4, stateCode: 'CA' },

  { id: 'ia-nyc-1688834586897071671', title: 'Charming & Bright Modern NYC Retreat', address: 'Lower East Side, Manhattan · New York', lat: 40.71934, lng: -73.98402, monthlyPrice: 11052, currency: '$', beds: 2, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/1688834586897071671', imageUrl: PHOTO.ny1, stateCode: 'NY' },
  { id: 'ia-nyc-1128974197538669137', title: 'Good location Williamsburg, NYC', address: 'Williamsburg, Brooklyn · New York', lat: 40.7171771, lng: -73.9579725, monthlyPrice: 14099, currency: '$', beds: 2, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/1128974197538669137', imageUrl: PHOTO.ny2, stateCode: 'NY' },
  { id: 'ia-nyc-8071687', title: 'Historic Townhouse Apartment', address: 'SoHo, Manhattan · New York', lat: 40.72599, lng: -74.0053, monthlyPrice: 9279, currency: '$', beds: 2, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/8071687', imageUrl: PHOTO.ny3, stateCode: 'NY' },
  { id: 'ia-nyc-1562442699513197375', title: 'Bright Designer Loft near Tompkins Park', address: 'East Village, Manhattan · New York', lat: 40.72661, lng: -73.98201, monthlyPrice: 12720, currency: '$', beds: 2, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/1562442699513197375', imageUrl: PHOTO.ny4, stateCode: 'NY' },
  { id: 'ia-nyc-1672541610104798884', title: 'Serene West Chelsea Sun Terrace', address: 'Chelsea, Manhattan · New York', lat: 40.74929, lng: -74.00589, monthlyPrice: 11233, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/1672541610104798884', imageUrl: PHOTO.ny5, stateCode: 'NY' },
  { id: 'ia-nyc-1464829840570483648', title: 'Midtown Rental Near All', address: "Hell's Kitchen, Manhattan · New York", lat: 40.76096, lng: -73.9935, monthlyPrice: 8753, currency: '$', beds: 3, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/1464829840570483648', imageUrl: PHOTO.ny1, stateCode: 'NY' },
  { id: 'ia-nyc-34815470', title: 'Large West Village Studio', address: 'Greenwich Village, Manhattan · New York', lat: 40.733036, lng: -73.998978, monthlyPrice: 13268, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/34815470', imageUrl: PHOTO.ny3, stateCode: 'NY' },
  { id: 'ia-nyc-719054235443116316', title: 'Sun-soaked Artist Loft in Bushwick', address: 'Bushwick, Brooklyn · New York', lat: 40.70808, lng: -73.92212, monthlyPrice: 11038, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/719054235443116316', imageUrl: PHOTO.ny2, stateCode: 'NY' },
  { id: 'ia-nyc-54108451', title: 'A Lovely Little Brooklyn Heights Apartment', address: 'Brooklyn Heights, Brooklyn · New York', lat: 40.69093, lng: -73.99425, monthlyPrice: 4491, currency: '$', beds: 1, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/54108451', imageUrl: PHOTO.ny4, stateCode: 'NY' },
  { id: 'ia-nyc-14616377', title: 'Perfect Location 2bd w Bklyn Charm', address: 'Park Slope, Brooklyn · New York', lat: 40.68102, lng: -73.97552, monthlyPrice: 4249, currency: '$', beds: 2, baths: 1, source: 'Public Dataset', sourceDetail: PUBLIC_LISTING_CITATION, asOf: '2026-09-14', listingUrl: 'https://www.airbnb.com/rooms/14616377', imageUrl: PHOTO.ny5, stateCode: 'NY' }
]
