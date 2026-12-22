import { el, icon, button } from '../components/ui.js';
import { inputField } from '../components/forms.js';
import { number, date, remotePanel, hashLink, downloadButton } from '../components/data.js';
import { navigate } from '../routing/history.js';

const contentName = value => ({ story: 'Instagram Story', instagram_story: 'Instagram Story', reels: 'Instagram Reels', instagram_reels: 'Instagram Reels', tiktok: 'TikTok', instagram_reels_tiktok: 'Reels / TikTok (historis)' })[value] ?? value.replaceAll('_', ' ');

const chartColors = ['#b4532f', '#dca183', '#ecd3c0', '#8a3a20', '#a8a29e'];
const missionSorts = [['most_assigned', 'Terbanyak'], ['fewest_assigned', 'Tersedikit'],
    ['highest_completion', 'Penyelesaian Tertinggi'], ['lowest_completion', 'Penyelesaian Terendah'], ['most_overdue', 'Overdue Terbanyak']];
const percentOf = (value, total) => total ? Math.round(value / total * 100) : 0;
// One decimal place specifically for the content-type donut, so small slices don't all round to the same whole percent.
const percentOf1 = (value, total) => total ? Math.round(value / total * 1000) / 10 : 0;

// SVG donut (circumference 100, so a slice's dash length is its percentage). Percentages appear only on hover, in the centre and in the native tooltip.
const svgNode = (name, attributes) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
};
function donut(rows, label, centerLabel) {
    const sum = rows.reduce((total, row) => total + row.value, 0);
    const value = el('span', {}, number(sum));
    const caption = el('small', {}, centerLabel);
    const show = row => {
        value.textContent = row ? `${percentOf1(row.value, sum)}%` : number(sum);
        caption.textContent = row ? row.name : centerLabel;
    };
    const ring = svgNode('svg', { viewBox: '0 0 42 42', 'aria-hidden': 'true' });
    ring.append(svgNode('circle', { cx: 21, cy: 21, r: 15.9155, fill: 'none', stroke: '#f5f5f4', 'stroke-width': 6 }));
    let done = 0;
    rows.forEach((row, index) => {
        const length = sum ? row.value / sum * 100 : 0;
        const slice = svgNode('circle', { cx: 21, cy: 21, r: 15.9155, fill: 'none', stroke: chartColors[index % chartColors.length], 'stroke-width': 6,
            'stroke-dasharray': `${length} ${100 - length}`, 'stroke-dashoffset': 25 - done, 'data-slice': '' });
        // Hovered slice pops out along its own mid-angle.
        const angle = (done + length / 2) / 100 * 2 * Math.PI - Math.PI / 2;
        slice.style.setProperty('--dx', `${(Math.cos(angle) * 1.4).toFixed(2)}px`);
        slice.style.setProperty('--dy', `${(Math.sin(angle) * 1.4).toFixed(2)}px`);
        const tip = svgNode('title', {});
        tip.textContent = `${row.name}: ${percentOf1(row.value, sum)}% (${number(row.value)})`;
        slice.append(tip);
        slice.addEventListener('mouseenter', () => show(row));
        slice.addEventListener('mouseleave', () => show(null));
        ring.append(slice);
        done += length;
    });
    return el('div', { class: 'report-donut-wrap' },
        el('div', { class: 'report-donut', role: 'img', 'aria-label': `${label}: ${rows.map(row => `${row.name} ${number(row.value)} (${percentOf1(row.value, sum)}%)`).join(', ')}` }, ring,
            el('strong', {}, value, caption)),
        el('ul', { class: 'report-legend' }, rows.map((row, index) => el('li', {}, el('i', { style: `background:${chartColors[index % chartColors.length]}` }), el('span', {}, row.name),
            el('strong', {}, number(row.value)), el('small', {}, `${percentOf1(row.value, sum)}%`)))));
}
const emptyChart = () => el('p', { class: 'admin-scope' }, 'Belum ada data pada rentang ini.');

// A round step (1/2/5/10 x a power of ten) so the y-axis reads 0/5/10/15, not 0/2.33/4.67/7.
function niceStep(rough) {
    if (rough <= 0) return 1;
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    return ([1, 2, 5, 10].find(base => base * magnitude >= rough) ?? 10) * magnitude;
}

