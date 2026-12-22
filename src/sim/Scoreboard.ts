import { STREAK, type DroneType } from './balance';

export type Rank = 'S' | 'A' | 'B' | 'C' | 'D';

export class Scoreboard {
  score = 0;
  shots = 0;
  hits = 0;
  missiles = 0;
  bestStreak = 0;
  streak = 0;
  readonly kills: Record<DroneType, number> = { wasp: 0, lancer: 0, goliath: 0 };
  private streakTimer = 0;

  step(dt: number): void {
    if (this.streak > 0 && (this.streakTimer -= dt) <= 0) this.streak = 0;
  }

  get totalKills(): number { return this.kills.wasp + this.kills.lancer + this.kills.goliath; }
  get accuracy(): number { return this.shots ? this.hits / this.shots : 0; }
  get multiplier(): number {
    return Math.min(STREAK.maxMultiplier, 1 + Math.floor(this.streak / STREAK.killsPerStep));
  }

  award(base: number): number {
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.streakTimer = STREAK.window;
    const gained = base * this.multiplier;
    this.score += gained;
    return gained;
  }

  /** End-of-mission bonuses; only awarded for surviving. */
  bonuses(integrity: number): { integrity: number; accuracy: number } {
    return { integrity: Math.round(integrity) * 50, accuracy: Math.round(this.accuracy * 100) * 40 };
  }

  static rank(victory: boolean, integrity: number, accuracy: number): Rank {
    if (!victory) return 'D';
    const v = integrity / 100 + accuracy;
    return v >= 1.2 ? 'S' : v >= 0.9 ? 'A' : v >= 0.55 ? 'B' : 'C';
  }
}
