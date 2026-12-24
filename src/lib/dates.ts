export const TEST_DATE = new Date(2027, 0, 6, 21, 0, 0); // Wed Jan 6, 2027, 9:00 PM ET (local)

export function countdown(now = new Date()) {
  const ms = TEST_DATE.getTime() - now.getTime();
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms % 86_400_000) / 3_600_000);
  return { ms, days, hours, past: ms < 0 };
}

export const KVILLE_DATES = [
  { date: '2027-01-01', label: 'Tent registration opens', detail: 'Register your tent group (up to 12). Confirm exact window with the Line Monitors.' },
  { date: '2027-01-05', label: 'Duke at Syracuse', detail: 'Last game in scope for the trivia test.' },
  { date: '2027-01-06', label: 'Tenting Test — 9:00 PM', detail: 'Trivia on the 2026–27 team only: players, staff, preseason & games through Jan 5.' },
  { date: '2027-01-10', label: 'Black Tenting begins', detail: 'Strictest tenting period; tent order based on test results.' },
  { date: '2027-01-19', label: 'Blue Tenting begins', detail: 'Reduced occupancy requirements vs. Black.' },
  { date: '2027-01-28', label: 'White Tenting begins', detail: 'Lightest tenting period.' },
  { date: '2027-01-29', label: 'Personal Checks (P-Checks)', detail: 'Jan 29–30 — every member must check in when called.' },
  { date: '2027-02-13', label: 'UNC at Cameron 🏀', detail: 'Duke vs. North Carolina — the reason we\'re all out here.' },
];
