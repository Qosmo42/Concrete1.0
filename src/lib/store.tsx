import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import seedPlayers from '../../data/players.json';
import seedStaff from '../../data/staff.json';
import seedGames from '../../data/games.json';
import seedMedia from '../../data/media.json';
import seedQuestions from '../../data/questions.json';
import type { Card, Dataset, Game, MediaData, Player, QuestionBank, QuizResult, SrsState, StaffMember } from '../types';
import { generateCards } from './generate';
import { review } from './sm2';
import { saveJsonFile } from './platform';

export const SEED: Dataset = {
  players: seedPlayers as unknown as Player[],
  staff: seedStaff as unknown as StaffMember[],
  games: seedGames as unknown as Game[],
  media: seedMedia as unknown as MediaData,
  questions: seedQuestions as unknown as QuestionBank,
};

export interface TentMember { name: string; playerIds: string[]; categories: string[]; }
export interface TentPlan { tentName: string; members: TentMember[]; }

const K = { ds: 'tk.dataset.v1', srs: 'tk.srs.v1', results: 'tk.results.v1', tent: 'tk.tent.v1' };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage full / disabled */ }
}

export const defaultTent = (): TentPlan => ({
  tentName: 'Our Tent',
  members: Array.from({ length: 12 }, (_, i) => ({ name: `Tentmate ${i + 1}`, playerIds: [], categories: [] })),
});

export const DATA_FILES = ['players', 'staff', 'games', 'media', 'questions'] as const;
export type DataFile = (typeof DATA_FILES)[number];

interface Store {
  ds: Dataset;
  /** true when in-browser edits differ from data/*.json */
  dirty: boolean;
  update: (mutate: (draft: Dataset) => void) => void;
  replaceFile: (file: DataFile, json: unknown) => void;
  resetDataset: () => void;
  saveToDisk: () => Promise<string>;
  cards: Card[];
  cardById: Map<string, Card>;
  srs: Record<string, SrsState>;
  rate: (cardId: string, rating: 1 | 2 | 3 | 4) => void;
  resetProgress: () => void;
  results: QuizResult[];
  addResult: (r: QuizResult) => void;
  tent: TentPlan;
  setTent: (t: TentPlan) => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [override, setOverride] = useState<Dataset | null>(() => load<Dataset | null>(K.ds, null));
  const [srs, setSrs] = useState<Record<string, SrsState>>(() => load(K.srs, {}));
  const [results, setResults] = useState<QuizResult[]>(() => load(K.results, []));
  const [tent, setTentState] = useState<TentPlan>(() => load(K.tent, defaultTent()));

  const ds = override ?? SEED;

  useEffect(() => save(K.ds, override ?? undefined), [override]);
  useEffect(() => save(K.srs, srs), [srs]);
  useEffect(() => save(K.results, results), [results]);
  useEffect(() => save(K.tent, tent), [tent]);

  const update = useCallback((mutate: (d: Dataset) => void) => {
    setOverride((prev) => {
      const draft = structuredClone(prev ?? SEED);
      mutate(draft);
      return draft;
    });
  }, []);

  const replaceFile = useCallback((file: DataFile, json: unknown) => {
    update((d) => { (d as unknown as Record<string, unknown>)[file] = json; });
  }, [update]);

  const saveToDisk = useCallback(async () => {
    const res = await fetch('/__save-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ds) });
    if (!res.ok) throw new Error(await res.text());
    setOverride(null); // data/*.json now matches; HMR reloads the seed
    return 'Saved to data/*.json';
  }, [ds]);

  const cards = useMemo(() => generateCards(ds), [ds]);
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const store: Store = {
    ds, dirty: override !== null, update, replaceFile,
    resetDataset: () => setOverride(null),
    saveToDisk, cards, cardById, srs,
    rate: (id, r) => setSrs((s) => ({ ...s, [id]: review(s[id], r) })),
    resetProgress: () => { setSrs({}); setResults([]); },
    results, addResult: (r) => setResults((rs) => [r, ...rs].slice(0, 50)),
    tent, setTent: setTentState,
  };
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside provider');
  return s;
}

export function downloadJson(name: string, data: unknown) {
  void saveJsonFile(name, data);
}
