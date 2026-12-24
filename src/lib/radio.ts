import morning from "@/assets/morning.asset.json";
import chapter from "@/assets/chapter.asset.json";
import brain from "@/assets/brain.asset.json";
import curiosity from "@/assets/curiosity.asset.json";
import people from "@/assets/people.asset.json";
import technology from "@/assets/technology.asset.json";
import spanish from "@/assets/spanish.asset.json";
export const stations = [
  {
    id: "morning",
    name: "The Morning Brief",
    tag: "A clearer start to your day",
    description: "Your day, thoughtfully put together.",
    art: morning.url,
    accent: "sunrise",
    icon: "sun",
  },
  {
    id: "chapter",
    name: "Chapter Walk Radio",
    tag: "Scripture, one step at a time",
    description: "Walk through Scripture. Keep it with you.",
    art: chapter.url,
    accent: "parchment",
    icon: "book",
  },
  {
    id: "brain",
    name: "Brain Gym",
    tag: "Keep your mind in motion",
    description: "Small challenges. Lasting knowledge.",
    art: brain.url,
    accent: "purple",
    icon: "brain",
  },
  {
    id: "curiosity",
    name: "Curiosity Radio",
    tag: "Follow your next big question",
    description: "A little wonder goes a long way.",
    art: curiosity.url,
    accent: "teal",
    icon: "sparkles",
  },
  {
    id: "people",
    name: "People Brief",
    tag: "More meaningful connections",
    description: "Be present. Be prepared. Stay connected.",
    art: people.url,
    accent: "green",
    icon: "users",
  },
  {
    id: "technology",
    name: "Technology Watch",
    tag: "What’s next, and why it matters",
    description: "The developments worth your attention.",
    art: technology.url,
    accent: "blue",
    icon: "cpu",
  },
  {
    id: "spanish",
    name: "Spanish Radio",
    tag: "Spanish at your level",
    description: "Review, listen, repeat. A little every day.",
    art: spanish.url,
    accent: "coral",
    icon: "languages",
  },
] as const;
export type Station = (typeof stations)[number];
export type Episode = {
  id: string;
  stationId: string;
  title: string;
  description: string;
  duration: number;
  audio: string | null;
  audioVersion?: string;
  transcript: string;
  sample: boolean;
  privacy: "general" | "personal" | "confidential";
  publisher?: string;
  artwork?: string;
  sourceUrl?: string;
  audioStatus?: "waiting" | "making" | "ready" | "failed";
  audioError?: string;
  scriptFinal?: boolean;
  jobPriority?: "now" | "preload";
  jobQueuedAt?: string;
  inboxState?: string;
  publishedAt?: string;
  createdAt?: string;
};
export const stationFor = (id: string) => stations.find((s) => s.id === id) ?? stations[0];
export function timeLabel(seconds: number) {
  const n = Math.max(0, Math.floor(seconds));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}
export function buildDrive(
  episodes: Episode[],
  minutes: number,
  speed = 1,
  passengerSafe = false,
  mode = "Daily Mix",
): Episode[] {
  let available = episodes.filter(
    (e) => !e.sample && e.audio && e.duration > 0 && (!e.publisher || e.inboxState === "queued") && (!passengerSafe || e.privacy === "general"),
  );
  if (mode === "Learning Drive")
    available = available.filter((e) => !e.publisher && ["chapter", "brain", "curiosity"].includes(e.stationId));
  if (mode === "Morning Drive")
    available = [...available].sort(
      (a, b) => Number(b.stationId === "morning") - Number(a.stationId === "morning"),
    );
  if (mode === "Deep Dive")
    available = available
      .filter((e) => !e.publisher && e.stationId === "curiosity")
      .sort((a, b) => b.duration - a.duration);
  const budget = Math.max(0, minutes * 60 * speed);
  let used = 0;
  const result: Episode[] = [];
  for (const e of available) {
    if (used + e.duration <= budget) {
      result.push(e);
      used += e.duration;
    }
  }
  return result;
}
export const radioHead = (title: string) => ({
  meta: [
    { title: `${title} · MickeyRadio` },
    {
      name: "description",
      content: "Your personal radio network. A more worthwhile drive, walk, and everyday listen.",
    },
    { property: "og:title", content: `${title} · MickeyRadio` },
    {
      property: "og:description",
      content: "Six stations. Endless curiosity. Audio for the time you already have.",
    },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ],
});
