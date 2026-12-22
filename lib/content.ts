export type Expertise = { icon: string; title: string; description: string; tags: string[] };

export type Project = { type: string; title: string; description: string; tags: string[] };

/** Kategori titik di peta, yang menentukan warna dan filternya. */
export const LOCATION_CATEGORIES = {
  energy: "Hydropower & Energy",
  industry: "Mining & Industrial",
  water: "Water Resources",
  esg: "Environmental & Social",
};

export type LocationCategory = keyof typeof LOCATION_CATEGORIES;

/** Lintang, lalu bujur. */
export type Coordinates = [number, number];

export type ProjectLocation = {
  title: string;
  location: string;
  category: LocationCategory;
  role: string;
  description: string;
  coordinates: Coordinates;
};

/** Satu baris riwayat kerja atau pendidikan. */
export type Experience = { date: string; title: string; role: string; description: string };

export type Credential = { title: string; detail: string };

/** Link di bagian kontak, misalnya LinkedIn atau Instagram. */
export type Social = { title: string; url: string };

export type Photo = { id: string; url: string; alt: string };

export type Content = {
  hero: { title: string; titleEmphasis: string; lead: string; meta: string[] };
  strip: string[];
  photos: Photo[];
  expertise: Expertise[];
  projects: Project[];
  locations: ProjectLocation[];
  experience: Experience[];
  credentials: Credential[];
  email: string;
  socials: Social[];
};

/** Panjang teks dan jumlah item yang diizinkan; dipakai API dan form admin. */
export const LIMITS = {
  title: 80,
  titleEmphasis: 40,
  lead: 300,
  listItem: 40,
  alt: 120,
  meta: { min: 1, max: 3 },
  strip: { min: 2, max: 6 },
  photos: { min: 0, max: 8 },
  expertise: { min: 1, max: 8 },
  expertiseIcon: 4,
  expertiseTitle: 60,
  expertiseDescription: 240,
  expertiseTags: { min: 0, max: 6 },
  projects: { min: 1, max: 12 },
  projectType: 80,
  projectTitle: 100,
  projectDescription: 320,
  projectTags: { min: 0, max: 6 },
  locations: { min: 1, max: 20 },
  locationTitle: 80,
  locationPlace: 80,
  locationRole: 100,
  locationDescription: 200,
  experience: { min: 1, max: 12 },
  experienceDate: 40,
  experienceTitle: 100,
  experienceRole: 100,
  experienceDescription: 320,
  credentials: { min: 1, max: 10 },
  credentialTitle: 100,
  credentialDetail: 60,
  email: 80,
  socials: { min: 0, max: 8 },
  socialTitle: 30,
  socialUrl: 200,
};

/** Kesalahan isi dari pengirim; pesannya aman ditampilkan. */
export class ContentError extends Error {}

export function parseText(value: unknown, name: string, maxLength: number) {
  if (typeof value !== "string") throw new ContentError(`${name} harus berupa teks`);
  const text = value.trim();
  if (!text) throw new ContentError(`${name} tidak boleh kosong`);
  if (text.length > maxLength) throw new ContentError(`${name} maksimal ${maxLength} huruf`);
  return text;
}

function parseList<T>(
  value: unknown,
  name: string,
  { min, max }: { min: number; max: number },
  parseItem: (item: unknown, name: string) => T,
) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new ContentError(`${name} harus berupa daftar berisi ${min}–${max} item`);
  }
  return value.map((item, index) => parseItem(item, `${name}[${index}]`));
}

const parseListItem = (item: unknown, name: string) => parseText(item, name, LIMITS.listItem);

function parseObject<K extends string>(value: unknown, name: string, keys: readonly K[]): Partial<Record<K, unknown>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ContentError(`${name} harus berupa objek`);
  }
  const unknownKey = Object.keys(value).find((key) => !keys.includes(key as K));
  if (unknownKey) throw new ContentError(`${name} punya bagian yang tidak dikenal: ${unknownKey}`);
  return value;
}

function parseExpertise(value: unknown, name: string): Expertise {
  const card = parseObject(value, name, ["icon", "title", "description", "tags"]);
  return {
    icon: parseText(card.icon, `${name}.icon`, LIMITS.expertiseIcon),
    title: parseText(card.title, `${name}.title`, LIMITS.expertiseTitle),
    description: parseText(card.description, `${name}.description`, LIMITS.expertiseDescription),
    tags: parseList(card.tags, `${name}.tags`, LIMITS.expertiseTags, parseListItem),
  };
}

function parseProject(value: unknown, name: string): Project {
  const project = parseObject(value, name, ["type", "title", "description", "tags"]);
  return {
    type: parseText(project.type, `${name}.type`, LIMITS.projectType),
    title: parseText(project.title, `${name}.title`, LIMITS.projectTitle),
    description: parseText(project.description, `${name}.description`, LIMITS.projectDescription),
    tags: parseList(project.tags, `${name}.tags`, LIMITS.projectTags, parseListItem),
  };
}

export const isCoordinates = (value: unknown): value is Coordinates =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && Math.abs(value[0]) <= 90 && Math.abs(value[1]) <= 180;

/** Membaca "lintang, bujur", bentuk yang disalin dari Google Maps. Hasilnya NaN bila tidak sah. */
export function parseCoordinates(text: string): Coordinates {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  const point = match && [Number(match[1]), Number(match[2])];
  return isCoordinates(point) ? point : [NaN, NaN];
}

const isLocationCategory = (value: unknown): value is LocationCategory =>
  typeof value === "string" && Object.hasOwn(LOCATION_CATEGORIES, value);

