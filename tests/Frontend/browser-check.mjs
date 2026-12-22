import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { memberRoutes, adminRoutes } from '../../resources/js/routing/routes.js';
import { phaseOneFixture, ids } from './phase1-fixture.mjs';

// Synthetic HTTP fixtures live only in this test process; no Laravel database or live API is used.
const out = path.resolve('storage/app/testing/fe-foundation');
mkdirSync(out, { recursive: true });
const manifest = JSON.parse(readFileSync('public/build/manifest.json', 'utf8'));
const fonts = JSON.parse(readFileSync('public/build/fonts-manifest.json', 'utf8'));
const visualOnly = process.argv.includes('--visual');
const sourceMode = visualOnly || process.argv.includes('--admin-scope');
const html = readFileSync('resources/views/welcome.blade.php', 'utf8')
    .replace(/@fonts\([^\n]+/, `<link rel="stylesheet" href="/build/${fonts.style.file}">`)
    .replace(/@vite\([^\n]+/, `<link rel="stylesheet" href="/build/${manifest['resources/css/app.css'].file}"><script type="module" src="${sourceMode ? '/__source/resources/js/app.js' : `/build/${manifest['resources/js/app.js'].file}`}"></script>`);
const fixtureUser = { id: '139b915c-9c40-4233-b09d-a127b8938fb1', name: 'Synthetic test account', role: 'member' };
let user = null, csrf = 0, loginFailure = 0, logoutFailure = false, unavailable = false;
const requests = [], errors = [], views = [];
const phase = phaseOneFixture();
const visualStage = process.argv[process.argv.indexOf('--visual') + 1];
const visualPage = process.argv.includes('--page') ? process.argv[process.argv.indexOf('--page') + 1] : null;
const mime = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://fixture.test');
    if (sourceMode && url.pathname.startsWith('/__source/resources/js/')) {
        const root = path.resolve('resources/js');
        const file = path.resolve(root, `.${url.pathname.slice('/__source/resources/js'.length)}`);
        if (!file.startsWith(root + path.sep) || !existsSync(file)) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', 'text/javascript');
        return res.end(readFileSync(file));
    }
    if (process.env.HAI_UI_AUDIT && url.pathname.startsWith('/__reference/')) {
        const name = decodeURIComponent(url.pathname.slice('/__reference/'.length));
        if (!readdirSync('design/reference').includes(name) || !/\.(webp|jpg)$/i.test(name)) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', name.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
        return res.end(readFileSync(path.join('design/reference', name)));
    }
    if (url.pathname.startsWith('/api/')) {
        requests.push(`${req.method} ${url.pathname.replace(/[a-f0-9]{8}-[a-f0-9-]{27}/g, '{public_id}')}`);
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        const reply = (status, data) => { res.statusCode = status; res.end(status === 204 || data === undefined ? undefined : JSON.stringify(data)); };
        if (url.pathname === '/api/csrf-cookie') {
            csrf++;
            res.setHeader('Set-Cookie', `XSRF-TOKEN=${encodeURIComponent(`fixture+${csrf}=`)}; Path=/; SameSite=Lax`);
            return reply(204);
        }
        if (url.pathname === '/api/me') return reply(unavailable ? 503 : user ? 200 : 401, { data: user });
        if (url.pathname === '/api/registration/context') return reply(200, { data: { program: null, start_date: null, end_date: null, policies: Object.fromEntries(phase.policies.filter(policy => ['program_terms', 'progress_data'].includes(policy.type)).map(policy => [policy.type, { version: policy.version, url: policy.url }])) } });
        if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-xsrf-token'] !== `fixture+${csrf}=`) { errors.push('CSRF header mismatch'); return reply(419); }
        if (url.pathname === '/api/login') {
            let body = '';
            for await (const chunk of req) body += chunk;
            if (loginFailure) {
                if (loginFailure === 429) res.setHeader('Retry-After', '1');
                return reply(loginFailure, { errors: { email: ['Synthetic validation failure.'] } });
            }
            user = { ...fixtureUser, role: JSON.parse(body).email.startsWith('ops') ? 'operational_admin' : 'member' };
            return reply(200, { data: user });
        }
        if (url.pathname === '/api/session' && req.method === 'DELETE') {
            if (logoutFailure) return reply(503);
            user = null; return reply(204);
        }
        if (req.method === 'GET' && /\/download$/.test(url.pathname)) {
            res.setHeader('Content-Type', 'image/png');
            return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXsAAAAASUVORK5CYII=', 'base64'));
        }
        if (req.method === 'GET' && /\/export$/.test(url.pathname)) {
            const csv = url.pathname.includes('/participation/');
            res.setHeader('Content-Type', csv ? 'text/csv' : 'application/json');
            return res.end(csv ? 'id,status\n' : '{}');
        }
        if (await phase.handle(req, url, reply)) return;
        errors.push('Unexpected API request');
        return reply(404);
    }
    if (url.pathname === '/' || /^\/(member|admin)\//.test(url.pathname) || /^\/activation\/?$/.test(url.pathname)) { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(/^\/activation\/?$/.test(url.pathname) ? readFileSync('public/activation/index.html', 'utf8') : html); }
    const file = path.resolve('public', `.${url.pathname}`);
    if (!file.startsWith(path.resolve('public') + path.sep) || !existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
    res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const chromePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((file) => file && existsSync(file));
assert.ok(chromePath, 'Chrome or Edge is required for the browser check.');
const profile = mkdtempSync(path.join(out, 'chrome-'));
const chrome = spawn(chromePath, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: 'ignore', windowsHide: true });
let ws;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const guard = setTimeout(() => { chrome.kill(); server.close(); process.exit(1); }, 90000);
try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await pause(100);
    const port = Number(readFileSync(portFile, 'utf8').split('\n')[0]);
    let version;
    for (let i = 0; i < 50 && !version; i++) {
        try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await pause(100); }
    }
    assert.ok(version, 'Chrome debug endpoint did not become available.');
    ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let nextId = 0;
    const pending = new Map();
    ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
        if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, (result) => result.error ? reject(new Error(result.error.message)) : resolve(result.result));
        ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const evaluate = async (expression) => {
        const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.text);
        return result.result.value;
    };
    const waitFor = async (expression) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await pause(30); }
        assert.fail(`Browser condition timed out: ${expression}; ${await evaluate('JSON.stringify({title:document.title,url:location.href,text:document.body.innerText.slice(0,600)})')}; last requests: ${requests.slice(-5).join(', ')}`);
    };
    const navigate = async (hash = '/login') => {
        await call('Page.navigate', { url: 'about:blank' });
        await call('Page.navigate', { url: `${origin}/#${hash}` });
        await waitFor('document.querySelector(".auth-form, .async-panel, .data-state") && !document.querySelector("[aria-busy=true]")');
        if (sourceMode && await evaluate('!!document.querySelector(".admin-shell")')) await evaluate(`document.head.append(Object.assign(document.createElement('style'), {textContent:${JSON.stringify(readFileSync('resources/css/admin.css', 'utf8'))}}))`);
    };
    const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const screenshot = async (name) => { const shot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); writeFileSync(path.join(out, `${name}.png`), Buffer.from(shot.data, 'base64')); };
    const fillSubmit = async (label, values) => {
        await waitFor(`[...document.querySelectorAll('form [type=submit]')].some(b=>b.textContent===${JSON.stringify(label)} && !b.disabled) && !document.querySelector('[aria-busy=true]')`);
        await evaluate(`(() => {
            const form = [...document.querySelectorAll('form')].find(f=>f.querySelector('[type=submit]')?.textContent===${JSON.stringify(label)});
            if (!form) throw new Error('Form not found');
            for (const [name,value] of Object.entries(${JSON.stringify(values)})) {const input=form.elements.namedItem(name); if(!input) throw new Error('Field not found'); if(input.type==='checkbox') input.checked=value; else input.value=value; input.dispatchEvent(new Event('input',{bubbles:true}));}
            form.requestSubmit();
        })()`);
    };
    const openDisclosure = (label) => evaluate(`(() => {const summary=[...document.querySelectorAll('.feature-disclosure > summary')].find(e=>(e.getAttribute('aria-label') || e.textContent)===${JSON.stringify(label)}); summary.parentElement.open=true;})()`);
    const viewport = (width) => call('Emulation.setDeviceMetricsOverride', { width, height: width < 768 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 768 });
    async function inspect(label, width) {
        await evaluate('document.fonts.ready');
        const checks = await evaluate(`(() => {
            const visible = [...document.querySelectorAll('a,button,input,select,textarea,summary')].filter(e => e.checkVisibility({visibilityProperty:true}) && !(e.closest('details:not([open])') && e.tagName !== 'SUMMARY'));
            return { overflow: document.documentElement.scrollWidth > innerWidth, unnamed: visible.filter(e => !(e.innerText || e.getAttribute('aria-label') || e.labels?.length)).length,
                crampedCheckboxes: visible.filter(e => e.type === 'checkbox' && e.labels[0]?.querySelector('span')?.getBoundingClientRect().width < e.labels[0].clientWidth / 2).length,
                small: visible.filter(e => {const r=(['checkbox', 'radio'].includes(e.type) ? e.labels[0] : e).getBoundingClientRect(); return r.height < 43 || r.width < 43;}).map(e=>e.tagName+':'+e.textContent),
                memberWidth: document.querySelector('.member-shell')?.getBoundingClientRect().width,
                headingCount: document.querySelectorAll('h1').length, fontLoaded: [...document.fonts].some(f=>f.family==='Plus Jakarta Sans' && f.weight==='500' && f.status==='loaded') };
        })()`);
        assert.equal(checks.overflow, false, `${label} overflow at ${width}`);
        assert.equal(checks.unnamed, 0, `${label} unnamed control`);
        assert.equal(checks.crampedCheckboxes, 0, `${label} checkbox squeezes consent text`);
        assert.deepEqual(checks.small, [], `${label} small target at ${width}`);
        assert.equal(checks.headingCount, 1);
        if (checks.memberWidth) assert.ok(checks.memberWidth <= (await evaluate('!!document.querySelector(".member-app")') && width >= 768 ? 1200 : 480));
        assert.ok(checks.fontLoaded, JSON.stringify(await evaluate('[...document.fonts].map(f=>({family:f.family,status:f.status,weight:f.weight}))')));
        views.push({ label, width, ...checks });
    }
    await call('Page.enable'); await call('Runtime.enable');
    if (process.argv.includes('--registration-days')) {
        user = { ...fixtureUser, role: 'member' };
        await viewport(390); await navigate('/member/home'); await waitFor('document.querySelector(".progress-panel")');
        assert.equal(await evaluate('document.querySelector(".day-ring strong").textContent'), '1.11%');
        await fillSubmit('Check-in hari ini', {});
        await waitFor('document.querySelector(".day-ring strong")?.textContent === "2.22%"');
        for (const width of [320, 360, 375, 390, 768, 1440]) {
            await viewport(width);
            for (const [day, count, expected] of [[1, 0, '0%'], [3, 3, '3.33%'], [90, 90, '100%'], [90, 89, '98.89%'], [null, 89, '98.89%']]) {
                const checkins = Array.from({ length: count }, (_, index) => {
                    const date = new Date('2026-11-01T12:00:00Z'); date.setUTCDate(date.getUTCDate() + index);
                    return date.toISOString().slice(0, 10);
                });
                const today = new Date('2026-11-01T12:00:00Z'); today.setUTCDate(today.getUTCDate() + (day ?? 91) - 1);
                phase.state.home = { day, today: today.toISOString().slice(0, 10), checkin_dates: checkins };
                await navigate('/member/home'); await waitFor('document.querySelector(".day-ring strong")');
                assert.equal(await evaluate('document.querySelector(".day-ring strong").textContent'), expected);
                assert.equal(await evaluate('document.querySelector(".progress-panel progress").value'), count);
                assert.equal(await evaluate('document.querySelector(".progress-panel progress").getAttribute("aria-label")'), `Kehadiran ${count} dari 90 hari`);
                const geometry = await evaluate(`(() => {
                    const rect = selector => { const element = document.querySelector(selector); if (!element) return null; const r = element.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}; };
                    return {card:rect('.progress-panel'),day:rect('.program-day strong'),total:rect('.program-day span'),ring:rect('.day-ring'),percentage:rect('.day-ring strong')};
                })()`);
                assert.ok(geometry.percentage.width <= geometry.ring.width - 20, 'Attendance fits inside the ring');
                if (day !== null) {
                    assert.ok(geometry.total.x >= geometry.day.right + 5, 'Day and duration have a visible gap');
                    assert.ok(geometry.total.right <= geometry.ring.x - 8, `Day and duration stay clear of percentage: ${JSON.stringify({width,day,geometry})}`);
                    assert.ok(geometry.total.y > geometry.day.y && geometry.total.bottom <= geometry.day.bottom, 'Duration aligns with Day baseline');
                }
                if (width === 390) {
                    assert.equal(geometry.card.height, 196);
                    assert.equal(geometry.ring.width, 112);
                    assert.equal(geometry.ring.y - geometry.card.y, 46);
                    assert.equal(geometry.card.right - geometry.ring.right, 24);
                    if (day !== null) assert.equal(geometry.day.y - geometry.card.y, 46);
                }
                await inspect(`attendance-${day}-${count}`, width);
                if (width === 390) await screenshot(`attendance-${day}-${count}-390`);
            }
        }
        assert.deepEqual(errors, []);
        writeFileSync(path.join(out, 'attendance-report.json'), JSON.stringify({ result: 'PASS', fixtureOnly: true, views, consoleErrors: errors }, null, 2));
        console.log(`Attendance browser PASS: ${views.length} responsive/state checks, check-in refresh, accessible progress, 90/90 and 89/90.`);
    } else if (process.argv.includes('--admin-scope')) {
        user = { ...fixtureUser, role: 'operational_admin' };
        phase.state.multiplePrograms = true;
        const scopedOut = path.resolve('storage/app/testing/admin-operational');
        mkdirSync(scopedOut, { recursive: true });
        const ready = () => waitFor('document.querySelector(".async-panel") && !document.querySelector("[aria-busy=true]")');
        const reload = async () => {
            const previous = await evaluate('performance.timeOrigin');
            await call('Page.reload');
            await waitFor(`performance.timeOrigin !== ${previous} && document.querySelector('.async-panel') && !document.querySelector('[aria-busy=true]')`);
        };
        const snapshot = async (name) => {
            const shot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
            writeFileSync(path.join(scopedOut, `${name}.png`), Buffer.from(shot.data, 'base64'));
            writeFileSync(path.join(scopedOut, `${name}.html`), await evaluate('document.documentElement.outerHTML'));
        };
        for (const [name, route] of [['dashboard', '/admin/dashboard'], ['members', '/admin/members'], ['detail', `/admin/members?member=${ids.membership}`]]) {
            for (const width of [320, 390, 768, 1024, 1440]) {
                await viewport(width); await navigate(route); await ready(); await inspect(name, width);
                assert.equal(await evaluate('/redeem|voucher|penukaran hadiah|Enrollment akun Member existing|Master program|Seluruh akun KOL|Buat enrollment|Aktifkan enrollment|Approve enrollment/i.test(document.querySelector("main").textContent)'), false);
                if (name === 'dashboard' || name === 'members' || name === 'detail') assert.equal(await evaluate('document.querySelector(".program-switcher")'), null, 'Program control hidden even with multiple programs');
                if (name === 'dashboard') assert.equal(await evaluate('document.querySelectorAll(".trend-bar").length'), 7);
                if (name === 'members') {
                    assert.deepEqual(await evaluate('[...document.querySelectorAll("th")].map(e=>e.textContent)'), ['No', 'KOL', 'Periode', 'Hari Program', 'Persentase Check-in', 'Misi', 'Status', 'Detail']);
                    assert.equal(await evaluate('document.querySelectorAll(".unavailable-value").length'), 2, 'Missing API metrics stay unavailable');
                }
                if (name === 'detail') assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Detail KOL');
                if ([390, 1440].includes(width)) await snapshot(`${name}-${width}`);
            }
        }
        await navigate('/admin/members'); await ready();
        const filter = (value) => evaluate(`document.querySelector('[name=kol_query]').value=${JSON.stringify(value)}; document.querySelector('[name=kol_query]').dispatchEvent(new Event('input',{bubbles:true}))`);
        await filter('missing KOL');
        assert.equal(await evaluate('[...document.querySelectorAll("tbody tr")].filter(e=>!e.hidden).length'), 0);
        await filter('  SYNTHETIC  ');
        assert.equal(await evaluate('[...document.querySelectorAll("tbody tr")].filter(e=>!e.hidden).length'), 1);
        await click('[data-status-chip=suspended]'); await ready();
        assert.equal(await evaluate('document.querySelector("tbody tr").hidden'), true);
        await click('[data-status-chip=active]'); await ready();
        assert.equal(await evaluate('document.querySelector("tbody tr").hidden'), false);
        await reload();
        assert.equal(await evaluate('document.querySelector("[name=kol_status]").value'), 'active');
        await click('td a'); await ready();
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Detail KOL');
        await evaluate('window.confirm=()=>false');
        await fillSubmit('Simpan status kerja sama', { status: 'suspended', reason: 'Synthetic incomplete missions' });
        assert.equal(phase.membership.status, 'active', 'Cancelled confirmation does not mutate status');
        await evaluate('window.confirm=()=>true');
        phase.state.failTransition = 409;
        await fillSubmit('Simpan status kerja sama', { status: 'completed', reason: 'Synthetic completed collaboration' });
        await waitFor('document.querySelector(".form-feedback")');
        assert.equal(phase.membership.status, 'active');
        assert.equal(await evaluate('document.querySelector("[name=reason]").value'), 'Synthetic completed collaboration');
        phase.state.failTransition = 0;
        await fillSubmit('Simpan status kerja sama', { status: 'suspended', reason: 'Synthetic incomplete missions' }); await ready();
        assert.equal(phase.membership.status, 'suspended');
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'KOL Management');
        assert.equal(await evaluate('document.querySelector("[name=kol_query]").value'), '  SYNTHETIC  ', 'Detail return retains filters');
        await filter(''); await click('[data-status-chip=""]');
        phase.state.adminPagination = true;
        await navigate('/admin/members'); await ready();
        await click('.kol-pagination a'); await ready();
        assert.equal(await evaluate('document.querySelector("tbody td").textContent'), '26');
        await click('td a'); await ready();
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Detail KOL');
        await reload();
        assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Detail KOL');
        assert.ok(await evaluate(`document.querySelector("main").textContent.includes(${JSON.stringify(phase.membership.user.name)})`));
        phase.state.emptyAdminMembers = true;
        await navigate('/admin/members'); await ready();
        assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'), 0);
        await inspect('members-empty', 1440);
        await navigate(`/admin/members?member=${ids.membership}`); await ready();
        assert.ok(await evaluate('document.body.textContent.includes("Detail KOL tidak ditemukan")'));
        phase.state.emptyAdminMembers = false; phase.state.failAdminMembers = 503;
        await navigate('/admin/members'); await ready();
        assert.ok(await evaluate('document.body.textContent.includes("Data belum dapat dimuat")'));
        phase.state.failAdminMembers = 0;
        await click('.data-state button'); await ready();
        await evaluate('document.querySelector("[name=kol_query]").focus()');
        const focus = await evaluate('getComputedStyle(document.activeElement).outlineStyle');
        assert.notEqual(focus, 'none');
        await viewport(390); await navigate('/admin/members'); await ready();
        await click('.admin-menu summary');
        await evaluate('document.querySelector(".admin-menu summary").focus()');
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        assert.equal(await evaluate('document.querySelector(".admin-menu").open'), false);
        assert.deepEqual(errors, []);
        assert.equal(requests.some(r=>/POST \/api\/admin\/program-members$|\/invitations$|\/activation$|\/approval$|\/redeem|\/voucher/.test(r)), false);
        writeFileSync(path.join(scopedOut, 'report.json'), JSON.stringify({ result: 'PASS', fixtureOnly: true, views, requests, consoleErrors: errors }, null, 2));
        console.log(`Admin scope PASS: ${views.length} responsive checks; filters, detail, pagination, status confirmation/error/suspended, empty/error/retry, focus and menu Escape. HTTP fixtures only; no backend tests or live writes.`);
    } else if (visualOnly) {
        assert.ok(['before', 'after'].includes(visualStage));
        const visualOut = path.resolve('storage/app/testing/figcraft-refinement', visualStage);
        mkdirSync(visualOut, { recursive: true });
        const pages = [
            ['login', '/login', null], ['registration', '/register', null], ['home', '/member/home', 'member'],
            ['tracker', '/member/tracker?tab=activities', 'member'], ['weight', '/member/tracker', 'member'], ['photo', '/member/tracker?tab=photos', 'member'],
            ['missions', '/member/missions', 'member'], ['mission-detail', `/member/missions?assignment=${ids.assignment}`, 'member'],
            ['rewards', '/member/rewards', 'member'], ['profile', '/member/profile', 'member'], ['profile-edit', '/member/profile/edit', 'member'],
            ['dashboard', '/admin/dashboard', 'operational_admin'], ['members', '/admin/members', 'operational_admin'],
            ['admin-missions', '/admin/missions', 'operational_admin'], ['review', `/admin/submissions?assignment=${ids.assignment}`, 'operational_admin'],
            ['reports', '/admin/reports', 'operational_admin'], ['points', `/admin/points?member=${ids.membership}`, 'operational_admin'],
            ...(visualStage === 'after' ? [
                ['ledger','/member/rewards?view=ledger','member'],
                ['mission-editor','/admin/missions','operational_admin','Edit master misi'],
                ['review-decision',`/admin/submissions?assignment=${ids.assignment}`,'operational_admin'],
                ['mission-revision',`/member/missions?assignment=${ids.assignment}`,'member'],
            ] : []),
        ].filter(([name, , role]) => (!visualPage || name === visualPage) && (!process.argv.includes('--member') || role !== 'operational_admin'));
        assert.ok(pages.length, 'Unknown visual page');
        for (const [name, route, role, disclosure] of pages) {
            user = role ? { ...fixtureUser, role } : null;
            if (['review-decision','mission-revision'].includes(name)) {
                phase.assignment.status = name === 'review-decision' ? 'submitted' : 'revision';
                phase.assignment.submissions = [{id:ids.submission,version:1,content_url:'https://example.test/evidence',status:phase.assignment.status,submitted_at:'2026-12-02T08:00:00+07:00',assets:[],reviews:name === 'mission-revision' ? [{decision:'revision',comment:'Synthetic revision note',reviewed_at:'2026-12-02T09:00:00+07:00'}] : []}];
            }
            const widths = name === 'profile-edit' ? [360, 390, 768] : visualStage === 'before' ? role === 'operational_admin' ? [390,768,1440] : [375,390,1440] : role === 'operational_admin' ? [375,390,768,1024,1280,1440] : [360,375,390,768,1024,1440,1920];
            for (const width of widths) {
                await call('Emulation.setDeviceMetricsOverride', { width, height: width === 375 ? 812 : width < 768 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 768 });
                await navigate(route);
                await waitFor('!document.querySelector("[aria-busy=true]")');
                if (name === 'mission-editor') { await click('a[href*="editor="]'); await waitFor('document.querySelector(".mission-editor")'); }
                else if (disclosure) { await openDisclosure(disclosure); await waitFor('document.querySelector(".mission-editor")'); }
                await inspect(name, width);
                if (name === 'profile-edit' && width === 390) {
                    assert.equal(await evaluate('document.querySelector("input[name=gender]:checked")?.value'), 'male');
                    assert.equal(await evaluate('document.querySelector("[name=initial_weight_kg], [name=initial_height_cm]")'), null);
                    await click('input[name=gender][value=female]');
                    await evaluate('for (const [name,value] of Object.entries({name:"Updated test account",phone:"081234567890"})) { const input=document.querySelector(`[name=${name}]`); input.value=value; input.dispatchEvent(new Event("input",{bubbles:true})); } document.querySelector(".profile-subpage form").requestSubmit()');
                    assert.equal(await evaluate('document.querySelector(".profile-subpage form").getAttribute("aria-busy")'), 'true');
                    await waitFor('document.querySelector("input[name=gender]:checked")?.value === "female" && !document.querySelector("[aria-busy=true]")');
                    assert.equal(await evaluate('document.querySelector(".flow-toast")?.textContent.includes("Perubahan tersimpan")'), true);
                    await navigate(route);
                    assert.equal(await evaluate('document.querySelector("input[name=gender]:checked")?.value'), 'female');
                    assert.equal(await evaluate('document.querySelector("input[name=name]").value'), 'Updated test account');
                    assert.equal(await evaluate('document.querySelector("input[name=phone]").value'), '081234567890');
                    await navigate('/member/profile/social');
                    await evaluate('for (const [name,value] of Object.entries({instagram_handle:"updated_ig",tiktok_handle:"updated_tt"})) { const input=document.querySelector(`[name=${name}]`); input.value=value; input.dispatchEvent(new Event("input",{bubbles:true})); } document.querySelector(".profile-subpage form").requestSubmit()');
                    await waitFor('document.querySelector(".flow-toast")?.textContent.includes("Perubahan tersimpan") && !document.querySelector("[aria-busy=true]")');
                    await navigate('/member/profile/social');
                    assert.equal(await evaluate('document.querySelector("input[name=instagram_handle]").value'), 'updated_ig');
                    assert.equal(await evaluate('document.querySelector("input[name=tiktok_handle]").value'), 'updated_tt');
                    await navigate(route);
                }
                if (visualStage === 'after') {
                    const geometry = await evaluate(`(() => {const rect = selector => {const r=document.querySelector(selector)?.getBoundingClientRect();return r ? {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom} : null;};return {viewportHeight:innerHeight,nav:rect('.member-nav'),bar:rect('.mission-submit-bar'),cta:rect('.mission-submit-bar button'),form:rect('.auth-form'),hero:rect('.progress-panel'),sidebar:rect('.admin-sidebar'),main:rect('main')};})()`);
                    if (geometry.nav) assert.ok(Math.abs(geometry.nav.height - 76) <= 1,'FigCraft bottom nav height');
                    if (geometry.bar) { assert.ok(geometry.cta.bottom <= geometry.viewportHeight,'Submit clears viewport bottom'); assert.ok(geometry.bar.width <= (width >= 768 ? 1200 : 480),'Submit stays inside Member shell'); }
                    if (name === 'login' && width === 390) { assert.ok(Math.abs(geometry.form.y - 336) <= 1,'Login form matches frame y336'); assert.equal(geometry.form.width,358); }
                    if (name === 'home' && width === 390) { assert.equal(geometry.hero.y,84); assert.equal(geometry.hero.height,196); }
                    if (role === 'operational_admin' && width === 1440) { assert.equal(geometry.sidebar.width,264); assert.equal(geometry.main.x,264); }
                    if (role === 'member') {
                        const layout = await evaluate(`(() => {
                            const visible = e => !!e && e.checkVisibility({visibilityProperty:true});
                            const overlaps = (a,b) => {if(!visible(a)||!visible(b))return false;const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return x.left<y.right-1&&x.right>y.left+1&&x.top<y.bottom-1&&x.bottom>y.top+1;};
                            return {bottomNav:visible(document.querySelector('.member-nav')),sidebar:visible(document.querySelector('.member-sidebar')),latestOverlap:overlaps(document.querySelector('.latest-weight-value'),document.querySelector('.tracker-create--weights')),activityOverlap:[...document.querySelectorAll('.tracker-entry--activities')].some(e=>overlaps(e.querySelector('.entry-heading'),e.querySelector('.entry-value'))),tabCount:document.querySelector('.tracker-tabs')?.children.length};
                        })()`);
                        assert.equal(layout.bottomNav, true, 'Member bottom navigation stays visible on every viewport');
                        assert.equal(layout.sidebar, false, 'Member uses bottom navigation on every viewport');
                        assert.equal(layout.latestOverlap, false, 'Latest measurement clears Add control');
                        assert.equal(layout.activityOverlap, false, 'Activity metadata clears duration');
                        if (layout.tabCount) assert.equal(layout.tabCount, 3);
                        if (layout.bottomNav) {
                            await evaluate('scrollTo(0,document.documentElement.scrollHeight)');
                            assert.ok(await evaluate(`document.querySelector(${name === 'profile-edit' ? '"main .feature-form"' : '"main > :last-child"'}).getBoundingClientRect().bottom <= document.querySelector(".member-nav").getBoundingClientRect().top + 1`), 'Last Member content clears bottom navigation');
                            await evaluate('scrollTo(0,0)');
                        }
                    }
                }
                const metrics = await evaluate(`(() => { const shell=document.querySelector('.member-shell'), nav=document.querySelector('.member-nav'), main=document.querySelector('main'); return {shellWidth:shell?.offsetWidth, navHeight:nav?.offsetHeight, contentHeight:main?.scrollHeight, cards:[...document.querySelectorAll('main .panel')].slice(0,8).map(e=>({width:e.offsetWidth,height:e.offsetHeight}))}; })()`);
                const shot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
                writeFileSync(path.join(visualOut, `${name}-${width}.png`), Buffer.from(shot.data, 'base64'));
                const { cssContentSize } = await call('Page.getLayoutMetrics');
                const full = await call('Page.captureScreenshot', { format:'png', captureBeyondViewport:true, clip:{x:0,y:0,width,height:cssContentSize.height,scale:1} });
                writeFileSync(path.join(visualOut, `${name}-${width}-full.png`), Buffer.from(full.data, 'base64'));
                writeFileSync(path.join(visualOut, `${name}-${width}.json`), JSON.stringify({fixtureOnly:true,route,width,...metrics}, null,2));
            }
            if (name === 'members') {
                await navigate('/admin/members?kol_status=active');
                await click('td a');
                await waitFor('document.querySelector("[name=status]")');
                await evaluate('window.confirm=()=>true');
                await fillSubmit('Simpan status kerja sama', { status: 'suspended', reason: 'Synthetic incomplete missions' });
                await waitFor('document.querySelector("h1")?.textContent === "KOL Management"');
                assert.equal(await evaluate('location.search'), '?kol_status=active');
            }
            phase.assignment.status = 'to_do'; phase.assignment.submissions = [];
        }
        assert.deepEqual(errors, []);
        console.log(`Visual browser PASS: ${views.length} checks. Screenshots: ${visualOut}. Synthetic API fixtures; visual matching requires screenshot review.`);
    }
    if (!visualOnly && !process.argv.includes('--admin-scope') && !process.argv.includes('--registration-days')) {
    if (process.env.HAI_UI_AUDIT) {
        const stage = process.env.HAI_UI_AUDIT;
        assert.ok(['before', 'after'].includes(stage));
        const auditOut = path.resolve('storage/app/testing/member-refinement', stage);
        mkdirSync(auditOut, { recursive: true });
        const capture = async name => {
            const { data } = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
            writeFileSync(path.join(auditOut, `${name}.png`), Buffer.from(data, 'base64'));
        };
        if (stage === 'before') {
            await viewport(390);
            const external = await call('Page.navigate', { url: 'https://member.kimayareserve.com/login' });
            await pause(2500);
            await capture('kimaya-mobile');
            writeFileSync(path.join(auditOut, 'kimaya.json'), JSON.stringify({ navigationError: external.errorText ?? null, ...await evaluate('({url:location.href,title:document.title,text:document.body.innerText.slice(0,1800)})') }, null, 2));
            const images = readdirSync('design/reference').filter(name => /\.(webp|jpg)$/i.test(name));
            await call('Page.navigate', { url: origin });
            await waitFor('document.body');
            await call('Emulation.setDeviceMetricsOverride', { width: 1800, height: 1300, deviceScaleFactor: 1, mobile: false });
            for (let offset = 0; offset < images.length; offset += 4) {
                await evaluate(`document.body.innerHTML=${JSON.stringify(`<div style="display:flex;gap:12px;padding:12px;background:#eee">${images.slice(offset, offset + 4).map(name => `<figure style="margin:0;width:432px"><p>${name}</p><img style="width:100%;height:1200px;object-fit:contain;object-position:top" src="/__reference/${encodeURIComponent(name)}"></figure>`).join('')}</div>`)}`);
                await waitFor('[...document.images].every(i=>i.complete && i.naturalWidth>0)');
                await capture(`references-${offset / 4}`);
            }
        }
        const matrix = [];
        user = { ...fixtureUser, role: 'member' };
        const routes = ['/member/home', '/member/tracker', '/member/tracker?tab=activities', '/member/tracker?tab=photos', '/member/tracker?tab=checkins', '/member/missions', `/member/missions?assignment=${ids.assignment}`, '/member/rewards', '/member/profile'];
        for (const [width, height] of [[375,812], [390,844], [1440,900]]) {
            await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
            for (const [index, route] of routes.entries()) {
                await navigate(route);
                await waitFor('!document.querySelector("[aria-busy=true]")');
                await evaluate('scrollTo(0,0)');
                await inspect(`refinement-${index}`, width);
                await capture(`${width}-${index}-top`);
                await evaluate('scrollTo(0,document.documentElement.scrollHeight)'); await pause(40);
                const geometry = await evaluate(`(() => { const nav=document.querySelector('.member-nav').getBoundingClientRect(), shell=document.querySelector('.member-shell').getBoundingClientRect(); const last=document.querySelector('main').getBoundingClientRect(); return {navBottom:nav.bottom,navTop:nav.top,navLeft:nav.left,navRight:nav.right,shellLeft:shell.left,shellRight:shell.right,contentBottom:last.bottom};})()`);
                assert.ok(Math.abs(geometry.navBottom - height) <= 1, 'Bottom navigation remains reachable');
                assert.ok(geometry.navLeft >= geometry.shellLeft && geometry.navRight <= geometry.shellRight, 'Navigation stays in shell');
                if (stage === 'after') assert.ok(geometry.contentBottom <= geometry.navTop + 1, `Last content stays above navigation: ${JSON.stringify({route,width,...geometry})}`);
                await capture(`${width}-${index}-bottom`);
                matrix.push({ route, width, height, ...geometry });
            }
        }
        await viewport(390);
        await navigate('/member/tracker');
        await openDisclosure('Tambah berat badan');
        await evaluate('document.querySelector("[name=weight_kg]").focus(); document.querySelector("[name=weight_kg]").scrollIntoView({block:"center"})');
        await capture('390-tracker-form');
        await call('Emulation.setDeviceMetricsOverride', { width:390, height:480, deviceScaleFactor:1, mobile:true });
        await evaluate('document.querySelector("[name=weight_kg]").scrollIntoView({block:"center"})');
        assert.ok(await evaluate('document.activeElement.getBoundingClientRect().bottom <= document.querySelector(".member-nav").getBoundingClientRect().top'), 'Focused input clears navigation at keyboard-like height');
        await capture('390-keyboard-height');
        await viewport(390); await navigate('/member/home');
        for (const route of memberRoutes) {
            await click(`.member-nav a[href^="#${route.path}"]`);
            await waitFor(`document.querySelector('h1')?.textContent===${JSON.stringify(route.title)} && !document.querySelector('[aria-busy=true]')`);
            assert.equal(await evaluate('document.querySelectorAll(".member-nav [aria-current=page]").length'), 1);
        }
        writeFileSync(path.join(auditOut, 'matrix.json'), JSON.stringify(matrix, null, 2));
        user = null;
    }
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: out });
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await viewport(390); await navigate();
    await evaluate('document.fonts.ready');
    await waitFor('[...document.fonts].some(f=>f.family==="Plus Jakarta Sans" && f.weight==="500" && f.status==="loaded")');
    await screenshot('login-390');
    await click('.button--text');
    assert.equal(await evaluate('document.querySelector("#password").type'), 'text');
    assert.equal(await evaluate('document.querySelector(".password-toggle use").getAttribute("href")'), '/images/hai-icons.svg#eye-off');
    await click('.button--text');
    assert.equal(await evaluate('document.querySelector("#password").type'), 'password');
    assert.equal(await evaluate('document.querySelector(".password-toggle use").getAttribute("href")'), '/images/hai-icons.svg#eye');
    await click('.forgot-password');
    assert.equal(await evaluate('document.querySelector(".auth-dialog").open'), true);
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await waitFor('!document.querySelector(".auth-dialog").open');
    assert.equal(await evaluate('document.activeElement.classList.contains("forgot-password")'), true);
    await evaluate('document.querySelector(".skip-link").focus()');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.equal(await evaluate('document.activeElement.id'), 'main-content');
    for (const width of [320,360,390,430,768,1280,1440]) { await viewport(width); await inspect('login', width); }
    await viewport(390);
    await evaluate('document.querySelector("#email").value="member@example.test"; document.querySelector("#password").value="Synthetic123!"');
    loginFailure = 422;
    await click('[type=submit]');
    await waitFor('document.querySelector("#email").getAttribute("aria-invalid")==="true"');
    assert.equal(await evaluate('document.activeElement.id'), 'email');
    assert.equal(await evaluate('document.querySelector("#password").value'), 'Synthetic123!');
    loginFailure = 429;
    await click('[type=submit]');
    await waitFor('document.querySelector(".form-feedback").textContent.includes("Terlalu banyak")');
    loginFailure = 0;
    await waitFor('!document.querySelector("[type=submit]").disabled');
    await click('[type=submit]');
    await waitFor('document.querySelector(".member-nav")');
    for (const route of memberRoutes) { await click(`a[href="#${route.path}"]`); await waitFor(`document.querySelector('h1').textContent===${JSON.stringify(route.title)}`); }
    for (const width of [320,360,390,430,768,1280,1440]) { await viewport(width); await inspect('member', width); }
    await screenshot('member-1440');
    await viewport(390); await screenshot('member-390');
    await viewport(320); await evaluate('document.documentElement.style.fontSize="200%"'); await inspect('member-text-200-percent', 320);
    await evaluate('document.documentElement.style.fontSize=""');
    await evaluate('location.hash="/admin/dashboard"');
    await waitFor('document.title.startsWith("Akses tidak tersedia")');
    await click('main > a');
    await waitFor('document.querySelector(".member-nav")');
    await evaluate('location.hash="/member/profile"'); await waitFor('document.querySelector(".profile-logout button")');
    await click('.profile-logout button');
    await waitFor('document.querySelector(".auth-form")');
    await evaluate('document.querySelector("#email").value="ops@example.test"; document.querySelector("#password").value="Synthetic123!"');
    await click('[type=submit]');
    await waitFor('document.querySelector(".admin-sidebar")');
    for (const route of adminRoutes) { await click(`a[href="#${route.path}"]`); await waitFor(`document.querySelector('h1').textContent===${JSON.stringify(route.title)}`); }
    for (const width of [320,360,390,430,768,1280,1440]) {
        await viewport(width); await pause(60); await inspect('admin', width);
        if (width < 1280) { await click('summary'); await inspect('admin-menu-open', width); await evaluate('document.querySelector("summary").focus()'); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); assert.equal(await evaluate('document.querySelector("details").open'), false); }
    }
    await screenshot('admin-1440');
    await evaluate('document.querySelector(".admin-nav a").focus()');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate('document.querySelector("details").open'), true);
    await viewport(390); await pause(60); await click('summary'); await screenshot('admin-390');
    await viewport(320); await evaluate('document.documentElement.style.fontSize="200%"'); await inspect('admin-text-200-percent', 320);
    await evaluate('document.documentElement.style.fontSize=""');
    await evaluate('location.hash="/member/home"');
    await waitFor('document.title.startsWith("Akses tidak tersedia")');
    await navigate('/admin/dashboard');
    await waitFor('document.querySelector(".admin-sidebar")');
    logoutFailure = true;
    await click('.admin-account button'); await waitFor('document.querySelector(".logout-feedback")');
    assert.equal(await evaluate('document.querySelector(".admin-account button").disabled'), false);
    logoutFailure = false;
    await click('.admin-account button'); await waitFor('document.querySelector(".auth-form")');
    await navigate('/admin/dashboard');
    await waitFor('location.hash==="#/login" && document.querySelector(".auth-form")');
    unavailable = true;
    await navigate(); await waitFor('document.title.startsWith("Sesi belum dapat dimuat")');
    unavailable = false;
    await click('.data-state button'); await waitFor('document.querySelector(".auth-form")');
    unavailable = true; await navigate();
    await waitFor('document.title.startsWith("Sesi belum dapat dimuat")');
    await click('.state-actions .button--secondary'); await waitFor('document.querySelector(".auth-form")');
    unavailable = false;
    await evaluate('location.hash="/missing"'); await waitFor('document.title.startsWith("Halaman tidak ditemukan")');
    await click('main > a'); await waitFor('document.querySelector(".auth-form")');
    await viewport(320); await evaluate('document.documentElement.style.fontSize="200%"'); await inspect('login-text-200-percent', 320);
    await evaluate('document.documentElement.style.fontSize=""');

    // Phase 1 actions exercise production UI modules with isolated, contract-shaped HTTP fixtures.
    user = { ...fixtureUser, role: 'member' };
    await navigate('/member/home'); await waitFor('document.querySelector(".progress-panel")');
    await fillSubmit('Check-in hari ini', {}); await waitFor('document.body.textContent.includes("Check-in hari ini sudah tersimpan")');
    await waitFor('document.querySelector(".checkin-reward")?.textContent==="+10 Poin"');
    assert.ok(phase.checked);
    await screenshot('phase1-home-390');
    await evaluate('window.confirm=()=>true');
    await evaluate('location.hash="/member/tracker"'); await waitFor('document.querySelector(".weight-chart")');
    await openDisclosure('Tambah berat badan'); await waitFor('document.querySelector("[name=weight_kg]")');
    phase.state.failWeight = 422;
    await fillSubmit('Simpan catatan', { measured_on: '2026-12-02', weight_kg: '62.25' });
    await waitFor('document.querySelector("[name=weight_kg]").getAttribute("aria-invalid")==="true"');
    assert.equal(await evaluate('document.activeElement.name'), 'weight_kg');
    assert.equal(await evaluate('document.querySelector("[name=weight_kg]").value'), '62.25');
    phase.state.failWeight = 0;
    await fillSubmit('Simpan catatan', { measured_on: '2026-12-02', weight_kg: '62.25' });
    await waitFor('document.body.textContent.includes("62,25 kg")');
    await openDisclosure('Kelola catatan'); await pause(50);
    await openDisclosure('Koreksi catatan'); await waitFor('document.querySelector("[name=weight_kg]")');
    await fillSubmit('Simpan koreksi', { measured_on: '2026-12-02', weight_kg: '62.5' });
    await waitFor('document.body.textContent.includes("62,5 kg")');
    await openDisclosure('Kelola catatan'); await pause(50);
    await fillSubmit('Hapus catatan', {}); await waitFor('!document.body.textContent.includes("62,5 kg")');
    await evaluate('location.hash="/member/tracker?tab=activities"'); await waitFor('document.body.textContent.includes("Tambah aktivitas")');
    await click('.activity-choices button'); await waitFor('document.querySelector("[name=activity_type]")');
    assert.equal(await evaluate('document.querySelector("[name=activity_type]").value'),'walking');
    assert.equal(await evaluate('document.querySelectorAll(".checkin-calendar .calendar-checked").length'),2);
    await fillSubmit('Simpan catatan', { activity_date: '2026-12-02', activity_type: 'walking', duration_minutes: '20', notes: 'Synthetic note' });
    await waitFor('document.body.textContent.includes("20 menit")');
    await evaluate('location.hash="/member/tracker?tab=photos"'); await waitFor('document.body.textContent.includes("Tambah foto privat")');
    await click('.photo-choices button:last-child'); await waitFor('document.querySelector("[name=photo]")');
    assert.equal(await evaluate('document.querySelector("[name=angle]").value'),'side');
    await evaluate(`(() => {const files=new DataTransfer(); files.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXsAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],'fixture.png',{type:'image/png'})); document.querySelector('[name=photo]').files=files.files;})()`);
    await fillSubmit('Simpan catatan', { captured_on: '2026-12-02', angle: 'front' }); await waitFor('document.querySelector(".tracker-entry--photos")');
    await openDisclosure('Kelola catatan'); await waitFor('document.body.textContent.includes("Lihat foto depan")');
    await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Lihat foto depan").click()'); await waitFor('document.querySelector(".private-image")?.complete && document.querySelector(".private-image")?.naturalWidth>0');
    await inspect('phase1-photo-preview', 390);
    await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Sembunyikan gambar").click()'); assert.equal(await evaluate('document.querySelector(".private-image")'), null);
    phase.state.pagination = true;
    await evaluate('location.hash="/member/missions"'); await waitFor('document.body.textContent.includes("Berikutnya")');
    await click('.mission-filters a[href*="status=approved"]'); await waitFor('document.body.textContent.includes("Tidak ada misi dengan status ini")');
    assert.equal(await evaluate('document.querySelectorAll(".mission-card").length'),0);
    await click('.mission-filters a:first-child'); await waitFor('document.querySelector(".mission-card")');
    await evaluate('[...document.querySelectorAll("a")].find(a=>a.textContent==="Berikutnya").click()'); await waitFor('document.body.textContent.includes("Belum ada data") && document.body.textContent.includes("Sebelumnya")'); assert.equal(phase.state.lastMissionPage, '2');
    await evaluate('[...document.querySelectorAll("a")].find(a=>a.textContent==="Sebelumnya").click()'); await waitFor('document.body.textContent.includes("Lihat brief dan bukti")');
    phase.state.pagination = false;
    await evaluate('location.hash="/member/missions?assignment=' + ids.assignment + '"'); await waitFor('document.querySelector("[name=content_url]")');
    await fillSubmit('Kirim submission', { content_url: 'https://example.test/evidence' }); await waitFor('document.body.textContent.includes("Versi 1")');
    await evaluate('location.hash="/member/rewards"'); await waitFor('document.querySelector(".leaderboard-podium") && !document.querySelector("[aria-busy=true]")');
    await click('.wallet-card a'); await waitFor('document.querySelector(".ledger-entry")');
    assert.ok(await evaluate('document.querySelector(".ledger-entry").textContent.includes("Daily check-in")'));
    await click('main a[href^="#/member/rewards"]'); await waitFor('document.querySelector(".leaderboard-podium")');
    assert.equal(await evaluate('document.querySelectorAll(".leaderboard-tabs").length'), 0);
    for (const width of [320,390,768,1440]) { await viewport(width); await inspect('phase1-wallet', width); }
    await screenshot('phase1-wallet-1440');
    await viewport(390); await evaluate('location.hash="/member/profile"'); await waitFor('document.querySelector(".profile-hero")');
    await openDisclosure('Edit profil'); await waitFor('document.querySelector("[name=display_name]")');
    await fillSubmit('Simpan profil', { name: 'Synthetic edited account', display_name: 'Synthetic public name', instagram_handle: 'synthetic', tiktok_handle: '' });
    await waitFor('document.querySelector(".profile-hero h2")?.textContent==="Synthetic edited account"');
    await openDisclosure('Agreement');
    await fillSubmit('Terima agreement', { accepted: true }); await waitFor('!document.body.textContent.includes("Terima agreement")');
    await openDisclosure('Hak data pribadi');
    await fillSubmit('Ajukan permintaan', { type: 'export' }); await waitFor('document.querySelector(".profile-hero") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Hak data pribadi'); await waitFor('document.body.textContent.includes("Unduh data pribadi")');
    phase.policies.find(p=>p.type==='progress_data').accepted = false;
    await evaluate('location.hash="/member/tracker"'); await waitFor('document.body.textContent.includes("Persetujuan data")');
    assert.equal(await evaluate('document.querySelector(".weight-chart")'), null);
    await fillSubmit('Simpan persetujuan', { accepted: true }); await waitFor('document.querySelector(".weight-chart")');
    phase.state.failMemberHome = 403;
    await evaluate('location.hash="/member/home"'); await waitFor('document.body.textContent.includes("Akses atau persetujuan diperlukan")');
    phase.state.failMemberHome = 503;
    await click('.data-state button'); await waitFor('document.body.textContent.includes("Data belum dapat dimuat")');
    phase.state.failMemberHome = 0;
    await click('.data-state button'); await waitFor('document.querySelector(".progress-panel")');
    assert.equal(await evaluate('document.querySelector(".program-switcher")'), null, 'Single Member program needs no redundant selector');
    await evaluate('location.hash="/member/profile"'); await waitFor('document.querySelector(".profile-hero") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Privasi & persetujuan'); await waitFor('document.querySelector(".policy-row")');
    await evaluate(`(() => {const panel=[...document.querySelectorAll('.policy-row')].find(s=>s.querySelector('h3')?.textContent==='Pemrosesan tracker pribadi'); panel.querySelector('form').requestSubmit();})()`);
    await waitFor('document.querySelector(".profile-hero") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Privasi & persetujuan'); await waitFor('document.body.textContent.includes("Simpan persetujuan")');
    assert.equal(phase.policies.find(p=>p.type==='progress_data').accepted, false);
    await openDisclosure('Hak data pribadi');
    await fillSubmit('Ajukan permintaan', { type: 'delete_tracker' }); await waitFor('document.querySelector(".profile-hero") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Hak data pribadi'); await waitFor('document.body.textContent.includes("Pending")');
    await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Unduh data pribadi").click()'); await waitFor('!document.querySelector("[aria-busy=true]")');
    phase.policies.find(p=>p.type==='progress_data').accepted = true;

    for (const blocked of ['suspended', 'rejected', 'invited']) {
        phase.membership.status = blocked;
        const before = requests.length;
        for (const route of memberRoutes.filter(route => route.path !== '/member/profile')) {
            await navigate(route.path);
            await waitFor('document.body.textContent.includes("Akses program belum tersedia") && !document.querySelector("[aria-busy=true]")');
            assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0);
        }
        assert.equal(requests.slice(before).some(request => /\/member\/programs\/\{public_id\}\//.test(request)), false);
        await navigate('/member/profile'); await waitFor('document.querySelector(".profile-hero") && !document.querySelector("[aria-busy=true]")');
        assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0);
    }
    phase.membership.status = 'active';

    user = { ...fixtureUser, role: 'operational_admin' };
    await navigate('/admin/submissions'); await waitFor('document.body.textContent.includes("Review bukti")');
    await evaluate('window.confirm=()=>true');
    await click('a[href*="assignment="]'); await waitFor('document.querySelector("[name=decision]")');
    await fillSubmit('Simpan keputusan', { decision: 'revision', comment: 'Synthetic revision request' }); await waitFor('document.body.textContent.includes("Synthetic revision request")');
    assert.equal(phase.assignment.status, 'revision');
    user = { ...fixtureUser, role: 'member' };
    await navigate('/member/missions?assignment=' + ids.assignment); await waitFor('document.querySelector("[name=content_url]")');
    await fillSubmit('Kirim revisi', { content_url: 'https://example.test/evidence' }); await waitFor('document.body.textContent.includes("Versi 2")');
    user = { ...fixtureUser, role: 'operational_admin' };
    await navigate('/admin/submissions?assignment=' + ids.assignment); await waitFor('document.querySelector("[name=decision]")');
    await evaluate('window.confirm=()=>true');
    await fillSubmit('Simpan keputusan', { decision: 'approved', comment: 'Synthetic approved evidence' }); await waitFor('document.body.textContent.includes("Synthetic approved evidence")');
    assert.equal(phase.assignment.status, 'approved');
    await screenshot('phase1-review-390');
    await evaluate('location.hash="/admin/missions"'); await waitFor('document.body.textContent.includes("Buat master misi") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Buat master misi'); await waitFor('document.querySelector("[name=brief]")');
    await fillSubmit('Buat misi', { title: 'Synthetic created mission', type: 'weekly_reflection', brief: 'Synthetic brief', deadline_at: '2027-01-01T17:00:00+07:00', status: 'published', mode: 'none' });
    await waitFor('!document.querySelector("[aria-busy=true]") && document.body.textContent.includes("Synthetic mission")');
    await openDisclosure('Edit master misi'); await pause(50);
    await openDisclosure('Assign KOL'); await waitFor('document.querySelector("[name=program_member_id]")');
    await fillSubmit('Assign misi', { program_member_id: ids.membership, due_at: '2027-01-01T17:00:00+07:00' }); await waitFor('document.body.textContent.includes("Perubahan tersimpan")');
    await evaluate('location.hash="/admin/members"'); await waitFor('document.querySelector("[name=kol_query]") && !document.querySelector("[aria-busy=true]")');
    await evaluate('document.querySelector("[name=kol_query]").value="does not exist"; document.querySelector("[name=kol_query]").dispatchEvent(new Event("input",{bubbles:true}))');
    assert.equal(await evaluate('[...document.querySelectorAll("tbody tr")].filter(row=>!row.hidden).length'),0);
    await evaluate('document.querySelector("[name=kol_query]").value=""; document.querySelector("[name=kol_query]").dispatchEvent(new Event("input",{bubbles:true}))');
    assert.equal(await evaluate('[...document.querySelectorAll("tbody tr")].filter(row=>!row.hidden).length'),1);
    assert.equal(await evaluate('document.body.textContent.includes("Buat akun inactive") || document.body.textContent.includes("Undang KOL")'), false);
    assert.equal(await evaluate('document.body.textContent.includes("Enrollment akun Member existing")'), false);
    await click('td a'); await waitFor('document.querySelector("h1").textContent==="Detail KOL"');
    await waitFor('document.querySelector("[name=status]")');
    await evaluate('location.hash="/admin/points?member=' + ids.membership + '"'); await waitFor('document.body.textContent.includes("Wallet dan ledger") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Adjustment non-ranking'); await waitFor('document.querySelector("[name=points_delta]")');
    await fillSubmit('Simpan adjustment', { points_delta: '5', reason: 'Synthetic goodwill' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    await openDisclosure('Adjustment non-ranking'); await waitFor('document.querySelector("[name=points_delta]")');
    phase.state.failAdjustment = true;
    await fillSubmit('Simpan adjustment', { points_delta: '6', reason: 'Synthetic retry goodwill' }); await waitFor('document.querySelector(".form-feedback")');
    await fillSubmit('Simpan adjustment', { points_delta: '6', reason: 'Synthetic retry goodwill' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    assert.equal(phase.state.adjustmentKeys.at(-1), phase.state.adjustmentKeys.at(-2));
    await openDisclosure('Pembalikan kredit'); await waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent==="Balikkan kredit sumber")');
    await fillSubmit('Balikkan kredit sumber', { reason: 'Synthetic source reversal' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    await openDisclosure('Buat versi aturan'); await waitFor('document.querySelector("[name=points]")');
    await fillSubmit('Terbitkan versi aturan', { event_type: 'daily_checkin', points: '10', ranking_eligible: true, reason: 'Synthetic rule update' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    await openDisclosure('Versi aturan baru'); await waitFor('document.querySelector("[name=points]")');
    await fillSubmit('Terbitkan versi aturan', { event_type: 'daily_checkin', points: '10', ranking_eligible: true, reason: 'Synthetic next rule version' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    await openDisclosure('Retire aturan'); await waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent==="Retire versi aturan")');
    await fillSubmit('Retire versi aturan', { reason: 'Synthetic retire policy' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    await evaluate('location.hash="/admin/missions"'); await waitFor('document.body.textContent.includes("Edit master misi") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Edit master misi'); await waitFor('document.querySelector("[name=title]")');
    await fillSubmit('Simpan perubahan misi', { title: 'Synthetic edited mission', type: 'instagram_story', brief: 'Synthetic brief', deadline_at: '2027-01-01T17:00:00+07:00', status: 'published', mode: 'link' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    phase.membership.status = 'invited';
    await evaluate('location.hash="/admin/members"'); await waitFor('document.querySelector("[name=kol_query]") && !document.querySelector("[aria-busy=true]")');
    await click('td a'); await waitFor('document.body.textContent.includes("Koreksi akun")');
    await openDisclosure('Koreksi akun'); await waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent==="Simpan koreksi akun")');
    await fillSubmit('Simpan koreksi akun', { name: 'Synthetic corrected account', phone: '', reason: 'Synthetic account correction' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    await waitFor('document.body.textContent.includes("Edit periode sebelum joined")');
    await openDisclosure('Edit periode sebelum joined'); await waitFor('document.querySelector("[name=start_date]")');
    await fillSubmit('Simpan periode', { start_date: '2026-11-01', end_date: '2027-01-29', reason: 'Synthetic period correction' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    await waitFor('document.body.textContent.includes("Unggah agreement")');
    await openDisclosure('Unggah agreement'); await waitFor('document.querySelector("[name=document]")');
    await evaluate(`(() => {const files=new DataTransfer();files.items.add(new File(['%PDF-1.4 fixture'],'fixture.pdf',{type:'application/pdf'}));document.querySelector('[name=document]').files=files.files;})()`);
    await fillSubmit('Unggah agreement', { document_version: 'v2', reason: 'Synthetic new agreement version' }); await waitFor('document.body.textContent.includes("Perubahan tersimpan")');
    phase.membership.status = 'active';
    await evaluate('window.dispatchEvent(new Event("hai:refresh"))'); await waitFor('document.querySelector("[name=status]") && !document.querySelector("[aria-busy=true]")');
    await fillSubmit('Simpan status kerja sama', { status: 'suspended', reason: 'Synthetic suspension' }); await waitFor('!document.querySelector("[aria-busy=true]")');
    assert.equal(phase.membership.status, 'suspended');
    await evaluate('location.hash="/admin/submissions?assignment=' + ids.assignment + '"'); await waitFor('document.body.textContent.includes("Batalkan assignment") && !document.querySelector("[aria-busy=true]")');
    await openDisclosure('Batalkan assignment'); await waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent==="Batalkan assignment")');
    await fillSubmit('Batalkan assignment', { reason: 'Synthetic disqualification' }); await waitFor('!document.querySelector("[aria-busy=true]")'); assert.equal(phase.assignment.status, 'cancelled');
    for (const route of ['/admin/members','/admin/reports','/admin/submissions','/admin/points']) {
        await evaluate('location.hash=' + JSON.stringify(route)); await waitFor('document.querySelector(".async-panel") && !document.querySelector("[aria-busy=true]")');
        for (const width of [320,390,768,1440]) { await viewport(width); await inspect('phase1-' + route.split('/').at(-1), width); }
    }
    await screenshot('phase1-admin-points-1440');
    await evaluate('location.hash="/admin/reports"'); await waitFor('document.body.textContent.includes("Ekspor CSV partisipasi") && !document.querySelector("[aria-busy=true]")');
    await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Ekspor CSV partisipasi").click()');
    await waitFor('document.querySelector(".form-feedback") || [...document.querySelectorAll("button")].find(b=>b.textContent==="Ekspor CSV partisipasi")?.disabled===false');
    user = null;
    await call('Page.navigate', { url: 'about:blank' });
    await call('Page.navigate', { url: `${origin}/activation#invitation_token=${'a'.repeat(64)}` });
    await waitFor('document.querySelector("[name=password_confirmation]")');
    assert.equal(await evaluate('location.hash'), '');
    assert.equal(await evaluate('sessionStorage.length+localStorage.length'), 0);
    await viewport(390); await inspect('phase1-activation', 390);
    await fillSubmit('Aktifkan akun', { name: 'Synthetic activated account', password: 'SyntheticPassword123', password_confirmation: 'SyntheticPassword123', 'consents.program_terms': true, ['agreements.' + ids.agreement]: true });
    await waitFor('document.querySelector(".auth-form")'); assert.ok(phase.activated);
    assert.deepEqual(errors, []);
    writeFileSync(path.join(out, 'browser-report.json'), JSON.stringify({ result: 'PASS', fixtureOnly: true, views, requests, consoleErrors: errors }, null, 2));
    console.log(`Browser PASS: ${views.length} responsive/state checks; login, validation, rate limit, role guards, reload, logout, retry, keyboard, 200% text. Test fixtures only.`);
    }
} finally {
    clearTimeout(guard);
    ws?.close();
    chrome.kill();
    await new Promise((resolve) => server.close(resolve));
}
