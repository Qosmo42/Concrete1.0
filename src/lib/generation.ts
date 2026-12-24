// Client-safe rules for the Create page, shared by the web form, its server function and the phone.
import { z } from "zod";
import { stations } from "./radio";
export const createLimits = { title: { min: 1, max: 120 }, script: { min: 20, max: 1800 } } as const;
export const createStationIds = ["morning", "chapter", "brain", "curiosity", "people", "technology", "spanish"] as const;
export const createPrivacyChoices = [
  { value: "general", label: "General" },
  { value: "personal", label: "Personal — only for me" },
  { value: "confidential", label: "Confidential — sensitive information" },
] as const;
export const createStations = () => stations.filter(s => createStationIds.some(id => id === s.id)).map(s => ({ id: s.id, name: s.name }));
export const createEpisodeInput = z.object({
  title: z.string().trim().min(createLimits.title.min).max(createLimits.title.max),
  script: z.string().trim().min(createLimits.script.min).max(createLimits.script.max),
  stationId: z.enum(createStationIds),
  privacy: z.enum(["general", "personal", "confidential"]),
});
