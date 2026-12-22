/**
 * Smart role-based multi-source auto-patcher mapping parsed SignalBundle catalogs
 * onto any VisualPreset's declared `inputs[]`.
 * Automatically binds multiple colored melodic MIDI tracks onto keyboard/pillar inputs!
 */

import { ROUTE_PALETTE, createDefaultRoute, nextRouteColor } from './routeEvaluator.js';

function pickBest(candidates, scoreFn) {
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const sc = scoreFn(candidates[i]);
    if (sc > bestScore) {
      bestScore = sc;
      best = candidates[i];
    }
  }
  return bestScore > 0 ? best : null;
}

function findSignalById(catalog, id) {
  return catalog.find((s) => s.id === id) || null;
}

/**
 * Generates initial `{ routes }` for a given preset and bundle.
 */
export function autoMapSignals(bundle, preset) {
  const catalog = bundle?.catalog || [];
  const pulses = catalog.filter((s) => s.kind === 'pulse');
  const notes = catalog.filter((s) => s.kind === 'notes');
  const melodicNotes = notes.filter((s) => !s.meta?.isPercussive);
  const curves = catalog.filter((s) => s.kind === 'curve');
  const envelopes = catalog.filter((s) => s.kind === 'envelope');
  const waves = catalog.filter((s) => s.kind === 'waveform');

  const usedNotes = new Set();
  const routes = {};

  for (const input of preset.inputs || []) {
    const hint = input.roleHint || input.id;

    if (input.kind === 'notes') {
      if (hint === 'lead') {
        // Prioritize lead-like melodic tracks, binding up to 4 distinct MIDI tracks in distinct colors!
        const scored = melodicNotes
          .map((s) => {
            const n = s.label.toLowerCase();
            let score = 20;
            if (/lead|solo|melody|legend|synth|key|piano|arp/.test(n)) score += 35;
            if ((s.meta?.count || 0) >= 8) score += 10;
            return { s, score };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 4);

        const list = scored.map((entry, idx) => {
          usedNotes.add(entry.s.id);
          const color = idx === 0
            ? ROUTE_PALETTE[0]
            : idx === 1
              ? ROUTE_PALETTE[1]
              : nextRouteColor(idx, entry.s.color);
          return createDefaultRoute('notes', entry.s.id, idx, {
            color,
            boost: idx === 0 ? 1.15 : 0.9,
            motion: /\barp|arpegg/i.test(entry.s.label) ? 'arp-16' : 'alive',
          });
        });
        routes[input.id] = list;
      } else if (hint === 'chords') {
        const chosen =
          pickBest(melodicNotes, (s) => {
            const n = s.label.toLowerCase();
            let score = 15;
            if (!usedNotes.has(s.id)) score += 25;
            if (/pad|chord|juno|jupiter|obsession|d-50|keys|poly|organ/.test(n)) score += 30;
            return score;
          }) || melodicNotes[0] || notes[0] || null;
        if (chosen) {
          usedNotes.add(chosen.id);
          routes[input.id] = [
            createDefaultRoute('notes', chosen.id, 4, {
              color: nextRouteColor(4, chosen.color),
              boost: 0.9,
              motion: /\barp|arpegg/i.test(chosen.label) ? 'arp-16' : 'alive',
            }),
          ];
        } else {
          routes[input.id] = [];
        }
      } else {
        const chosen = melodicNotes[0] || notes[0] || null;
        routes[input.id] = chosen ? [createDefaultRoute('notes', chosen.id, 0)] : [];
      }
      continue;
    }

    if (input.kind === 'waveform') {
      const sortedWaves = [...waves].sort((a, b) => {
        const av = /vocal|vox|voice|lead/.test(a.label.toLowerCase()) ? 1 : 0;
        const bv = /vocal|vox|voice|lead/.test(b.label.toLowerCase()) ? 1 : 0;
        return bv - av;
      });
      routes[input.id] = sortedWaves.slice(0, 2).map((w, idx) =>
        createDefaultRoute('waveform', w.id, idx, {
          color: idx === 0 ? '#00f5ff' : '#ffd54f',
          gain: 1.0,
        })
      );
      continue;
    }

    // Scalar / pulse / envelope / curve wiring
    let chosen = null;
    if (hint === 'kick') {
      chosen =
        pickBest(pulses, (s) => {
          if (s.id === 'master:kick') return 10;
          const n = s.label.toLowerCase();
          if (s.meta?.key === 36 || /\bkick\b/.test(n)) return 100;
          return 0;
        }) || findSignalById(catalog, 'master:kick');
    } else if (hint === 'snare') {
      chosen =
        pickBest(pulses, (s) => {
          if (s.id === 'master:snare') return 10;
          const n = s.label.toLowerCase();
          if (s.meta?.key === 38 || /\bsnare\b/.test(n)) return 100;
          return 0;
        }) || findSignalById(catalog, 'master:snare');
    } else if (hint === 'low') {
      chosen =
        pickBest(envelopes, (s) => (/\bbass|sub\b/.test(s.label.toLowerCase()) ? 80 : 0)) ||
        findSignalById(catalog, 'master:low') ||
        findSignalById(catalog, 'master:rms');
    } else if (hint === 'high') {
      chosen = findSignalById(catalog, 'master:high') || findSignalById(catalog, 'master:rms');
    } else if (hint === 'audioL') {
      chosen =
        pickBest(envelopes, (s) => {
          const pan = typeof s.meta?.pan === 'number' ? s.meta.pan : 0.5;
          const n = s.label.toLowerCase();
          if (pan < 0.35 && /guitar|gtr|audio/.test(n)) return 100;
          if (pan < 0.35) return 75;
          if (/\b(l|left)\b/.test(n)) return 60;
          return 0;
        }) || findSignalById(catalog, 'master:mid');
    } else if (hint === 'audioR') {
      chosen =
        pickBest(envelopes, (s) => {
          const pan = typeof s.meta?.pan === 'number' ? s.meta.pan : 0.5;
          const n = s.label.toLowerCase();
          if (pan > 0.65 && /guitar|gtr|audio/.test(n)) return 100;
          if (pan > 0.65) return 75;
          if (/\b(r|right)\b/.test(n)) return 60;
          return 0;
        }) || findSignalById(catalog, 'master:high');
    } else if (hint === 'curve') {
      chosen =
        pickBest(curves, (s) => {
          const n = s.label.toLowerCase();
          if (/mod|cutoff|filter|cc1/.test(n)) return 90;
          return 25;
        }) || findSignalById(catalog, 'master:rms');
    } else if (hint === 'vocalEnv') {
      chosen =
        pickBest(envelopes, (s) => (/vocal|vox|voice/.test(s.label.toLowerCase()) ? 100 : 0)) ||
        findSignalById(catalog, 'master:mid');
    } else {
      chosen = findSignalById(catalog, 'master:rms') || catalog[0] || null;
    }

    routes[input.id] = chosen
      ? [createDefaultRoute('scalar', chosen.id, 0, input.defaultWire || {})]
      : [];
  }

  return { routes };
}
