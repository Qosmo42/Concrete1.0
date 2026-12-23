import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  GRAPHICS_CONFIG,
  SETTINGS_STORAGE_KEY,
  SHAKE_MULTIPLIERS,
  detectLowPerfDevice,
  loadSettings,
  resetSettings,
  saveSettings,
  validateSettings,
} from './settings';

const originalConcurrencyDesc = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency');
const originalMemoryDesc = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory');

function setDeviceSpecs(concurrency: number, memory?: number): void {
  Object.defineProperty(navigator, 'hardwareConcurrency', {
    configurable: true,
    value: concurrency,
  });
  Object.defineProperty(navigator, 'deviceMemory', {
    configurable: true,
    value: memory,
  });
}

describe('game settings persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setDeviceSpecs(8, 8);
  });

  afterEach(() => {
    if (originalConcurrencyDesc) {
      Object.defineProperty(navigator, 'hardwareConcurrency', originalConcurrencyDesc);
    }
    if (originalMemoryDesc) {
      Object.defineProperty(navigator, 'deviceMemory', originalMemoryDesc);
    } else {
      delete (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    }
  });

  it('returns sensible defaults when nothing is saved', () => {
    const settings = loadSettings();
    expect(settings.masterMuted).toBe(false);
    expect(settings.musicMuted).toBe(false);
    expect(settings.sfxVolume).toBeGreaterThan(0);
    expect(settings.musicVolume).toBeGreaterThan(0);
    expect(settings.graphicsQuality).toBe('high');
    expect(settings.shakeIntensity).toBe('normal');
    expect(settings.highContrastAim).toBe(false);
  });

  it('round-trips valid settings through localStorage', () => {
    const next = {
      masterMuted: true,
      musicMuted: true,
      sfxVolume: 0.4,
      musicVolume: 0.2,
      graphicsQuality: 'low' as const,
      shakeIntensity: 'high' as const,
      reducedMotion: true,
      highContrastAim: true,
    };
    saveSettings(next);
    expect(loadSettings()).toEqual(next);
  });

  it('sanitizes malformed or out-of-range entries safely', () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        masterMuted: 'yes',
        sfxVolume: 4.5,
        musicVolume: -1,
        graphicsQuality: 'ultra',
        shakeIntensity: 'extreme',
      }),
    );
    const loaded = loadSettings();
    expect(loaded.masterMuted).toBe(false);
    expect(loaded.sfxVolume).toBe(1);
    expect(loaded.musicVolume).toBe(0);
    expect(loaded.graphicsQuality).toBe('high');
    expect(loaded.shakeIntensity).toBe('normal');
  });

  it('handles corrupt JSON gracefully', () => {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, '{broken');
    const loaded = loadSettings();
    expect(loaded.graphicsQuality).toBe('high');
    expect(validateSettings(null).shakeIntensity).toBe('normal');
  });

  it('resets settings back to defaults and persists them', () => {
    saveSettings({
      masterMuted: true,
      musicMuted: true,
      sfxVolume: 0.1,
      musicVolume: 0.1,
      graphicsQuality: 'low',
      shakeIntensity: 'off',
      reducedMotion: true,
      highContrastAim: true,
    });
    const reset = resetSettings();
    expect(reset.masterMuted).toBe(false);
    expect(reset.graphicsQuality).toBe('high');
    expect(loadSettings()).toEqual(reset);
  });

  it('caps particle budget at 280 and defines expected shake multipliers', () => {
    expect(GRAPHICS_CONFIG.low.maxParticles).toBe(120);
    expect(GRAPHICS_CONFIG.medium.maxParticles).toBe(200);
    expect(GRAPHICS_CONFIG.high.maxParticles).toBe(280);
    expect(GRAPHICS_CONFIG.low.showWindStreaks).toBe(false);
    expect(SHAKE_MULTIPLIERS.off).toBe(0);
    expect(SHAKE_MULTIPLIERS.low).toBeLessThan(SHAKE_MULTIPLIERS.normal);
    expect(SHAKE_MULTIPLIERS.high).toBeGreaterThan(SHAKE_MULTIPLIERS.normal);
  });

  it('detects low-performance devices and selects low graphics quality by default', () => {
    expect(DEFAULT_SETTINGS.graphicsQuality).toBe('high');

    setDeviceSpecs(2, 8);
    expect(detectLowPerfDevice()).toBe(true);
    expect(loadSettings().graphicsQuality).toBe('low');

    setDeviceSpecs(8, 2);
    expect(detectLowPerfDevice()).toBe(true);
    expect(loadSettings().graphicsQuality).toBe('low');

    setDeviceSpecs(8, 8);
    expect(detectLowPerfDevice()).toBe(false);
    expect(loadSettings().graphicsQuality).toBe('high');
  });
});
