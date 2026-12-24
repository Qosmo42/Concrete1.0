export type Continent = "Europe" | "North America" | "South America" | "Africa" | "Asia" | "Oceania";

export type Country = {
  slug: string;
  name: string;
  place?: string;
  countryCode: string;
  continent: Continent;
  coordinates: readonly [longitude: number, latitude: number];
  greeting: string;
  greetingTranslation?: string;
  celebrationDates: readonly string[];
  headline: string;
  description: string;
  traditions?: readonly string[];
  foods?: readonly string[];
  musicAndCelebrations?: string;
  interestingFact: string;
  sources: readonly (readonly [label: string, url: string])[];
  accentColor: string;
};

export type Photo = {
  alt: string;
  credit: string;
  license: string;
  source: string;
};
