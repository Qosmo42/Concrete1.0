export type DatePreset =
	| 'today'
	| 'yesterday'
	| 'last7Days'
	| 'last30Days'
	| 'thisMonth'
	| 'lastMonth'
	| 'thisYear'
	| 'lastYear'
	| 'custom';

/** Today as YYYY-MM-DD in a time zone, such as the workflow's. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
	// en-CA writes dates as YYYY-MM-DD.
	return new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).format(now);
}

function parse(day: string): Date {
	return new Date(`${day}T00:00:00Z`);
}

function format(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function addDays(day: string, days: number): string {
	const date = parse(day);
	date.setUTCDate(date.getUTCDate() + days);

	return format(date);
}

/**
 * The first and last day of a preset range, both included. "Last 7 days" and "Last 30 days" are the
 * days before today, so a scheduled run reads only finished days.
 */
export function presetRange(preset: Exclude<DatePreset, 'custom'>, today: string): { from: string; till: string } {
	const date = parse(today);
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth();

	switch (preset) {
		case 'today':
			return { from: today, till: today };
		case 'yesterday':
			return { from: addDays(today, -1), till: addDays(today, -1) };
		case 'last7Days':
			return { from: addDays(today, -7), till: addDays(today, -1) };
		case 'last30Days':
			return { from: addDays(today, -30), till: addDays(today, -1) };
		case 'thisMonth':
			return { from: format(new Date(Date.UTC(year, month, 1))), till: today };
		case 'lastMonth':
			return {
				from: format(new Date(Date.UTC(year, month - 1, 1))),
				till: format(new Date(Date.UTC(year, month, 0))),
			};
		case 'thisYear':
			return { from: `${year}-01-01`, till: today };
		case 'lastYear':
			return { from: `${year - 1}-01-01`, till: `${year - 1}-12-31` };
	}
}

/** A date or date-time from an expression or the date picker, as YYYY-MM-DD. */
export function toDay(value: unknown): string {
	const text = String(value ?? '').trim();
	const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
	if (!match) {
		throw new Error(`"${text}" is not a date. Use YYYY-MM-DD.`);
	}

	return match[1];
}
