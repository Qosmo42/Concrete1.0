// app/lib/building.ts
import { baseUrl } from "@/app/utils/config";
import { BuildingDetailOut } from "@/app/types/building.type";

async function authHeaders(accessToken: string) {
  return { Authorization: `Bearer ${accessToken}` };
}

export const buildingApi = {
  async list(accessToken: string): Promise<BuildingDetailOut[]> {
    const res = await fetch(`${baseUrl}/building/owner-create`, {
      headers: await authHeaders(accessToken),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Failed to fetch buildings: ${res.status}`);
    return res.json();
  },

  async detail(accessToken: string, id: number): Promise<BuildingDetailOut> {
    const res = await fetch(`${baseUrl}/building/owner-create/${id}`, {
      headers: await authHeaders(accessToken),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Failed to fetch building: ${res.status}`);
    return res.json();
  },
};
