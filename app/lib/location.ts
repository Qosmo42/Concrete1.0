// app/lib/location.ts
import { baseUrl } from "@/app/utils/config";

export interface CityOut {
  id: number;
  name: string;
  state_id: number;
}

export interface CityListOut {
  items: CityListOut[];
  count: number;
}

export async function getCityById(
  accessToken: string,
  cityId: number,
): Promise<CityOut | null> {
  try {
    const res = await fetch(
      `${baseUrl}/core/states/cities/?city_id=${cityId}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

/** لیست همه‌ی شهرها (برای select) */
export async function getCities(accessToken: string): Promise<CityOut[]> {
  try {
    const res = await fetch(`${baseUrl}/core/states/cities_list/`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data;
  } catch {
    return [];
  }
}
