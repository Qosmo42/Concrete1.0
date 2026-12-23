import { LEVELS, loadProgress, saveLevelProgress } from './levels';
import type { GamePhase, LevelDef } from './types';

export type ShotEvaluationOutcome = 'continue' | 'victory' | 'next_bird' | 'failed';
export type IntroStage = 'pan_fort' | 'pan_back' | 'done';

export class GameStateManager {
  public phase: GamePhase = 'menu';
  public level: LevelDef = LEVELS[0];
  public score = 0;
  public bestScore = 0;
  public starsEarned = 0;
  public bonusBirds = 0;
  public isNewBest = false;

  public introTimer = 0;
  public settleTimer = 0;
  public quietTimer = 0;
  public slowMoTimer = 0;
  public slowMoCooldown = 0;
  public hintTimer = 0;
  public progressHint = '';

  public loadLevelState(levelId: number, targetPhase: GamePhase): LevelDef {
    const def = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
    this.level = def;

    const progress = loadProgress();
    this.bestScore = progress[def.id]?.bestScore ?? 0;
    this.score = 0;
    this.starsEarned = 0;
    this.bonusBirds = 0;
    this.isNewBest = false;
    this.phase = targetPhase;

    this.introTimer = 0;
    this.settleTimer = 0;
    this.quietTimer = 0;
    this.slowMoTimer = 0;
    this.slowMoCooldown = 0;
    this.hintTimer = 0;
    this.progressHint = '';
    return def;
  }

  public addScore(points: number): void {
    this.score += points;
  }

  public resetShotTimers(): void {
    this.settleTimer = 0;
    this.quietTimer = 0;
  }

  public getNextLevelId(): number {
    return this.level.id < LEVELS.length ? this.level.id + 1 : 1;
  }

  public triggerSlowMo(duration: number, force = false): boolean {
    if (!force && this.slowMoCooldown > 0) return false;
    const shouldPlaySound = this.slowMoTimer < duration * 0.5;
    this.slowMoTimer = Math.max(this.slowMoTimer, duration);
    this.slowMoCooldown = 3.0;
    return shouldPlaySound;
  }

  public tickSlowMo(rawDt: number): number {
    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
    if (this.slowMoCooldown > 0) this.slowMoCooldown = Math.max(0, this.slowMoCooldown - rawDt);
    return this.slowMoTimer > 0 ? 0.28 : 1.0;
  }

  public isSlowMotionActive(): boolean {
    return this.slowMoTimer > 0.05;
  }

  public setHint(text: string, duration = 1.45): void {
    this.progressHint = text;
    this.hintTimer = duration;
  }

  public tickHint(rawDt: number): void {
    if (this.hintTimer <= 0) return;
    this.hintTimer -= rawDt;
    if (this.hintTimer <= 0) {
      this.hintTimer = 0;
      this.progressHint = '';
    }
  }

  public tickIntro(rawDt: number): IntroStage {
    this.introTimer += rawDt;
    if (this.introTimer < 1.15) return 'pan_fort';
    if (this.introTimer < 2.25) return 'pan_back';
    this.phase = 'aiming';
    return 'done';
  }

  public evaluateShotEnd(
    rawDt: number,
    pigsAlive: number,
    birdSpeed: number,
    birdOut: boolean,
    movingBlocks: boolean,
    movingPigs: boolean,
    birdsRemainingCount: number,
  ): ShotEvaluationOutcome {
    if (this.phase !== 'launched' && this.phase !== 'settling') {
      return 'continue';
    }

    this.settleTimer += rawDt;
    if (pigsAlive === 0 && this.slowMoTimer <= 0.12) {
      return 'victory';
    }

    if ((birdSpeed < 0.85 || birdOut) && !movingBlocks && !movingPigs) {
      this.quietTimer += rawDt;
    } else {
      this.quietTimer = 0;
    }

    if (this.phase === 'launched' && (birdOut || birdSpeed < 1.1 || this.settleTimer > 4.2)) {
      this.phase = 'settling';
    }

    if (this.quietTimer > 0.8 || this.settleTimer > 6.2) {
      if (pigsAlive === 0) return 'victory';
      if (birdsRemainingCount > 0) return 'next_bird';
      return 'failed';
    }

    return 'continue';
  }

  public finishVictory(
    bonusBirds: number,
    bonusComplete = false,
    bonusReward = 0,
  ): {
    alreadyVictory: boolean;
    starsEarned: number;
    isNewBest: boolean;
    bestScore: number;
  } {
    if (this.phase === 'victory') {
      return {
        alreadyVictory: true,
        starsEarned: this.starsEarned,
        isNewBest: this.isNewBest,
        bestScore: this.bestScore,
      };
    }

    this.phase = 'victory';
    this.bonusBirds = bonusBirds;
    this.score += bonusBirds * 3500;
    if (bonusComplete && bonusReward > 0) {
      this.score += bonusReward;
    }

    const [t1, t2, t3] = this.level.starThresholds;
    this.starsEarned = this.score >= t3 ? 3 : this.score >= t2 ? 2 : this.score >= t1 ? 1 : 0;

    const prevBest = this.bestScore;
    this.isNewBest = this.score > prevBest && this.score > 0;
    const saved = saveLevelProgress(this.level.id, this.starsEarned, this.score, bonusComplete);
    this.bestScore = saved[this.level.id]?.bestScore ?? this.score;

    return {
      alreadyVictory: false,
      starsEarned: this.starsEarned,
      isNewBest: this.isNewBest,
      bestScore: this.bestScore,
    };
  }

  public markFailed(): void {
    this.phase = 'failed';
  }
}
