export const FilterKey = {
  TIME_RANGES: "timeRanges",
  OPERATORS: "operators",
  VEHICLE_TYPES: "vehicleTypes",
} as const;

export type FilterKeyType = typeof FilterKey[keyof typeof FilterKey];

export interface FilterState {
  [FilterKey.TIME_RANGES]: string[];
  minPrice: number;
  maxPrice: number;
  [FilterKey.OPERATORS]: string[];
  [FilterKey.VEHICLE_TYPES]: string[];
}