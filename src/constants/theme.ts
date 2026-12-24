// Central theme tokens for Silk Road Kitchen.
// Screens and components read colors, spacing, radius, type sizes and touch
// target sizes from this file so light and dark themes stay consistent.

export type ThemeMode = 'light' | 'dark';

export type ThemeColors = {
  background: string;
  surface: string;
  border: string;
  primaryButton: string;
  primaryButtonText: string;
  accent: string;
  text: string;
  textMuted: string;
  success: string;
  danger: string;
  adras: string[];
  // Hero photo overlays and text sit on a dark scrim in both themes.
  heroTitle: string;
  heroSubtitle: string;
  heroScrimStrong: string;
  // Modal backdrop and shadows.
  scrim: string;
  shadow: string;
  // Status badge colors chosen for readable contrast in both themes.
  badgeConfirmedBackground: string;
  badgeConfirmedText: string;
  badgeCancelledBackground: string;
  badgeCancelledText: string;
};

export const lightColors: ThemeColors = {
  background: '#FAF6EE',
  surface: '#EAE0CE',
  border: '#D6C7B0',
  primaryButton: '#4E3929',
  primaryButtonText: '#FAF6EE',
  accent: '#4E3929',
  text: '#2E2219',
  textMuted: '#5C4A3A',
  success: '#2E7D32',
  danger: '#B3261E',
  adras: ['#FAF6EE', '#EAE0CE', '#C7B293', '#8E755A'],
  heroTitle: '#FFFFFF',
  heroSubtitle: '#F2EFEA',
  heroScrimStrong: 'rgba(17, 17, 19, 0.78)',
  scrim: 'rgba(17, 17, 19, 0.6)',
  shadow: '#000000',
  badgeConfirmedBackground: '#2E7D32',
  badgeConfirmedText: '#FFFFFF',
  badgeCancelledBackground: '#B3261E',
  badgeCancelledText: '#FFFFFF',
};

export const darkColors: ThemeColors = {
  background: '#111113',
  surface: '#1F2024',
  border: '#34363D',
  primaryButton: '#7B1E2E',
  primaryButtonText: '#F2EFEA',
  accent: '#D47886',
  text: '#F2EFEA',
  textMuted: '#A8A8B0',
  success: '#4CAF50',
  danger: '#EF5350',
  adras: ['#111113', '#2B2D33', '#5A5D66', '#7B1E2E', '#4A111B'],
  heroTitle: '#FFFFFF',
  heroSubtitle: '#F2EFEA',
  heroScrimStrong: 'rgba(17, 17, 19, 0.78)',
  scrim: 'rgba(17, 17, 19, 0.6)',
  shadow: '#000000',
  badgeConfirmedBackground: '#2E7D32',
  badgeConfirmedText: '#FFFFFF',
  badgeCancelledBackground: '#B3261E',
  badgeCancelledText: '#FFFFFF',
};

export const colorsByMode: Record<ThemeMode, ThemeColors> = {
  light: lightColors,
  dark: darkColors,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 28,
  pill: 999,
} as const;

export const typography = {
  body: 18,
  button: 20,
  heading: 28,
  largeHeading: 32,
  subheading: 22,
  meta: 16,
} as const;

export const touchTarget = 56;