// The SVG's 400-unit viewBox stretches to fill whatever width its card ends up with, so a static
// font-size (in those same units) renders at a different real pixel size on every card width. This
// keeps axis text at a fixed ~11px by measuring the rendered width and rescaling the unit value to
// compensate, instead of leaving it to grow or shrink with the viewBox stretch.
function keepAxisTextSize(svg, signal) {
    const observer = new ResizeObserver(([entry]) => {
        const width = entry.contentRect.width;
        if (!width) return;
        svg.style.setProperty('--chart-axis-size', `${(11 / (width / 400)).toFixed(2)}px`);
    });
    observer.observe(svg);
    signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
}

// Bento columns are independent (no shared grid row), so Performa Misi's bottom only lines up with
// Status Submission's by measuring, not guessing: this ties its min-height to "whatever is left" in
// the left column after Track Check-in Harian, recomputed live whenever either one's size changes
// (filter period, data count, window resize). gap must match .reports-col's own gap.
function alignCardBottom(leftColumn, aboveCard, targetCard, gap, signal) {
    const recompute = () => {
        // A fixed height, not a floor: content shorter than this leaves blank space below (handled by
        // the inner list's flex:1 + align-content:start); content taller than this scrolls internally
        // (see toggleScrollHint) instead of pushing the card past Status Submission's bottom edge.
        targetCard.style.height = `${Math.max(0, leftColumn.offsetHeight - aboveCard.offsetHeight - gap)}px`;
    };
    const observer = new ResizeObserver(recompute);
    observer.observe(leftColumn);
    observer.observe(aboveCard);
    signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
}

// The native scrollbar is hidden (CSS), so this is the only sign the list scrolls: a small hint that
// only shows once the content actually overflows its fixed height.
function toggleScrollHint(list, hint, signal) {
    const check = () => { hint.hidden = list.scrollHeight <= list.clientHeight + 1; };
    const observer = new ResizeObserver(check);
    observer.observe(list);
    signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
}

