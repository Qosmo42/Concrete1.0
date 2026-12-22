import type { SettingsData } from '../core/Settings';
import type { QualityMode } from '../render/Quality';
import { Scoreboard } from '../sim/Scoreboard';
import type { GameSim } from '../sim/GameSim';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export type ScreenId = 'loading' | 'title' | 'pause' | 'settings' | 'results';

export interface ScreenActions {
  start(): void; resume(): void; restart(): void; quit(): void;
  settingsChanged(): void; hover(): void; click(): void;
}

/** Title, pause, settings and results. Pure DOM; decisions stay in Game. */
export class Screens {
  current: ScreenId | null = 'loading';
  private back: ScreenId = 'title';

  constructor(private s: SettingsData, a: ScreenActions) {
    const on = (id: string, fn: () => void): void => $(id).addEventListener('click', () => { a.click(); fn(); });
    on('start', a.start); on('again', a.restart); on('resume', a.resume); on('restart', a.restart); on('quit', a.quit); on('to-title', a.quit);
    on('open-settings', () => this.openSettings('title'));
    on('pause-settings', () => this.openSettings('pause'));
    on('settings-back', () => this.closeSettings());
    for (const b of document.querySelectorAll('button')) b.addEventListener('pointerenter', () => a.hover());

    const sens = $<HTMLInputElement>('sens'), vol = $<HTMLInputElement>('vol'), inv = $<HTMLInputElement>('invert'), shake = $<HTMLInputElement>('shake'), q = $<HTMLSelectElement>('quality');
    const sync = (): void => { $('sens-o').textContent = s.sensitivity.toFixed(2); $('vol-o').textContent = `${Math.round(s.volume * 100)}%`; };
    sens.value = String(s.sensitivity); vol.value = String(s.volume); inv.checked = s.invert; shake.checked = s.shake; q.value = s.quality;
    sync();
    const bind = (el: HTMLElement, fn: () => void): void => el.addEventListener('input', () => { fn(); sync(); a.settingsChanged(); });
    bind(sens, () => { s.sensitivity = Number(sens.value); });
    bind(vol, () => { s.volume = Number(vol.value); });
    bind(inv, () => { s.invert = inv.checked; });
    bind(shake, () => { s.shake = shake.checked; });
    bind(q, () => { s.quality = q.value as QualityMode; });
  }

  show(id: ScreenId | null): void {
    this.current = id;
    for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.id === id);
    (document.activeElement as HTMLElement | null)?.blur();
    if (id === 'title') $('best').textContent = this.s.best ? `Best score: ${this.s.best.toLocaleString('en')}` : '';
    if (id) requestAnimationFrame(() => $(id).querySelector<HTMLElement>('.primary')?.focus({ focusVisible: false } as FocusOptions));
  }
  openSettings(from: ScreenId): void { this.back = from; this.show('settings'); }
  closeSettings(): void { this.show(this.back); }
  progress(f: number, text: string): void { $('load-bar').style.transform = `scaleX(${f})`; $('load-text').textContent = text; }

  results(sim: GameSim, newBest: boolean): void {
    const win = sim.phase === 'victory', s = sim.score, b = s.bonuses(sim.integrity), n = (v: number): string => v.toLocaleString('en');
    $('r-head').textContent = win ? 'The lights stay on' : 'Blackout';
    $('r-line').textContent = win
      ? `The grid discharged with ${Math.ceil(sim.integrity)}% integrity left. Nothing hostile is still flying.`
      : `Station B-07 fell after ${sim.time.toFixed(1)} seconds. The city is dark.`;
    $('r-score').textContent = n(s.score);
    $('r-best').textContent = newBest ? 'New best' : '';
    $('r-rank').textContent = Scoreboard.rank(win, sim.integrity, s.accuracy);
    const rows: Array<[string, string]> = [
      ['Wasps destroyed', n(s.kills.wasp)], ['Lancers destroyed', n(s.kills.lancer)], ['Goliaths destroyed', n(s.kills.goliath)], ['Missiles intercepted', n(s.missiles)],
      ['Accuracy', `${Math.round(s.accuracy * 100)}% of ${n(s.shots)} rounds`], ['Longest streak', n(s.bestStreak)],
    ];
    if (win) rows.push(['Integrity bonus', `+${n(b.integrity)}`], ['Accuracy bonus', `+${n(b.accuracy)}`]);
    $('r-rows').replaceChildren(...rows.map(([k, v]) => { const tr = document.createElement('tr'); for (const t of [k, v]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); } return tr; }));
    this.show('results');
  }
}
