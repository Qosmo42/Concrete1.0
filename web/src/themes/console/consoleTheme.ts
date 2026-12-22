import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';

// Hallmark "Console" colourway: graphite. Dark only, so each tuple repeats its value.
const d = (v: string): [string, string] => [v, v];

export const consoleTheme = defineTheme({
  name: 'console',
  extends: neutralTheme,
  tokens: {
    '--color-background-body': d('oklch(17% 0.008 250)'),
    '--color-background-surface': d('oklch(21% 0.009 250)'),
    '--color-background-card': d('oklch(21% 0.009 250)'),
    '--color-background-popover': d('oklch(23% 0.009 250)'),
    '--color-background-muted': d('oklch(13.5% 0.007 250)'),
    '--color-text-primary': d('oklch(95% 0.005 250)'),
    '--color-text-secondary': d('oklch(71% 0.01 250)'),
    '--color-icon-primary': d('oklch(95% 0.005 250)'),
    '--color-icon-secondary': d('oklch(71% 0.01 250)'),
    '--color-border': d('oklch(31% 0.01 250)'),
    '--color-border-emphasized': d('oklch(42% 0.012 250)'),
    '--color-border-control': d('oklch(42% 0.012 250)'),
    '--color-accent': d('oklch(82% 0.15 80)'),
    '--color-on-accent': d('oklch(18% 0.04 75)'),
    '--color-accent-muted': d('oklch(29% 0.05 80)'),
    '--color-text-accent': d('oklch(82% 0.15 80)'),
    '--color-icon-accent': d('oklch(82% 0.15 80)'),
    '--color-overlay': d('oklch(10% 0.006 250 / 0.7)'),
    '--focus-outline-color': 'oklch(82% 0.15 80)',
    '--font-family-body': 'var(--font-host), ui-sans-serif, system-ui, sans-serif',
    '--font-family-heading': 'var(--font-host), ui-sans-serif, system-ui, sans-serif',
    '--font-family-code': 'var(--font-atkinson), ui-monospace, monospace',
    '--radius-element': '6px',
    '--radius-container': '10px',
    '--shadow-low': 'none',
    '--shadow-med': 'none',
  },
  // Neutral swaps in Figtree on touch screens; keep the Console faces there too.
  adaptations: {
    rules: [
      {
        when: {pointer: 'coarse'},
        value: {tokens: {
          '--font-family-body': 'var(--font-host), ui-sans-serif, system-ui, sans-serif',
          '--font-family-heading': 'var(--font-host), ui-sans-serif, system-ui, sans-serif',
        }},
      },
    ],
  },
  components: {
    button: {
      base: {fontWeight: '500', boxShadow: 'none'},
    },
  },
});
