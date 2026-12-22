import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { SEED_CARS } from '../data/cars.ts';
import {
  DEFAULT_SHOWROOM_INFO,
  fetchCarImageOverrides,
  fetchInventoryFromFirestore,
  fetchShowroomInfo,
  type StoredInventoryItem,
  type StoredShowroomInfo,
} from './firebase.ts';
import type { Car, VehicleStatus } from '../types/index.ts';

const INTERIOR_PHOTO = '/src/assets/images/car_interior_cockpit_1797665570974.jpg';

const COLOR_HEX_MAP: Record<string, string> = {
  white: '#F1F5F9',
  black: '#1C1D24',
  silver: '#CBD5E1',
  gray: '#64748B',
  grey: '#64748B',
  red: '#DC2626',
  blue: '#2563EB',
  green: '#35543B',
  yellow: '#EAB308',
  orange: '#EA580C',
  brown: '#78350F',
  gold: '#CA8A04',
};

function guessPaintHex(color: string): string {
  const lower = color.toLowerCase();
  for (const [key, hex] of Object.entries(COLOR_HEX_MAP)) {
    if (lower.includes(key)) return hex;
  }
  return '#71717A';
}

function buildCarFromFirestore(item: StoredInventoryItem): Car {
  const slug = `${item.make}-${item.model}-${item.year}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const orderedImages =
    Array.isArray(item.images) && item.images.length > 0
      ? item.images.filter(Boolean).slice(0, 6)
      : item.imageUrl?.trim()
        ? [item.imageUrl.trim()]
        : [];
  const hasImg = orderedImages.length > 0;
  return {
    id: item.id,
    slug: `${slug}-${item.id.toLowerCase()}`,
    make: item.make,
    model: item.model,
    trim: item.trim || item.bodyType,
    year: item.year,
    price: item.price,
    mileage: item.mileage,
    fuel: item.fuel,
    transmission: item.transmission,
    bodyType: item.bodyType,
    color: item.color,
    paintHex: guessPaintHex(item.color),
    hasExactPhoto: hasImg,
    interiorColor: item.interiorColor || 'Showroom Standard Interior',
    engine:
      item.engine || (item.fuel === 'Electric' ? 'Electric Drive Motor' : `${item.fuel} Powertrain`),
    horsepower:
      typeof item.horsepower === 'number'
        ? item.horsepower
        : item.fuel === 'Electric'
          ? 320
          : item.bodyType === 'Pickup'
            ? 200
            : 180,
    drivetrain:
      item.drivetrain || (item.bodyType === 'SUV' || item.bodyType === 'Pickup' ? '4WD / AWD' : 'FWD / RWD'),
    seats: typeof item.seats === 'number' ? item.seats : item.bodyType === 'Coupe' ? 4 : 5,
    acceleration: item.acceleration || 'N/A',
    images: orderedImages,
    features:
      Array.isArray(item.features) && item.features.length > 0
        ? item.features
        : [
            '210-Point Certified Inspection',
            '7-Day Return Guarantee',
            'Transparent Showroom Financing',
            'Live Test Drive Booking Available',
          ],
    status: item.status,
    featured: Boolean(item.featured),
    description:
      item.description ||
      `${item.year} ${item.make} ${item.model} finished in ${item.color}. Listed directly via AutoVista Motors live Firestore inventory.`,
  };
}

interface VehicleMediaContextValue {
  allCars: Car[];
  hiddenSeedCars: Car[];
  overrides: Record<string, string>;
  inventoryMap: Record<string, StoredInventoryItem>;
  showroomInfo: Omit<StoredShowroomInfo, 'updatedAt'>;
  loaded: boolean;
  getPrimaryImage: (car: Car) => string;
  getGalleryImages: (car: Car) => string[];
  getEffectiveStatus: (car: Car) => VehicleStatus;
  getImageSourceLabel: (car: Car) => 'Custom URL' | 'Studio photo' | 'Studio silhouette';
  isSeedVehicle: (carId: string) => boolean;
  setLocalOverride: (carId: string, url: string) => void;
  removeLocalOverride: (carId: string) => void;
  setLocalInventoryStatus: (carId: string, status: VehicleStatus) => void;
  upsertLocalInventoryItem: (item: StoredInventoryItem) => void;
  removeLocalInventoryItem: (carId: string) => void;
  setLocalShowroomInfo: (info: Omit<StoredShowroomInfo, 'updatedAt'>) => void;
  refreshInventory: () => Promise<void>;
}

const SEED_ID_SET = new Set(SEED_CARS.map((c) => c.id));
const VehicleMediaContext = createContext<VehicleMediaContextValue | null>(null);

export function VehicleMediaProvider({ children }: { children: React.ReactNode }) {
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [inventoryMap, setInventoryMap] = useState<Record<string, StoredInventoryItem>>({});
  const [showroomInfo, setShowroomInfo] = useState<Omit<StoredShowroomInfo, 'updatedAt'>>(
    DEFAULT_SHOWROOM_INFO,
  );
  const [loaded, setLoaded] = useState(false);

  const refreshInventory = useCallback(async () => {
    const inv = await fetchInventoryFromFirestore();
    setInventoryMap(inv);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchCarImageOverrides(), fetchInventoryFromFirestore(), fetchShowroomInfo()])
      .then(([imgMap, invMap, info]) => {
        if (!active) return;
        setOverrides(imgMap);
        setInventoryMap(invMap);
        setShowroomInfo(info);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const allCars = useMemo<Car[]>(() => {
    const mergedSeeds = SEED_CARS.filter((seed) => !inventoryMap[seed.id]?.hidden).map((seed) => {
      const live = inventoryMap[seed.id];
      if (!live) return seed;
      const customGallery =
        Array.isArray(live.images) && live.images.length > 0
          ? live.images.filter(Boolean).slice(0, 6)
          : null;
      return {
        ...seed,
        make: live.make,
        model: live.model,
        trim: live.trim || seed.trim,
        year: live.year,
        bodyType: live.bodyType,
        price: live.price,
        mileage: live.mileage,
        fuel: live.fuel,
        transmission: live.transmission,
        color: live.color,
        paintHex: guessPaintHex(live.color),
        status: live.status,
        engine: live.engine || seed.engine,
        horsepower: typeof live.horsepower === 'number' ? live.horsepower : seed.horsepower,
        drivetrain: live.drivetrain || seed.drivetrain,
        seats: typeof live.seats === 'number' ? live.seats : seed.seats,
        acceleration: live.acceleration || seed.acceleration,
        interiorColor: live.interiorColor || seed.interiorColor,
        description: live.description || seed.description,
        features:
          Array.isArray(live.features) && live.features.length > 0 ? live.features : seed.features,
        featured: typeof live.featured === 'boolean' ? live.featured : seed.featured,
        images: customGallery ?? seed.images,
      };
    });
    const customCars = Object.values(inventoryMap)
      .filter((item) => !SEED_ID_SET.has(item.id) && !item.hidden)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(buildCarFromFirestore);
    return [...mergedSeeds, ...customCars];
  }, [inventoryMap]);

  const hiddenSeedCars = useMemo<Car[]>(
    () => SEED_CARS.filter((seed) => Boolean(inventoryMap[seed.id]?.hidden)),
    [inventoryMap],
  );

  const isSeedVehicle = useCallback((carId: string) => SEED_ID_SET.has(carId), []);

  const setLocalOverride = useCallback((carId: string, url: string) => {
    setOverrides((prev) => ({ ...prev, [carId]: url }));
  }, []);

  const removeLocalOverride = useCallback((carId: string) => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[carId];
      return next;
    });
  }, []);

  const setLocalInventoryStatus = useCallback((carId: string, status: VehicleStatus) => {
    setInventoryMap((prev) => {
      const existing = prev[carId];
      if (!existing) return prev;
      return { ...prev, [carId]: { ...existing, status } };
    });
  }, []);

  const upsertLocalInventoryItem = useCallback((item: StoredInventoryItem) => {
    setInventoryMap((prev) => ({ ...prev, [item.id]: item }));
  }, []);

  const removeLocalInventoryItem = useCallback((carId: string) => {
    setInventoryMap((prev) => {
      const next = { ...prev };
      delete next[carId];
      return next;
    });
  }, []);

  const getPrimaryImage = useCallback(
    (car: Car) => {
      const liveGallery = inventoryMap[car.id]?.images;
      if (Array.isArray(liveGallery) && liveGallery.length > 0 && liveGallery[0]) {
        return liveGallery[0];
      }
      return overrides[car.id] || inventoryMap[car.id]?.imageUrl || car.images[0] || '';
    },
    [overrides, inventoryMap],
  );

  const getGalleryImages = useCallback(
    (car: Car) => {
      const liveGallery = inventoryMap[car.id]?.images;
      if (Array.isArray(liveGallery) && liveGallery.length > 0) {
        return liveGallery.filter(Boolean).slice(0, 6);
      }
      const custom = overrides[car.id] || inventoryMap[car.id]?.imageUrl;
      if (custom) {
        return custom === INTERIOR_PHOTO ? [custom] : [custom, INTERIOR_PHOTO];
      }
      return car.images.slice(0, 6);
    },
    [overrides, inventoryMap],
  );

  const getEffectiveStatus = useCallback(
    (car: Car): VehicleStatus => inventoryMap[car.id]?.status || car.status,
    [inventoryMap],
  );

  const getImageSourceLabel = useCallback(
    (car: Car): 'Custom URL' | 'Studio photo' | 'Studio silhouette' => {
      const liveGallery = inventoryMap[car.id]?.images;
      if (
        (Array.isArray(liveGallery) && liveGallery.length > 0) ||
        overrides[car.id] ||
        inventoryMap[car.id]?.imageUrl
      ) {
        return 'Custom URL';
      }
      if (car.images[0]) return 'Studio photo';
      return 'Studio silhouette';
    },
    [overrides, inventoryMap],
  );

  const setLocalShowroomInfo = useCallback((info: Omit<StoredShowroomInfo, 'updatedAt'>) => {
    setShowroomInfo(info);
  }, []);

  const value = useMemo(
    () => ({
      allCars,
      hiddenSeedCars,
      overrides,
      inventoryMap,
      showroomInfo,
      loaded,
      getPrimaryImage,
      getGalleryImages,
      getEffectiveStatus,
      getImageSourceLabel,
      isSeedVehicle,
      setLocalOverride,
      removeLocalOverride,
      setLocalInventoryStatus,
      upsertLocalInventoryItem,
      removeLocalInventoryItem,
      setLocalShowroomInfo,
      refreshInventory,
    }),
    [
      allCars,
      hiddenSeedCars,
      overrides,
      inventoryMap,
      showroomInfo,
      loaded,
      getPrimaryImage,
      getGalleryImages,
      getEffectiveStatus,
      getImageSourceLabel,
      isSeedVehicle,
      setLocalOverride,
      removeLocalOverride,
      setLocalInventoryStatus,
      upsertLocalInventoryItem,
      removeLocalInventoryItem,
      setLocalShowroomInfo,
      refreshInventory,
    ],
  );

  return <VehicleMediaContext.Provider value={value}>{children}</VehicleMediaContext.Provider>;
}

export function useVehicleMedia() {
  const ctx = useContext(VehicleMediaContext);
  if (!ctx) {
    throw new Error('useVehicleMedia must be used within a VehicleMediaProvider');
  }
  return ctx;
}