// Same recipe as the member tracker's weight-chart (gradient area, grid, native <title> tooltips per point): gridlines run 0..axisMax, x spacing even across the period.
function checkinChart(days, members, step, dayLabel, signal) {
    const peak = Math.max(1, ...days.map(day => day.checkins));
    const axisStep = niceStep(peak / 3);
    const axisMax = axisStep * 3;
    const svg = svgNode('svg', { viewBox: '0 0 400 110', class: 'weight-chart reports-checkin-chart', role: 'img',
        'aria-label': 'Tren check-in harian. Arahkan kursor ke tiap titik untuk detail tanggal.' });
    const left = 34, right = 388, top = 8, floor = 78;
    const defs = svgNode('defs', {});
    const grad = svgNode('linearGradient', { id: 'hai-checkin-area', x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.append(svgNode('stop', { offset: '0%', 'stop-color': '#823b22', 'stop-opacity': 0.22 }), svgNode('stop', { offset: '100%', 'stop-color': '#ffd597', 'stop-opacity': 0 }));
    defs.append(grad);
    svg.append(defs);
    for (let index = 0; index < 4; index++) {
        const y = top + index * (floor - top) / 3;
        svg.append(svgNode('line', { x1: left, x2: right, y1: y, y2: y, class: 'chart-grid' }));
        const label = svgNode('text', { x: 0, y: y + 3 });
        label.textContent = number(axisMax - axisStep * index);
        svg.append(label);
    }
    const coords = days.map((day, index) => `${days.length === 1 ? (left + right) / 2 : left + index / (days.length - 1) * (right - left)},${floor - day.checkins / axisMax * (floor - top)}`);
    if (days.length > 1) {
        svg.append(svgNode('polygon', { points: `${left},${floor} ${coords.join(' ')} ${right},${floor}`, fill: 'url(#hai-checkin-area)' }));
        svg.append(svgNode('polyline', { points: coords.join(' ') }));
    }
    const radius = days.length > 45 ? 1 : days.length > 14 ? 1.3 : 1.6;
    days.forEach((day, index) => {
        const [x, y] = coords[index].split(',');
        const dot = svgNode('circle', { cx: x, cy: y, r: radius });
        const share = members ? Math.round(day.checkins / members * 100) : 0;
        const title = svgNode('title', {});
        title.textContent = `${date(day.date)}: ${number(day.checkins)} KOL check-in (${share}% dari total member)`;
        dot.append(title);
        svg.append(dot);
        if (index !== days.length - 1 && !(index % step === 0 && days.length - 1 - index >= step)) return;
        const tick = svgNode('text', { x, y: 102, 'text-anchor': index === 0 ? 'start' : index === days.length - 1 ? 'end' : 'middle' });
        tick.textContent = dayLabel(day.date);
        svg.append(tick);
    });
    keepAxisTextSize(svg, signal);
    return svg;
}

export function reportView(params) {
    return params.has('member') || params.get('view') === 'participation' ? 'participation' : 'analytics';
}

const WIB = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' });
const shiftDay = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const periodOptions = [['7', '7 hari terakhir'], ['30', '30 hari terakhir'], ['90', '90 hari terakhir'], ['month', 'Bulan ini'], ['custom', 'Rentang kustom']];
// The API knows 7/14/30/custom. 90 days and "this month" are sent as a custom window ending today (WIB), and read back the same way.
const periodWindow = (key, today) => key === 'month' ? [`${today.slice(0, 8)}01`, today] : [shiftDay(today, -89), today];
function activePeriod(params, today) {
    const range = params.get('range');
    if (range !== 'custom') return ['7', '14', '30'].includes(range) ? range : '7';
    const [from, to] = [params.get('from'), params.get('to')];
    return ['90', 'month'].find(key => { const [start, end] = periodWindow(key, today); return from === start && to === end; }) ?? 'custom';
}
const segment = (cls, value, total, label) => value ? el('i', { class: `report-seg report-seg--${cls}`, style: `width:${value / total * 100}%`, title: `${label}: ${number(value)} (${percentOf(value, total)}%)` }) : null;

export function reportAnalytics({ api, selected, signal, params }) {
    const today = WIB.format(new Date());
    const active = activePeriod(params, today);
    const range = ['7', '14', '30', 'custom'].includes(params.get('range')) ? params.get('range') : '7';
    const missionPage = Math.max(1, Number(params.get('mission_page')) || 1);
    const filters = new URLSearchParams({ range, ...(range === 'custom' ? { from: params.get('from') ?? '', to: params.get('to') ?? '' } : {}),
        ...(missionSorts.some(([key]) => key === params.get('mission_sort')) ? { mission_sort: params.get('mission_sort') } : {}),
        ...(missionPage > 1 ? { mission_page: String(missionPage) } : {}) });
    const base = `/admin/programs/${selected.id}/participation`;
    const activeOptions = active === '14' ? [['14', '14 hari terakhir'], ...periodOptions] : periodOptions;
    const from = inputField('from', 'Dari tanggal', { type: 'date', value: params.get('from') ?? shiftDay(today, -6), max: today });
    const to = inputField('to', 'Sampai tanggal', { type: 'date', value: params.get('to') ?? today, max: today });
    const validateRange = () => {
        to.input.min = from.input.value;
        to.input.setCustomValidity(Date.parse(to.input.value) - Date.parse(from.input.value) > 365 * 86400000 ? 'Rentang analytics maksimal 366 hari.' : '');
    };
    from.input.addEventListener('input', validateRange);
    to.input.addEventListener('input', validateRange);
    validateRange();
    const go = key => {
        const next = new URLSearchParams(params);
        next.delete('from');
        next.delete('to');
        if (['90', 'month'].includes(key)) {
            const [start, end] = periodWindow(key, today);
            next.set('range', 'custom');
            next.set('from', start);
            next.set('to', end);
        } else {
            next.set('range', key);
            if (key === 'custom') { next.set('from', from.input.value); next.set('to', to.input.value); }
        }
        navigate(`/admin/reports?${next}`);
    };
    // One combined trigger + popover: presets apply immediately (the SPA re-render closes the
    // <details> as a side effect), a custom range reveals the dates + Terapkan in place instead.
    const triggerLabel = el('span', { class: 'select-trigger-label' },
        active === 'custom' ? `${date(from.input.value)} – ${date(to.input.value)}` : activeOptions.find(([key]) => key === active)?.[1] ?? '7 hari terakhir');
    const trigger = el('summary', { class: 'reports-range-trigger select-trigger' }, icon('calendar'), triggerLabel, el('span', { class: 'select-trigger-chevron' }));
    const customPanel = el('div', { class: 'reports-range-custom', hidden: active !== 'custom' }, from.node, to.node,
        el('button', { type: 'submit', class: 'button button--secondary' }, 'Terapkan'));
    const options = el('div', { class: 'reports-range-options', role: 'radiogroup', 'aria-label': 'Periode analytics' },
        activeOptions.map(([key, label]) => {
            const option = el('button', { type: 'button', class: 'reports-range-option', role: 'radio', 'aria-checked': String(key === active) },
                key === active ? icon('check') : el('span', { class: 'reports-range-option-spacer' }), el('span', {}, label));
            option.addEventListener('click', () => {
                if (key === 'custom') {
                    customPanel.hidden = false;
                    options.querySelectorAll('[role="radio"]').forEach(radio => radio.setAttribute('aria-checked', String(radio === option)));
                    return;
                }
                go(key);
            });
            return option;
        }));
    const picker = el('details', { class: 'reports-range-picker' }, trigger, el('div', { class: 'reports-range-popover' }, options, customPanel));
    const exportControl = downloadButton(api, [icon('file-download'), 'Export CSV'], `/api${base}/export?only=analytics&${filters}`, 'hai-analytics-programs.csv', signal);
    exportControl.classList.add('reports-export');
    const form = el('form', { class: 'reports-period', onSubmit: event => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        go('custom');
    } }, picker, exportControl);
    const scope = el('p', { class: 'reports-range' });
    const toolbar = el('div', { class: 'reports-toolbar' },
        el('div', { class: 'reports-toolbar-text' }, scope),
        form);
    const missionSort = missionSorts.some(([key]) => key === params.get('mission_sort')) ? params.get('mission_sort') : 'most_assigned';
    const sorter = inputField('mission_sort', 'Urutkan misi', { value: missionSort, required: false, leadingIcon: 'filter', options: missionSorts });
    const missionGo = (changes) => {
        const next = new URLSearchParams(params);
        next.delete('mission_page');
        for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
        navigate(`/admin/reports?${next}`);
    };
    sorter.input.addEventListener('change', () => missionGo({ mission_sort: sorter.input.value }));
    // Card = header (title left, control right) + one muted subtitle line + body.
    const card = (title, control, subtitle, ...body) => el('section', { class: 'panel stack report-card' },
        el('div', { class: 'report-card-head' }, el('h2', {}, title), control), subtitle ? el('p', { class: 'admin-scope' }, subtitle) : null, body);
    const kpi = (label, value, sub) => el('div', { class: 'report-kpi' }, el('span', {}, label), el('strong', {}, value), el('small', {}, sub));
    const missionStates = [['approved', 'Selesai'], ['submitted', 'Menunggu review'], ['overdue', 'Overdue'], ['rejected', 'Ditolak']];
    const missionEmpty = () => el('div', { class: 'report-missions-empty' },
        el('strong', {}, 'Belum ada data misi'), el('p', {}, 'Tidak ada aktivitas misi pada periode atau filter yang dipilih.'));
    const missionCard = ({ data: rows, total, page }) => {
        const lastPage = Math.max(1, Math.ceil(total / 5));
        const pager = total > 5 ? el('nav', { class: 'report-missions-pager', 'aria-label': 'Halaman Performa Misi' },
            button('‹', () => missionGo({ mission_page: page > 1 ? String(page - 1) : '' }), 'secondary'),
            el('span', {}, `Halaman ${number(page)} dari ${number(lastPage)}`),
            button('›', () => missionGo({ mission_page: String(page + 1) }), 'secondary')) : null;
        if (pager) {
            pager.querySelectorAll('button')[0].disabled = page <= 1;
            pager.querySelectorAll('button')[1].disabled = page >= lastPage;
        }
        const hint = el('p', { class: 'report-missions-hint', hidden: true }, 'Geser ke bawah untuk melihat misi lainnya ↓');
        const list = rows.length ? el('ul', { class: 'report-missions' }, rows.map(row => {
            const rate = percentOf(row.approved, row.assigned);
            const state = { ...row, overdue: row.overdue ?? row.overdue_rejected ?? 0, rejected: row.rejected ?? 0 };
            const bar = el('span', { class: 'report-stack', role: 'img', 'aria-label': `${missionStates.map(([key, label]) => `${label} ${number(state[key])}`).join(', ')}, ${number(row.assigned)} assignment` },
                [...missionStates.map(([key, label]) => segment(key, state[key], row.assigned, label)), segment('pending', row.pending, row.assigned, 'Berjalan')]);
            const title = hashLink(row.title, '/admin/missions', { program: selected.id, mission: row.id });
            title.className = 'report-mission-link';
            title.title = row.title;
            return el('li', {},
                el('span', { class: 'report-badge', 'aria-hidden': 'true' }, icon('missions')),
                el('div', { class: 'report-mission-body' },
                    el('div', { class: 'report-mission-top' }, title, el('strong', {}, `${rate}%`)),
                    el('small', {}, `${number(row.assigned)} assignment · ${number(row.approved)} selesai`), bar,
                    el('ul', { class: 'report-chips', 'aria-label': 'Rincian status' }, missionStates.filter(([key]) => state[key]).map(([key, label]) =>
                        el('li', { class: `report-chip report-chip--${key}` }, el('i', { 'aria-hidden': 'true' }), `${number(state[key])} ${label}`)))));
        })) : missionEmpty();
        if (rows.length) toggleScrollHint(list, hint, signal);
        return card('Performa Misi', sorter.node, 'Hingga lima misi per halaman, menurut status assignment.', list, hint, pager);
    };
    const contentCard = types => {
        const view = el('div', { class: 'report-content-view', 'aria-live': 'polite' });
        const note = el('p', { class: 'admin-scope', 'aria-live': 'polite' });
        let onlyApproved = true;
        const buttons = [[true, 'Approved'], [false, 'Semua']].map(([value, text]) => {
            const button = el('button', { type: 'button', class: 'button button--secondary' }, text);
            button.addEventListener('click', () => { onlyApproved = value; draw(); });
            return [value, button];
        });
        function draw() {
            for (const [value, button] of buttons) button.setAttribute('aria-pressed', String(value === onlyApproved));
            note.textContent = onlyApproved ? 'Berdasarkan submission berstatus Approved.' : 'Berdasarkan seluruh assignment pada periode ini.';
            const rows = types.map(item => ({ name: contentName(item.type), value: onlyApproved ? item.approved : item.assignments })).filter(row => row.value > 0);
            view.replaceChildren(rows.length ? donut(rows, 'Distribusi jenis konten', 'Total Konten') : emptyChart());
        }
        draw();
        return el('section', { class: 'panel stack report-card report-card--content' }, el('div', { class: 'report-card-head' }, el('h2', {}, 'Distribusi Jenis Konten'),
            el('div', { class: 'report-toggle', role: 'group', 'aria-label': 'Sumber data' }, buttons.map(([, button]) => button))), note, view);
    };
    const statusCard = statuses => {
        const count = key => statuses.find(item => item.status === key)?.total ?? 0;
        const [approved, submitted, rejected, revision] = ['approved', 'submitted', 'rejected', 'revision'].map(count);
        const all = approved + submitted + rejected + revision;
        const subtitle = 'Status versi terakhir yang dikirim pada periode ini, satu kali per assignment.';
        if (!all) return card('Status Submission', null, subtitle, emptyChart());
        const decided = approved + rejected + revision;
        const review = hashLink(['Review sekarang ', el('span', { 'aria-hidden': 'true' }, '↗')], '/admin/submissions', { ...(selected ? { program: selected.id } : {}), status: 'submitted' });
        review.className = 'report-review-link';
        const stat = (key, label, value, sub, hint) => el('div', { class: `report-stat report-stat--${key}`, title: hint },
            el('span', { class: 'report-stat-label' }, el('i', { 'aria-hidden': 'true' }), label), el('strong', {}, value), el('small', {}, sub));
        return card('Status Submission', null, subtitle,
            el('div', { class: 'report-hero' },
                el('div', {}, el('span', { class: 'report-hero-label' }, 'Perlu Review'), el('strong', {}, number(submitted)),
                    el('small', {}, submitted ? 'submission menunggu keputusan' : 'Antrean kosong')), review),
            el('span', { class: 'report-stack report-stack--thick', role: 'img', 'aria-label': `Approved ${number(approved)}, menunggu review ${number(submitted)}, rejected ${number(rejected)}, revisi ${number(revision)}` },
                [['approved', approved, 'Approved'], ['submitted', submitted, 'Menunggu review'], ['rejected', rejected, 'Rejected'], ['revision', revision, 'Revisi']].map(([key, value, label]) => segment(key, value, all, label))),
            el('div', { class: 'report-stats' },
                stat('approved', 'Approved', number(approved), `dari ${number(decided)} diputuskan`, 'Diputuskan = Approved + Rejected + Revisi, tidak termasuk yang masih menunggu review'),
                stat('rejected', 'Rejected', number(rejected), revision ? `${number(revision)} diminta revisi` : 'tanpa revisi'),
                stat('rate', 'Approval Rate', decided ? `${percentOf(approved, decided)}%` : '—', 'Approved ÷ diputuskan', 'Approval rate = Approved ÷ (Approved + Rejected + Revisi)')));
    };
    const analytics = remotePanel(() => api.request(`${base}?only=analytics&${filters}`, { signal }), ({ data }) => {
        const summary = data.summary;
        const days = data.checkin_trend;
        const members = summary.total_members;
        const step = days.length <= 7 ? 1 : Math.ceil(days.length / 7);
        const dayLabel = value => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
        const trend = checkinChart(days, members, step, dayLabel, signal);
        const diff = summary.valid_checkins - (summary.previous_valid_checkins ?? 0);
        const base = summary.previous_valid_checkins;
        // shortcut: below this baseline a percentage swings wildly (2 -> 6 reads "+200%"); show the raw change instead
        const delta = base >= 5 ? Math.round(diff / base * 100) : null;
        const trendClass = !base || diff === 0 ? 'flat' : diff > 0 ? 'up' : 'down';
        const badge = el('span', { class: `report-delta report-delta--${trendClass}`, title: `Periode sebelumnya: ${number(summary.previous_valid_checkins)} check-in` },
            el('span', { 'aria-hidden': 'true' }, !base || diff === 0 ? '–' : diff > 0 ? '▲' : '▼'),
            !base ? 'Tanpa pembanding' : delta === null ? `${diff > 0 ? '+' : ''}${number(diff)} check-in` : `${delta > 0 ? '+' : ''}${number(delta)}%`);
        const average = days.length ? summary.valid_checkins / days.length : 0;
        const compliance = summary.checkin_compliance;
        scope.textContent = `${date(data.from)} – ${date(data.to)} · ${number(days.length)} hari · WIB`;
        const overview = el('section', { class: 'report-overview', 'aria-label': 'Ringkasan program' },
            kpi('Total Member', number(members), 'terdaftar di program'),
            kpi('Assignment Misi', number(summary.total_assignments), 'diberikan pada periode ini'),
            kpi('Penyelesaian Misi', summary.mission_completion_rate == null ? '—' : `${number(summary.mission_completion_rate)}%`, `${number(summary.approved_assignments)} dari ${number(summary.total_assignments)} disetujui`),
            kpi('Total Poin', number(summary.total_points_issued), 'Poin positif yang masuk pada periode ini'));
        const trendCard = card('Track Check-in Harian', null, `Jumlah KOL yang check-in per hari, dibanding ${number(days.length)} hari sebelumnya.`,
            el('div', { class: 'report-kpis' },
                el('div', { class: 'report-kpi' }, el('span', {}, 'Check-in valid'), el('strong', {}, number(summary.valid_checkins)), badge),
                kpi('Rata-rata harian', number(Math.round(average * 10) / 10), 'check-in per hari'),
                kpi('Compliance rate', compliance == null ? '—' : `${number(compliance)}%`, 'check-in ÷ hari program aktif')),
            trend,
            el('p', { class: 'report-footnote' }, 'Compliance = check-in valid ÷ jumlah hari program aktif seluruh member pada periode ini. Hari sebelum member bergabung atau setelah masa programnya selesai tidak dihitung.'));
        // Two independent column stacks (bento layout), not four cards in one shared grid: Performa Misi
        // sits right under Distribusi Jenis Konten on its own column's natural height, never waiting on
        // Track Check-in Harian in the other column. Its bottom edge is then measured against Status
        // Submission's (see alignCardBottom), not forced by a shared row or a guessed pixel value.
        const statusSection = statusCard(data.submission_statuses);
        const contentSection = contentCard(data.content_types);
        const missionSection = missionCard(data.mission_performance);
        const leftColumn = el('div', { class: 'reports-col' }, trendCard, statusSection);
        const rightColumn = el('div', { class: 'reports-col' }, contentSection, missionSection);
        alignCardBottom(leftColumn, contentSection, missionSection, 18, signal);
        return [overview, el('div', { class: 'reports-analytics-grid' }, leftColumn, rightColumn)];
    }, signal);
    return el('div', { class: 'reports-analytics stack' }, toolbar, analytics);
}
