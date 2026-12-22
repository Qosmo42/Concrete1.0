// Honey & Journal Theme — six vintage amber and honey palettes
import { readFile } from 'node:fs/promises';

const CARDS = {
  catalogue: '#654326',
  compendium: '#EACB68',
  workbook: '#D09C72',
  canvas: '#96A15F',
  journal: '#76585B',
  sand: '#AF9179',
};

export class Journal {
  constructor(name = 'Honey Journal') {
    this.name = name;
    this.cards = Object.keys(CARDS);
  }

  blend(from, to, ratio = 0.5) {
    const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [a, b] = [parse(from), parse(to)];
    return '#' + a.map((v, i) => Math.round(v * (1 - ratio) + b[i] * ratio)
      .toString(16).padStart(2, '0')).join('');
  }

  async readCard(file) {
    const content = await readFile(file, 'utf8');
    return { journal: this.name, cards: this.cards.length,
             lines: content.split('\n').filter(Boolean).length, content };
  }
}

const journal = new Journal();
console.log(`honey wash: ${journal.blend(CARDS.catalogue, CARDS.compendium)}`);
