export async function trackerRecords(api, path, signal) {
    const entries = [];
    let page = 1;
    while (page) {
        const result = await api.request(`${path}?page=${page}`, { signal });
        entries.push(...result.data.map(entry => ({ ...entry, source_page: page })));
        const next = Number(new URL(result.next_page_url ?? '', 'https://hai.invalid').searchParams.get('page'));
        page = Number.isSafeInteger(next) && next > page ? next : 0;
    }
    return entries;
}

export function filterTrackerRecords(entries, field, today, params) {
    const filter = ['7', '30', 'all', 'custom'].includes(params.get('filter')) ? params.get('filter') : '7';
    const start = new Date(`${today}T12:00:00Z`);
    start.setUTCDate(start.getUTCDate() - (filter === '30' ? 29 : 6));
    const from = filter === 'all' ? '' : filter === 'custom' ? params.get('from') ?? '' : start.toISOString().slice(0, 10);
    const to = filter === 'custom' ? params.get('to') ?? '' : today;
    return entries.filter(entry => (!from || entry[field] >= from) && (!to || entry[field] <= to))
        .sort((a, b) => b[field].localeCompare(a[field]) || (b.created_at ?? '').localeCompare(a.created_at ?? ''));
}

export function programDayLabel(day, start) {
    const offset = Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000) + 1;
    return `Day ${offset}`;
}
