import { AppSettings, CurrencyCode, LifeOSState, UserProfile } from '../types';

export const CURRENCY_META: Record<CurrencyCode, { symbol: string; locale: string }> = {
  INR: { symbol: '₹', locale: 'en-IN' },
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'de-DE' },
  GBP: { symbol: '£', locale: 'en-GB' },
};

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR', withSign = false): string {
  const { symbol, locale } = CURRENCY_META[currency] || CURRENCY_META.INR;
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(abs);
  if (amount < 0) return `-${symbol}${formatted}`;
  if (withSign && amount > 0) return `+${symbol}${formatted}`;
  return `${symbol}${formatted}`;
}

export const DEFAULT_PROFILE: UserProfile = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  role: '',
  bio: '',
  avatarUrl: '',
  location: '',
  userId: '',
};

export const DEFAULT_SETTINGS: AppSettings = {
  timezone: '(GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi',
  currency: 'INR',
  language: 'English (United States)',
  dateFormat: 'DD/MM/YYYY',
  startOfWeek: 'Monday',
  theme: 'light',
  notifications: {
    dailyDigest: true,
    taskReminders: true,
    habitStreaks: true,
    budgetAlerts: true,
    weeklySummary: true,
    quietStart: '22:00',
    quietEnd: '07:00',
  },
  integrations: {
    googleCalendar: false,
    github: false,
    plaid: false,
    notion: false,
    slack: false,
  },
  localEnclaveActive: true,
  twoFactorEnabled: false,
};

export const EMPTY_LIFEOS_STATE: LifeOSState = {
  isAuthenticated: false,
  authInitialTab: 'login',
  profile: DEFAULT_PROFILE,
  settings: DEFAULT_SETTINGS,
  events: [],
  tasks: [],
  projects: [],
  transactions: [],
  budgets: [],
  accounts: [],
  habits: [],
  goals: [],
  approvals: [],
  notifications: [],
  auditLogs: [],
};

export function createInitialLifeOSState(): LifeOSState {
  return {
    ...EMPTY_LIFEOS_STATE,
    profile: { ...DEFAULT_PROFILE },
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as AppSettings,
  };
}
