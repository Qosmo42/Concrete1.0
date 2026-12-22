import { el } from './ui.js';

export function checkinState(data, day) {
    if (data.checkin_dates.includes(day)) return ['checked', 'Check-in tersimpan'];
    if (day < data.start_date || day > data.end_date) return ['outside', 'Di luar periode program'];
    if (day > data.today) return ['upcoming', 'Belum tiba'];
    return day === data.today ? ['pending', 'Hari ini, belum check-in'] : ['missed', 'Terlewat'];
}

export function checkinLegend() {
    return el('ul', { class: 'calendar-legend', 'aria-label': 'Keterangan kalender' }, [
        ['checked', 'Check-in tersimpan'], ['missed', 'Terlewat, belum check-in'],
        ['today', 'Hari ini'], ['upcoming', 'Belum tiba / di luar periode'],
    ].map(([state, label]) => el('li', {}, el('span', { class: `calendar-marker calendar-marker--${state}`, 'aria-hidden': 'true' }), label)));
}
