import { AppSettings, GestureClassId } from '../types/caregesture';

export interface ReliabilityDecision {
  triggered: GestureClassId | null;
  status:
    | 'no_hand'
    | 'uncertain_rejected'
    | 'neutral_released'
    | 'awaiting_release'
    | 'duplicate_pending'
    | 'cooldown_active'
    | 'stabilizing'
    | 'triggered';
  stableCount: number;
  requiredFrames: number;
  elapsedHoldMs: number;
  cooldownRemainingSec: number;
  releasedForClass: boolean;
}

/**
 * Shared real-time prediction gate implementing Section 16 of the Phase 2 report:
 * A. Confidence threshold rejection
 * B. Consecutive-frame + time-window (~1.0s hypothesis) stability check
 * C. Pending-request duplicate suppression
 * D. Configurable cooldown between repeated requests
 * E. Release rule: Neutral or No-Hand required before the SAME gesture repeats
 * F. Multiple request types allowed simultaneously even if another is PENDING
 * G. Missing hand resets stability buffer, releases lock, never classifies as Neutral
 */
export class ReliabilityGate {
  private buffer: GestureClassId[] = [];
  private holdStartedAt: number | null = null;
  private activeCandidate: GestureClassId | null = null;
  private lastTriggerAt = new Map<GestureClassId, number>();
  private needsRelease = new Set<GestureClassId>();

  reset(): void {
    this.buffer = [];
    this.holdStartedAt = null;
    this.activeCandidate = null;
  }

  /**
   * Call when no hand is detected in frame.
   */
  handleNoHand(settings: AppSettings): ReliabilityDecision {
    this.reset();
    // Missing hand satisfies the release rule so next clear gesture can trigger
    this.needsRelease.clear();
    return {
      triggered: null,
      status: 'no_hand',
      stableCount: 0,
      requiredFrames: settings.stabilityFrames,
      elapsedHoldMs: 0,
      cooldownRemainingSec: 0,
      releasedForClass: true,
    };
  }

  /**
   * Process one frame prediction.
   */
  process(
    predictedClass: GestureClassId,
    confidence: number,
    isNeutral: boolean,
    classEnabled: boolean,
    settings: AppSettings,
    pendingGestureIds: Set<GestureClassId>,
    nowMs = Date.now()
  ): ReliabilityDecision {
    // Gate A: Confidence rejection / disabled class
    if (!classEnabled || confidence < settings.confidenceThreshold) {
      this.reset();
      return {
        triggered: null,
        status: 'uncertain_rejected',
        stableCount: 0,
        requiredFrames: settings.stabilityFrames,
        elapsedHoldMs: 0,
        cooldownRemainingSec: 0,
        releasedForClass: true,
      };
    }

    // Neutral is a visible resting hand (distinct from No Hand) and satisfies Release rule
    if (isNeutral) {
      this.reset();
      this.needsRelease.clear();
      return {
        triggered: null,
        status: 'neutral_released',
        stableCount: 0,
        requiredFrames: settings.stabilityFrames,
        elapsedHoldMs: 0,
        cooldownRemainingSec: 0,
        releasedForClass: true,
      };
    }

    // Track stability buffer & elapsed hold time
    if (this.activeCandidate !== predictedClass) {
      this.activeCandidate = predictedClass;
      this.holdStartedAt = nowMs;
      this.buffer = [predictedClass];
    } else {
      this.buffer.push(predictedClass);
      if (this.buffer.length > settings.stabilityFrames) {
        this.buffer.splice(0, this.buffer.length - settings.stabilityFrames);
      }
    }

    const stableCount = this.buffer.filter((c) => c === predictedClass).length;
    const elapsedHoldMs = this.holdStartedAt !== null ? nowMs - this.holdStartedAt : 0;

    // Gate E: Release rule (Neutral or No Hand required before repeating SAME gesture)
    if (settings.requireReleaseBetweenRepeats && this.needsRelease.has(predictedClass)) {
      return {
        triggered: null,
        status: 'awaiting_release',
        stableCount,
        requiredFrames: settings.stabilityFrames,
        elapsedHoldMs,
        cooldownRemainingSec: 0,
        releasedForClass: false,
      };
    }

    // Gate C: Duplicate suppression while SAME request type is PENDING (allows DIFFERENT types)
    if (settings.suppressDuplicateWhilePending && pendingGestureIds.has(predictedClass)) {
      return {
        triggered: null,
        status: 'duplicate_pending',
        stableCount,
        requiredFrames: settings.stabilityFrames,
        elapsedHoldMs,
        cooldownRemainingSec: 0,
        releasedForClass: true,
      };
    }

    // Gate D: Cooldown between repeated requests of SAME gesture
    const lastAt = this.lastTriggerAt.get(predictedClass) ?? 0;
    const elapsedSec = (nowMs - lastAt) / 1000;
    const cooldownRemainingSec = Math.max(0, settings.cooldownSeconds - elapsedSec);
    if (lastAt > 0 && cooldownRemainingSec > 0) {
      return {
        triggered: null,
        status: 'cooldown_active',
        stableCount,
        requiredFrames: settings.stabilityFrames,
        elapsedHoldMs,
        cooldownRemainingSec: Math.ceil(cooldownRemainingSec),
        releasedForClass: true,
      };
    }

    // Gate B: Consecutive frame count AND time window (~1s configurable hypothesis)
    const framesReady = stableCount >= settings.stabilityFrames;
    const timeReady = elapsedHoldMs >= settings.stabilityWindowMs;

    if (framesReady && timeReady) {
      this.lastTriggerAt.set(predictedClass, nowMs);
      this.needsRelease.add(predictedClass);
      this.reset();
      return {
        triggered: predictedClass,
        status: 'triggered',
        stableCount,
        requiredFrames: settings.stabilityFrames,
        elapsedHoldMs,
        cooldownRemainingSec: settings.cooldownSeconds,
        releasedForClass: false,
      };
    }

    return {
      triggered: null,
      status: 'stabilizing',
      stableCount,
      requiredFrames: settings.stabilityFrames,
      elapsedHoldMs,
      cooldownRemainingSec: 0,
      releasedForClass: true,
    };
  }
}
