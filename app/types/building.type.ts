// app/types/building.type.ts
export interface BuildingCreateIn {
  name: string;
  city_id: number;
  // neighborhood_id: number; // اگر بک‌اند اضافه کرد
  address: string;
  postal_code?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  total_floors: number;
  total_units: number;
  rules_text?: string | null;
}

export interface BuildingUpdateIn {
  name?: string;
  address?: string;
  postal_code?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  total_floors?: number;
  total_units?: number;
  rules_text?: string | null;
  neighborhood_id?: number;
}

export interface BuildingDetailOut {
  is_accept: boolean;
  id: number;
  name: string;
  creator_user_id: number;
  city_id: number;
  neighborhood_id?: number;
  address: string;
  postal_code?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  total_floors: number;
  total_units: number;
  rules_text?: string | null;
  created_at: string;
}
