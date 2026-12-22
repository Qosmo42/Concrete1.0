import crypto from 'crypto';
import fs from 'fs';
import type { ChatTurn, MemoryFact } from '../src/types';
import { APP_MODE, MEMORY_FILE } from './config';

interface MemoryFileShape {
  facts: MemoryFact[];
  turns: ChatTurn[];
}

const MAX_TURNS = 20;
const MAX_FACTS = 60;

let state: MemoryFileShape = {
  facts: [],
  turns: [],
};

export function loadMemory(): void {
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8')) as Partial<MemoryFileShape>;
      state = {
        facts: Array.isArray(parsed.facts) ? parsed.facts.slice(-MAX_FACTS) : [],
        turns: Array.isArray(parsed.turns) ? parsed.turns.slice(-MAX_TURNS) : [],
      };
      return;
    }
  } catch {
    // Fall back to empty memory
  }

  if (APP_MODE === 'DEMO') {
    state = {
      facts: [
        {
          id: crypto.randomUUID(),
          text: 'User prefers concise replies in Roman Urdu or English.',
          createdAt: Date.now() - 3600_000 * 6,
        },
        {
          id: crypto.randomUUID(),
          text: 'Primary work folder is Documents/Projects.',
          createdAt: Date.now() - 3600_000 * 3,
        },
      ],
      turns: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: 'Systems online in DEMO MODE. Say "Jarvis" or use Push to Talk to command me in Urdu, Roman Urdu, Hindi, or English.',
          language: 'en-US',
          timestamp: Date.now() - 60_000,
        },
      ],
    };
  }
}

function persistMemory(): void {
  try {
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only containers
  }
}

export function getFacts(): MemoryFact[] {
  return [...state.facts];
}

export function addFact(text: string): MemoryFact {
  const clean = text.trim().slice(0, 300);
  const existing = state.facts.find((f) => f.text.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;

  const fact: MemoryFact = {
    id: crypto.randomUUID(),
    text: clean,
    createdAt: Date.now(),
  };
  state.facts.push(fact);
  if (state.facts.length > MAX_FACTS) {
    state.facts = state.facts.slice(-MAX_FACTS);
  }
  persistMemory();
  return fact;
}

export function deleteFact(id: string): boolean {
  const before = state.facts.length;
  state.facts = state.facts.filter((f) => f.id !== id);
  if (state.facts.length !== before) {
    persistMemory();
    return true;
  }
  return false;
}

export function getTurns(): ChatTurn[] {
  return [...state.turns];
}

export function appendTurn(turn: Omit<ChatTurn, 'id' | 'timestamp'>): ChatTurn {
  const entry: ChatTurn = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    ...turn,
  };
  state.turns.push(entry);
  if (state.turns.length > MAX_TURNS) {
    state.turns = state.turns.slice(-MAX_TURNS);
  }
  persistMemory();
  return entry;
}

export function clearTurns(): void {
  state.turns = [];
  persistMemory();
}
