import { describe, expect, it } from 'vitest';
import { ParticleSystem } from './ParticleSystem';

describe('ParticleSystem', () => {
  it('caps active particles at 280 and cleans up expired entries', () => {
    const system = new ParticleSystem();
    system.spawnBurst(100, 200, '#facc15', 320, 'circle', 5);
    expect(system.particles.length).toBe(280);

    // Advance well past max particle life (0.65..1.25s)
    system.update(2.0, 2.0, (x) => x, (y) => y);
    expect(system.particles.length).toBe(0);
  });

  it('tracks popup equality with rounded screen coordinates and expires popups cleanly', () => {
    const system = new ParticleSystem();
    system.addPopup(500, 300, '+500', '#fef08a', 1, 100.2, 200.4);
    const snap = system.snapshotPopups();
    expect(snap).toEqual([
      { id: 1, text: '+500', x: 100, y: 200, color: '#fef08a', scale: 1 },
    ]);
    expect(system.popupsEqual(snap)).toBe(true);

    system.update(0.016, 0.016, (wx) => wx + 10, (wy) => wy + 5);
    expect(system.popupsEqual(snap)).toBe(false);

    system.update(1.1, 1.1, (x) => x, (y) => y);
    expect(system.popups).toHaveLength(0);
  });

  it('spawns, updates, and expires directional speed streaks cleanly', () => {
    const system = new ParticleSystem();
    system.spawnStreak(200, 300, 0, '#7dd3fc', 6, 50);
    expect(system.streaks).toHaveLength(6);

    system.update(0.6, 0.6, (x) => x, (y) => y);
    expect(system.streaks).toHaveLength(0);
  });

  it('supports feather, bubble, and star particles plus styled trail dots', () => {
    const system = new ParticleSystem();
    system.spawnBurst(120, 220, '#f9a8d4', 4, 'bubble', 4);
    system.spawnBurst(120, 220, '#ffffff', 3, 'feather', 3);
    system.spawnBurst(120, 220, '#fde047', 2, 'star', 5);
    expect(system.particles).toHaveLength(9);

    system.pushTrailDot(100, 200, 4, '#f9a8d4', 'bubble', 0.2);
    expect(system.trailDots[0].style).toBe('bubble');

    system.update(2.0, 2.0, (x) => x, (y) => y);
    expect(system.particles).toHaveLength(0);
  });

  it('recycles particles, rings, and streaks via object pools and enforces adaptive limits', () => {
    const system = new ParticleSystem();
    system.spawnBurst(100, 100, '#fbbf24', 20, 'circle', 5);
    system.spawnRing(100, 100, 8, 60, 0.9, '#38bdf8');
    system.spawnStreak(100, 100, 0, '#ffffff', 4, 40);

    const beforeStats = system.getPoolStats();
    expect(beforeStats.allocatedCount).toBe(25);
    expect(beforeStats.pooledParticles).toBe(0);

    system.clear();
    const pooledStats = system.getPoolStats();
    expect(pooledStats.activeParticles).toBe(0);
    expect(pooledStats.pooledParticles).toBe(20);
    expect(pooledStats.pooledRings).toBe(1);
    expect(pooledStats.pooledStreaks).toBe(4);

    // Re-spawning should reuse pooled objects without new allocations
    system.spawnBurst(120, 120, '#4ade80', 15, 'rect', 4);
    system.spawnRing(120, 120, 5, 50, 0.8, '#fb7185');
    system.spawnStreak(120, 120, 0.5, '#fef08a', 4, 32);
    const afterStats = system.getPoolStats();
    expect(afterStats.reusedCount).toBe(20);
    expect(afterStats.allocatedCount).toBe(25);

    // Adaptive factor trims active particle count down to budget
    system.setMaxParticles(200);
    system.setAdaptiveFactor(0.5);
    expect(system.getEffectiveMaxParticles()).toBe(100);
    system.spawnBurst(100, 100, '#f97316', 180, 'ember', 4);
    expect(system.particles.length).toBe(100);
  });
});

