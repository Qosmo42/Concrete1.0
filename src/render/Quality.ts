export type QualityMode = 'auto' | 'high' | 'performance';
export interface QualityLevel { scale: number; samples: number }

/** Cheapest visual sacrifice first: edge samples go before resolution does. */
const LADDER: readonly QualityLevel[] = [
  { scale: 1, samples: 4 }, { scale: 1, samples: 2 }, { scale: 0.9, samples: 2 }, { scale: 0.8, samples: 2 }, { scale: 0.7, samples: 2 },
];
const WINDOW = 75;
const SLOW_FRAME = 0.0188;

/** Chooses render cost. In auto mode it steps down on sustained slow frames and never oscillates back mid-session. */
export class Quality {
  mode: QualityMode = 'auto';
  private level = 0;
  private samples: number[] = [];
  private hold = 2;

  current(dpr: number): QualityLevel {
    if (this.mode === 'high') return { scale: Math.max(1, Math.min(dpr, 1.5)), samples: 4 };
    if (this.mode === 'performance') return { scale: 0.8, samples: 2 };
    return LADDER[this.level]!;
  }
  setMode(m: QualityMode): void { this.mode = m; this.level = 0; this.samples = []; this.hold = 2; }

  /** Feed real frame times (seconds). Returns true when the level changed. */
  sample(dt: number): boolean {
    if (this.mode !== 'auto' || dt > 0.25) return false;
    if ((this.hold -= dt) > 0) return false;
    this.samples.push(dt);
    if (this.samples.length < WINDOW) return false;
    const slow = this.samples.sort((a, b) => a - b)[Math.floor(WINDOW * 0.7)]!;
    this.samples = [];
    if (slow <= SLOW_FRAME || this.level === LADDER.length - 1) return false;
    this.level++;
    this.hold = 1.2;
    return true;
  }
}
