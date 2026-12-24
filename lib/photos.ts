import photos from "./photos.json";
import type { Photo } from "./types";

export const photoBySlug: Readonly<Record<string, Photo>> = photos;
