export type Artist = {
  /** Artist's real name. Left empty until confirmed; nothing is shown in its place. */
  name?: string;
  /** Short caption. Pre-filled only where the photograph itself shows the instrument. */
  role?: string;
  /** Where the spotlight rests, as a fraction of the picture's width and height. */
  at: [x: number, y: number];
};

export type Troupe = { id: string; src: string; width: number; height: number; alt: string; artists: Artist[] };

export const LEAD = {
  src: "/assets/cast/lead.webp",
  alt: "Lead singer performing with a microphone",
  name: undefined as string | undefined,
  role: "Vocals" as string | undefined,
};

export const TROUPES: Troupe[] = [
  {
    id: "band",
    src: "/assets/cast/band.webp",
    width: 1202,
    height: 1183,
    alt: "Four musicians with violin, guitar and drum",
    artists: [
      { at: [0.57, 0.23], role: "Violin" },
      { at: [0.31, 0.22] },
      { at: [0.22, 0.52], role: "Guitar" },
      { at: [0.68, 0.58], role: "Percussion" },
    ],
  },
  {
    id: "seniors",
    src: "/assets/cast/seniors.webp",
    width: 1322,
    height: 1018,
    alt: "Four artists in formal black jackets",
    artists: [{ at: [0.4, 0.3] }, { at: [0.185, 0.36] }, { at: [0.645, 0.34] }, { at: [0.86, 0.42] }],
  },
];
