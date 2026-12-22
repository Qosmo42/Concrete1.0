import { SEED_CARS } from '../data/cars.ts';
import type {
  BodyType,
  Car,
  CarFilterParams,
  FuelType,
  PaginatedCarsResponse,
  TransmissionType,
  VehicleStatus,
} from '../types/index.ts';

/**
 * Swappable data-source contract for inventory queries.
 * Swap `createCarDataSource()` to connect MongoDB or Google Sheets
 * without changing API routes or UI components.
 */
export interface CarDataSource {
  readonly name: string;
  list(params: CarFilterParams): Promise<PaginatedCarsResponse>;
  getById(idOrSlug: string): Promise<Car | null>;
  getAll(): Promise<Car[]>;
}

function buildFacets(cars: Car[]) {
  const makes = Array.from(new Set(cars.map((c) => c.make))).sort();
  const bodyTypes = Array.from(new Set(cars.map((c) => c.bodyType))) as BodyType[];
  const fuels = Array.from(new Set(cars.map((c) => c.fuel))) as FuelType[];
  const transmissions = Array.from(
    new Set(cars.map((c) => c.transmission)),
  ) as TransmissionType[];
  const statuses = Array.from(new Set(cars.map((c) => c.status))) as VehicleStatus[];
  const years = cars.map((c) => c.year);
  const prices = cars.map((c) => c.price);

  return {
    makes,
    bodyTypes,
    fuels,
    transmissions,
    statuses,
    yearRange: [Math.min(...years), Math.max(...years)] as [number, number],
    priceRange: [Math.min(...prices), Math.max(...prices)] as [number, number],
  };
}

export function filterCarsLocal(cars: Car[], params: CarFilterParams): PaginatedCarsResponse {
  let result = [...cars];

  if (params.q?.trim()) {
    const query = params.q.trim().toLowerCase();
    result = result.filter((c) =>
      `${c.make} ${c.model} ${c.trim} ${c.bodyType} ${c.fuel} ${c.color}`
        .toLowerCase()
        .includes(query),
    );
  }

  if (params.make && params.make !== 'All') {
    const target = params.make.toLowerCase();
    result = result.filter((c) => c.make.toLowerCase() === target);
  }

  if (params.model?.trim()) {
    const target = params.model.trim().toLowerCase();
    result = result.filter((c) => c.model.toLowerCase().includes(target));
  }

  if (params.bodyType && params.bodyType !== 'All') {
    const target = params.bodyType.toLowerCase();
    result = result.filter(
      (c) =>
        c.bodyType.toLowerCase() === target ||
        (target === 'electric' && c.fuel === 'Electric'),
    );
  }

  if (params.fuel && params.fuel !== 'All') {
    const target = params.fuel.toLowerCase();
    result = result.filter((c) => c.fuel.toLowerCase() === target);
  }

  if (params.transmission && params.transmission !== 'All') {
    const target = params.transmission.toLowerCase();
    result = result.filter((c) => c.transmission.toLowerCase() === target);
  }

  if (params.status && params.status !== 'All') {
    const target = params.status.toLowerCase();
    result = result.filter((c) => c.status.toLowerCase() === target);
  }

  if (typeof params.minYear === 'number' && !Number.isNaN(params.minYear)) {
    result = result.filter((c) => c.year >= params.minYear!);
  }

  if (typeof params.maxYear === 'number' && !Number.isNaN(params.maxYear)) {
    result = result.filter((c) => c.year <= params.maxYear!);
  }

  if (typeof params.minPrice === 'number' && !Number.isNaN(params.minPrice)) {
    result = result.filter((c) => c.price >= params.minPrice!);
  }

  if (typeof params.maxPrice === 'number' && !Number.isNaN(params.maxPrice)) {
    result = result.filter((c) => c.price <= params.maxPrice!);
  }

  if (params.featured) {
    result = result.filter((c) => c.featured);
  }

  switch (params.sort) {
    case 'price_asc':
      result.sort((a, b) => a.price - b.price);
      break;
    case 'price_desc':
      result.sort((a, b) => b.price - a.price);
      break;
    case 'year_desc':
      result.sort((a, b) => b.year - a.year || a.price - b.price);
      break;
    case 'mileage_asc':
      result.sort((a, b) => a.mileage - b.mileage);
      break;
    case 'featured':
    default:
      result.sort((a, b) => Number(b.featured) - Number(a.featured) || b.year - a.year);
      break;
  }

  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(24, Math.max(1, params.limit ?? 6));
  const total = result.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    items: result.slice(start, start + limit),
    total,
    page: safePage,
    limit,
    totalPages,
    facets: buildFacets(cars),
  };
}

class SeedCarDataSource implements CarDataSource {
  readonly name = 'seed';

  async list(params: CarFilterParams): Promise<PaginatedCarsResponse> {
    return filterCarsLocal(SEED_CARS, params);
  }

  async getById(idOrSlug: string): Promise<Car | null> {
    return SEED_CARS.find((c) => c.id === idOrSlug || c.slug === idOrSlug) ?? null;
  }

  async getAll(): Promise<Car[]> {
    return [...SEED_CARS];
  }
}

/**
 * Adapter factory: switch DATA_SOURCE to "mongodb" or "google-sheets"
 * and register your corresponding CarDataSource implementation here.
 */
export function createCarDataSource(kind = 'seed'): CarDataSource {
  if (kind === 'mongodb' || kind === 'google-sheets') {
    // Ready for external provider drop-in; gracefully falls back to seed catalog.
    return new SeedCarDataSource();
  }
  return new SeedCarDataSource();
}
