import { WEAPON } from './balance';

/** Fire cadence and thermal model. Knows nothing about aiming or projectiles. */
export class Weapon {
  heat = 0;
  overheated = false;
  barrel = 0;
  private cooldown = 0;
  private sinceShot = 10;
  private warned = false;

  /** Advances the model; returns how many rounds leave the barrels this step. */
  step(dt: number, trigger: boolean): { shots: number; overheat: boolean; ready: boolean; warning: boolean } {
    const out = { shots: 0, overheat: false, ready: false, warning: false };
    this.sinceShot += dt;
    this.cooldown -= dt;

    if (this.overheated) {
      this.heat = Math.max(0, this.heat - WEAPON.overheatCoolRate * dt);
      if (this.heat <= WEAPON.overheatRelease) {
        this.overheated = false;
        out.ready = true;
      }
    } else if (trigger) {
      while (this.cooldown <= 0 && !this.overheated) {
        out.shots++;
        this.cooldown += 1 / WEAPON.roundsPerSecond;
        this.sinceShot = 0;
        this.heat += WEAPON.heatPerShot;
        if (!this.warned && this.heat >= WEAPON.warnAt) {
          this.warned = true;
          out.warning = true;
        }
        if (this.heat >= 1) {
          this.heat = 1;
          this.overheated = true;
          out.overheat = true;
        }
      }
    } else if (this.sinceShot > WEAPON.coolDelay) {
      this.heat = Math.max(0, this.heat - WEAPON.coolRate * dt);
    }
    // Never bank cadence while the trigger is released.
    if (!trigger || this.overheated) this.cooldown = Math.max(this.cooldown, 0);
    if (this.heat < WEAPON.warnAt - 0.1) this.warned = false;
    return out;
  }
}