function parseLocation(value: unknown, name: string): ProjectLocation {
  const { title, location, category, role, description, coordinates } = parseObject(value, name, [
    "title",
    "location",
    "category",
    "role",
    "description",
    "coordinates",
  ]);
  if (!isLocationCategory(category)) {
    throw new ContentError(`${name}.category harus salah satu dari: ${Object.keys(LOCATION_CATEGORIES).join(", ")}`);
  }
  if (!isCoordinates(coordinates)) {
    throw new ContentError(`${name}.coordinates harus berupa [lintang, bujur], misalnya [-6.47, 106.27]`);
  }
  return {
    title: parseText(title, `${name}.title`, LIMITS.locationTitle),
    location: parseText(location, `${name}.location`, LIMITS.locationPlace),
    category,
    role: parseText(role, `${name}.role`, LIMITS.locationRole),
    description: parseText(description, `${name}.description`, LIMITS.locationDescription),
    coordinates,
  };
}

function parseExperience(value: unknown, name: string): Experience {
  const item = parseObject(value, name, ["date", "title", "role", "description"]);
  return {
    date: parseText(item.date, `${name}.date`, LIMITS.experienceDate),
    title: parseText(item.title, `${name}.title`, LIMITS.experienceTitle),
    role: parseText(item.role, `${name}.role`, LIMITS.experienceRole),
    description: parseText(item.description, `${name}.description`, LIMITS.experienceDescription),
  };
}

function parseCredential(value: unknown, name: string): Credential {
  const item = parseObject(value, name, ["title", "detail"]);
  return {
    title: parseText(item.title, `${name}.title`, LIMITS.credentialTitle),
    detail: parseText(item.detail, `${name}.detail`, LIMITS.credentialDetail),
  };
}

function parseEmail(value: unknown) {
  const email = parseText(value, "email", LIMITS.email);
  if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(email)) throw new ContentError("email harus berupa alamat email, misalnya nama@gmail.com");
  return email;
}

/** Melengkapi alamat tanpa https://; null bila bukan alamat web, termasuk alamat seperti javascript: yang bisa menjalankan skrip. */
export function toWebUrl(text: string) {
  const address = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  return url.hostname.includes(".") && !url.username ? url.href : null;
}

function parseSocial(value: unknown, name: string): Social {
  const social = parseObject(value, name, ["title", "url"]);
  const url = toWebUrl(parseText(social.url, `${name}.url`, LIMITS.socialUrl));
  if (!url) throw new ContentError(`${name}.url harus berupa alamat web, misalnya https://instagram.com/nama`);
  return { title: parseText(social.title, `${name}.title`, LIMITS.socialTitle), url };
}

/** Mengubah urutan dan keterangan foto yang sudah ada; foto yang tidak disebut berarti dihapus. */
function parsePhotos(value: unknown, current: Photo[]): Photo[] {
  const photos = parseList(value, "photos", LIMITS.photos, (item, name) => {
    const { id, alt } = parseObject(item, name, ["id", "alt"]);
    const photo = current.find((candidate) => candidate.id === id);
    if (!photo) throw new ContentError(`${name}.id tidak ditemukan`);
    return { ...photo, alt: parseText(alt, `${name}.alt`, LIMITS.alt) };
  });
  if (new Set(photos.map((photo) => photo.id)).size < photos.length) throw new ContentError("photos berisi foto yang sama dua kali");
  return photos;
}

/** Menerapkan perubahan sebagian; bagian yang tidak dikirim tetap seperti semula. */
export function applyPatch(content: Content, body: unknown): Content {
  const patch = parseObject(body, "Isi permintaan", [
    "hero",
    "strip",
    "photos",
    "expertise",
    "projects",
    "locations",
    "experience",
    "credentials",
    "email",
    "socials",
  ]);
  const hero = patch.hero === undefined ? {} : parseObject(patch.hero, "hero", ["title", "titleEmphasis", "lead", "meta"]);

  const next: Content = { ...content, hero: { ...content.hero } };
  if (hero.title !== undefined) next.hero.title = parseText(hero.title, "hero.title", LIMITS.title);
  if (hero.titleEmphasis !== undefined) next.hero.titleEmphasis = parseText(hero.titleEmphasis, "hero.titleEmphasis", LIMITS.titleEmphasis);
  if (hero.lead !== undefined) next.hero.lead = parseText(hero.lead, "hero.lead", LIMITS.lead);
  if (hero.meta !== undefined) next.hero.meta = parseList(hero.meta, "hero.meta", LIMITS.meta, parseListItem);
  if (patch.strip !== undefined) next.strip = parseList(patch.strip, "strip", LIMITS.strip, parseListItem);
  if (patch.photos !== undefined) next.photos = parsePhotos(patch.photos, content.photos);
  if (patch.expertise !== undefined) next.expertise = parseList(patch.expertise, "expertise", LIMITS.expertise, parseExpertise);
  if (patch.projects !== undefined) next.projects = parseList(patch.projects, "projects", LIMITS.projects, parseProject);
  if (patch.locations !== undefined) next.locations = parseList(patch.locations, "locations", LIMITS.locations, parseLocation);
  if (patch.experience !== undefined) next.experience = parseList(patch.experience, "experience", LIMITS.experience, parseExperience);
  if (patch.credentials !== undefined) next.credentials = parseList(patch.credentials, "credentials", LIMITS.credentials, parseCredential);
  if (patch.email !== undefined) next.email = parseEmail(patch.email);
  if (patch.socials !== undefined) next.socials = parseList(patch.socials, "socials", LIMITS.socials, parseSocial);
  return next;
}
