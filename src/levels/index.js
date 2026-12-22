import level1 from "./level1.js";
import level2 from "./level2.js";
import level3 from "./level3.js";

// Levels 4-8 arrive in milestone M2. They are listed so the menu can show the path.
export const LEVEL_LIST = [
  level1,
  level2,
  level3,
  { id: 4, name: "Free Kicks", env: "training", weather: "day", comingSoon: true },
  { id: 5, name: "One on One", env: "training", weather: "night", comingSoon: true },
  { id: 6, name: "Street 3v3", env: "street", weather: "day", comingSoon: true },
  { id: 7, name: "Rain Night", env: "training", weather: "rain_night", comingSoon: true },
  { id: 8, name: "The Final", env: "stadium", weather: "night", comingSoon: true },
];

export const levelById = (id) => LEVEL_LIST.find((l) => l.id === id && !l.comingSoon) || null;
