import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const run = path.resolve('storage/app/testing/registration-e2e', randomBytes(16).toString('hex'));
for (const folder of ['', 'views', 'cache', 'storage/logs', 'storage/framework/sessions', 'storage/framework/cache/data']) mkdirSync(path.join(run, folder), { recursive: true });
writeFileSync(path.join(run, 'database.sqlite'), '');
writeFileSync(path.join(run, 'isolation.marker'), path.basename(run));
const listener = createServer();
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
assert.ok(port >= 49152, 'E2E requires an ephemeral loopback port.');
const origin = `http://127.0.0.1:${port}`;
const populated = process.argv.includes('--populated');
assert.ok(!populated || !process.argv.includes('--no-program'), 'Populated E2E requires an active program.');
const env = { ...process.env, APP_ENV: 'testing', HAI_E2E_RUN: run, HAI_E2E_ORIGIN: origin, PAO_DISABLE: 'true', HAI_E2E_NO_PROGRAM: process.argv.includes('--no-program') ? '1' : '0', ...(populated ? { HAI_DEMO_PASSWORD: 'SyntheticPassword123' } : {}) };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function processResult(command, args, options = {}) {
    const child = spawn(command, args, { env, windowsHide: true, ...options });
    let output = '', error = '';
    child.stdout?.on('data', data => { output += data; });
    child.stderr?.on('data', data => { error += data; });
    const code = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve); });
    return { code, output, error };
}
const prepared = await processResult('php', ['tests/Browser/prepare.php', ...(populated ? ['--populated'] : [])]);
assert.equal(prepared.code, 0, prepared.error);
const setup = JSON.parse(prepared.output);
assert.equal(setup.isolated, true);
const server = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', 'public', 'tests/Browser/router.php'], { env, windowsHide: true });
let serverLog = '';
server.stderr.on('data', data => { serverLog += data; });
const chromePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(file => file && existsSync(file));
assert.ok(chromePath, 'Chrome or Edge is required.');
const chrome = spawn(chromePath, ['--headless=new', `--user-data-dir=${run}/chrome`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: 'ignore', windowsHide: true });
let ws, registrationUrl;
const requests = [], errors = [], views = [], steps = [], mutationHeaders = [];
const guard = setTimeout(() => { chrome.kill(); server.kill(); process.exit(1); }, 900000);
try {
    const portFile = path.join(run, 'chrome/DevToolsActivePort');
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await pause(100);
    assert.ok(existsSync(portFile), 'Chrome DevTools did not start.');
    const debugPort = Number(readFileSync(portFile, 'utf8').split('\n')[0]);
    const version = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
    ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let next = 0;
    const pending = new Map();
    ws.onmessage = event => {
        const message = JSON.parse(event.data);
        if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
        if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
        if (message.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }, message.sessionId);
        if (message.method === 'Network.requestWillBeSent') {
            const request = message.params.request;
            const url = new URL(request.url);
            if (url.origin === origin && url.pathname.startsWith('/api/')) {
                const route = url.pathname.replace(/[a-f0-9]{8}-[a-f0-9-]{27}/g, '{public_id}');
                requests.push(`${request.method} ${route}`);
                if (!['GET', 'HEAD'].includes(request.method)) mutationHeaders.push({ route, csrf: Object.keys(request.headers).some(name => name.toLowerCase() === 'x-xsrf-token') });
            }
        }
    };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, message => message.error ? reject(new Error(message.error.message)) : resolve(message.result));
        ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
    const evaluate = async expression => {
        const result = await call('Runtime.evaluate', { expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true });
        assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.text);
        return result.result.value;
    };
    const waitFor = async expression => {
        for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await pause(50); }
        assert.fail(`E2E condition timed out: ${expression}; ${await evaluate('document.body.innerText.slice(0,1000)')}`);
    };
    const navigate = async hash => {
        await call('Page.navigate', { url: `${origin}/#${hash}` });
        await waitFor('document.querySelector("main") && !document.querySelector("[aria-busy=true]")');
    };
    const clickText = async text => {
        await waitFor(`[...document.querySelectorAll('button,a,summary')].some(e=>e.textContent===${JSON.stringify(text)})`);
        return evaluate(`[...document.querySelectorAll('button,a,summary')].find(e=>e.textContent===${JSON.stringify(text)}).click()`);
    };
    const open = async label => {
        const match = `[...document.querySelectorAll('summary')].find(e=>e.textContent===${JSON.stringify(label)} || e.getAttribute('aria-label')===${JSON.stringify(label)})`;
        await waitFor(`!!(${match})`);
        await evaluate(`(${match}).parentElement.open=true`); await pause(100);
    };
    const fill = async (label, values, twice = false, approve = true) => {
        await waitFor(`[...document.querySelectorAll('form [type=submit]')].some(b=>b.textContent===${JSON.stringify(label)} && !b.disabled)`);
        await evaluate(`(() => {const form=[...document.querySelectorAll('form')].find(f=>f.querySelector('[type=submit]')?.textContent===${JSON.stringify(label)});
            for(const [name,value] of Object.entries(${JSON.stringify(values)})){const input=form.elements.namedItem(name); if(!input)throw new Error('Missing field '+name);if(input.type==='checkbox')input.checked=value;else input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}
            form.requestSubmit();${twice ? 'form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));' : ''}})()`);
        if (label === 'Buat Akun' && approve && await evaluate('!!document.querySelector(".auth-dialog[open]")')) {
            await clickText('Setujui ketentuan program');
            await clickText('Setujui data progres & buat akun');
        }
    };
    const shot = async name => { const image = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); writeFileSync(path.join(run, `${name}.png`), Buffer.from(image.data, 'base64')); };
    const inspect = async width => {
        await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
        await evaluate('document.fonts.ready');
        const result = await evaluate(`(() => {const controls=[...document.querySelectorAll('button,a,input,select,textarea')].filter(e=>e.checkVisibility({visibilityProperty:true}));return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,unnamed:controls.filter(e=>!(e.innerText||e.getAttribute('aria-label')||e.labels?.length)).length,small:controls.filter(e=>{const r=(e.type==='checkbox'?e.labels[0]:e).getBoundingClientRect();return r.height<43||r.width<43}).map(e=>e.tagName),heading:document.querySelectorAll('h1').length,font:[...document.fonts].some(f=>f.family==='Plus Jakarta Sans'&&f.status==='loaded')}})()`);
        assert.equal(result.overflow, false); assert.equal(result.unnamed, 0); assert.deepEqual(result.small, []); assert.equal(result.heading, 1); assert.equal(result.font, true);
        views.push(result);
        await shot(`registration-${width}`);
    };
    for (let i = 0; i < 100; i++) { try { if ((await fetch(origin)).ok) break; } catch {} await pause(100); }
    await navigate('/login'); await waitFor('document.querySelector(".auth-form")');
    assert.equal((await fetch(`${origin}/api/registration`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Sec-Fetch-Site': 'cross-site' }, body: '{}' })).status, 419);
    await clickText('Belum punya akun? Daftar sekarang'); await waitFor('document.querySelector("[name=initial_weight_kg]")');
    assert.equal(await evaluate('document.querySelector("[name=token]")'), null);
    steps.push('Login → public registration without an Admin token');
    registrationUrl = `${origin}/#/register`;
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.equal(await evaluate('document.activeElement.matches("a,input,button") && getComputedStyle(document.activeElement).outlineWidth!=="0px"'), true);
    for (const width of [320, 360, 375, 390, 768, 1024, 1440, 1920]) await inspect(width);
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate('document.querySelectorAll("input[type=checkbox],.cohort-banner").length'), 0);
    const values = { name: 'E2E Self Registered KOL', email: 'kol-e2e@example.test', phone: '081234567890', password: 'SyntheticPassword123', password_confirmation: 'DifferentPassword123', initial_weight_kg: '19.99', initial_height_cm: '167.50' };
    const before = requests.filter(r => r === 'POST /api/registration').length;
    await fill('Buat Akun', values);
    assert.equal(await evaluate('document.querySelector("[name=initial_weight_kg]").validity.rangeUnderflow'), true);
    assert.equal(requests.filter(r => r === 'POST /api/registration').length, before);
    values.initial_weight_kg = '63.25';
    await fill('Buat Akun', values);
    await waitFor('document.body.textContent.includes("Konfirmasi kata sandi belum sama")');
    values.password_confirmation = values.password;
    await fill('Buat Akun', values, false, false);
    await waitFor('document.querySelector(".auth-dialog[open]")');
    assert.equal(requests.filter(r => r === 'POST /api/registration').length, before);
    await clickText('Setujui ketentuan program');
    assert.equal(requests.filter(r => r === 'POST /api/registration').length, before);
    await clickText('Batal');
    await fill('Buat Akun', values, false, false);
    assert.equal(await evaluate('document.querySelector(".consent-step").textContent'), 'Persetujuan 1 dari 2');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await waitFor('!document.querySelector(".auth-dialog[open]")');
    assert.equal(requests.filter(r => r === 'POST /api/registration').length, before);
    steps.push('No checkboxes; separate versioned consent actions; cancellation and Escape never submit registration');
    await fill('Buat Akun', { ...values, email: 'ops-e2e@example.test' });
    await waitFor('document.querySelector(".form-feedback") && !document.querySelector("[aria-busy=true]")');
    assert.equal(requests.filter(r => r === 'POST /api/registration').length, before + 1);
    await fill('Buat Akun', values, true);
    await waitFor('document.querySelector(".auth-form") && !document.querySelector("[aria-busy=true]")');
    assert.equal(requests.filter(r => r === 'POST /api/registration').length, before + 2);
    assert.equal(await evaluate('(await fetch("/api/me",{headers:{Accept:"application/json"}})).status'), 401);
    steps.push('Invalid BB/password blocked; duplicate rejected; double-submit creates one active account and returns to Login');
    await fill('Masuk', { email: values.email, password: values.password });
    const noProgram = process.argv.includes('--no-program');
    await waitFor(noProgram ? 'document.body.textContent.includes("Belum ada program aktif") && !document.querySelector("[aria-busy=true]")' : 'document.body.textContent.includes("Day ") && !document.querySelector("[aria-busy=true]")');
    await shot('member-dashboard');
    steps.push(noProgram ? 'Member logs in without a program and sees an informative status' : 'Member logs in directly to the real dashboard without approval or invitation');
    if (!noProgram) {
        await fill('Check-in hari ini', {}, true);
        await waitFor('!document.querySelector("[aria-busy=true]") && document.body.textContent.includes("tersimpan")');
        await navigate('/member/tracker?tab=weights');
        await waitFor('document.body.textContent.includes("Baseline pribadi") && !document.querySelector("[aria-busy=true]")');
        assert.equal(await evaluate('document.body.textContent.includes("63,25")'), true);
        await open('Tambah berat badan');
        await fill('Simpan catatan', { measured_on: setup.start_date, weight_kg: '62.75' }, true);
        await waitFor('document.querySelector(".tracker-entry--weights") && !document.querySelector("[aria-busy=true]")');
        await open('Kelola catatan'); await open('Koreksi catatan');
        await fill('Simpan koreksi', { measured_on: setup.start_date, weight_kg: '62.50' });
        await waitFor('document.querySelector(".entry-value")?.textContent.includes("62,5") && !document.querySelector("[aria-busy=true]")');
        await open('Kelola catatan'); await fill('Hapus catatan', {});
        await waitFor('!document.querySelector(".tracker-entry--weights") && !document.querySelector("[aria-busy=true]")');
        await navigate('/member/tracker?tab=activities'); await open('Tambah aktivitas');
        await fill('Simpan catatan', { activity_date: setup.start_date, activity_type: 'walking', duration_minutes: '30', notes: 'Synthetic E2E activity' });
        await waitFor('document.querySelector(".tracker-entry--activities") && !document.querySelector("[aria-busy=true]")');
        await navigate('/member/tracker?tab=photos');
        await waitFor('document.body.textContent.includes("Tambah foto progres") && !document.querySelector("[aria-busy=true]")');
        await shot('tracker-photo-empty');
        for (const route of ['/member/missions', '/member/rewards', '/member/rewards?view=ledger']) {
            await navigate(route); await waitFor('!document.querySelector("[aria-busy=true]")');
            assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0);
            await shot(route.includes('ledger') ? 'points-history' : route.includes('missions') ? 'missions-empty' : 'rewards-ranking');
        }
        steps.push('Real check-in; weight create/edit/delete; activity create; photo, missions, rewards/ranking and point history render actual data or empty states');
    }
    await navigate('/member/profile'); await waitFor('document.body.textContent.includes("BB/TB")');
    await open(noProgram ? 'BB/TB pendaftaran privat' : 'BB/TB awal privat');
    await waitFor('document.body.textContent.includes("63,25") && document.body.textContent.includes("167,5")');
    await shot('private-profile');
    await clickText('Keluar'); await waitFor('document.querySelector(".auth-form")');
    await fill('Masuk', { email: 'ops-e2e@example.test', password: 'SyntheticPassword123' });
    await waitFor('document.querySelector(".admin-shell")');
    for (const route of ['/admin/dashboard', '/admin/members', '/admin/missions', '/admin/submissions', '/admin/points', '/admin/reports', '/admin/profile']) {
        await navigate(route); await waitFor('!document.querySelector("[aria-busy=true]")');
        assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0, `Error panel on ${route}`);
    }
    await navigate('/admin/members'); await open('Seluruh akun KOL');
    await waitFor('document.body.textContent.includes("E2E Self Registered KOL") && !document.querySelector("[aria-busy=true]")');
    assert.equal(await evaluate('document.body.textContent.includes("63.25") || document.body.textContent.includes("167.50")'), false);
    assert.equal(await evaluate('document.body.textContent.includes("Tautan pendaftaran KOL")'), false);
    await shot('admin-registered-kol');
    steps.push('New account appears in Admin KOL Management; all operational menus load; no private measurements');
    await clickText('Keluar'); await waitFor('document.querySelector(".auth-form")');
    if (populated) {
        await fill('Masuk', { email: 'demo-kol@example.test', password: 'SyntheticPassword123' });
        await waitFor('document.querySelector(".member-shell")');
        for (const route of ['/member/home', '/member/tracker?tab=activities', '/member/tracker?tab=weights', '/member/tracker?tab=photos', '/member/missions', '/member/rewards', '/member/rewards?view=ledger', '/member/profile']) {
            await navigate(route);
            assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0, `Populated error on ${route}`);
            await shot(`populated-${route.split('?')[0].split('/').at(-1)}-${new URLSearchParams(route.split('?')[1]).get('tab') ?? (route.includes('ledger') ? 'ledger' : 'main')}`);
        }
        await navigate('/member/tracker?tab=photos'); await open('Kelola catatan'); await clickText('Lihat foto depan');
        await waitFor('document.querySelector(".private-image")?.complete && document.querySelector(".private-image")?.naturalWidth > 0');
        await shot('populated-private-photo');
        await navigate('/member/missions');
        const missionLinks = await evaluate('[...document.querySelectorAll(".mission-card a")].map(link=>link.hash.slice(1))');
        assert.equal(missionLinks.length, 4);
        for (const route of missionLinks) {
            await navigate(route);
            assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0, 'Populated mission detail');
        }
        await shot('populated-mission-detail');
        await navigate('/member/profile');
        await clickText('Keluar'); await waitFor('document.querySelector(".auth-form")');
        await fill('Masuk', { email: 'ops-e2e@example.test', password: 'SyntheticPassword123' });
        await waitFor('document.querySelector(".admin-shell")');
        await navigate('/admin/dashboard');
        assert.equal(await evaluate('document.querySelectorAll(".checkin-trend li").length'), 7);
        assert.equal(await evaluate('document.querySelector(".admin-kpi .metric").textContent'), '2');
        await shot('populated-admin-dashboard');
        await navigate('/admin/submissions');
        const reviewLink = await evaluate('document.querySelector(".review-queue-item").hash.slice(1)');
        await navigate(reviewLink);
        await waitFor('document.querySelector("[name=decision]")');
        await shot('populated-admin-review');
        await fill('Simpan keputusan', { decision: 'approved', comment: 'Synthetic browser approval' }, true);
        await waitFor('!document.querySelector("[name=decision]") && !document.querySelector("[aria-busy=true]")');
        assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0);
        await navigate('/admin/points');
        const ledgerLink = await evaluate('[...document.querySelectorAll("tbody tr")].find(row=>row.textContent.includes("DEMO Lokal KOL")).querySelector("a").hash.slice(1)');
        await navigate(ledgerLink);
        await waitFor('document.body.textContent.includes("Wallet dan ledger") && !document.querySelector("[aria-busy=true]")');
        assert.equal(await evaluate('document.querySelectorAll("main .data-state--error").length'), 0);
        await shot('populated-admin-ledger');
        await clickText('Keluar'); await waitFor('document.querySelector(".auth-form")');
        steps.push('Populated private photo, 4 mission details, Admin accurate dashboard, review approval with double-submit guard and real ledger');
    }
    assert.equal(await evaluate('(await fetch("/api/me",{headers:{Accept:"application/json"}})).status'), 401);
    const verified = await processResult('php', ['tests/Browser/verify.php']);
    assert.equal(verified.code, 0, verified.error);
    assert.deepEqual(errors, []);
    assert.ok(mutationHeaders.length > 0 && mutationHeaders.every(request => request.csrf));
    ws.close(); ws = null; chrome.kill();
    let taste = null;
    if (process.argv.includes('--gate')) {
        const gate = path.resolve('.agents/skills/design-taste-frontend/scripts/gate.mjs');
        const directory = path.resolve('.taste-skill/registration'); mkdirSync(directory, { recursive: true });
        const armed = await processResult(process.execPath, [gate, '--start', registrationUrl, '--kind', 'software', '--category', 'Pendaftaran KOL HAI+', '--primary', 'Buat Akun'], { cwd: directory });
        assert.equal(armed.code, 0, armed.error);
        let checked, gateOutput = '';
        for (let round = 0; round < 3; round++) {
            checked = await processResult(process.execPath, [gate], { cwd: directory });
            gateOutput += checked.output + checked.error;
            const gateStatus = checked.output.split('\n').filter(line => line.startsWith('GATE:')).at(-1) ?? '';
            if (checked.code === 0 || /^GATE: (OPEN|ERROR|OFF|SETUP)/.test(gateStatus)) break;
        }
        const safeOutput = checked.output;
        writeFileSync(path.join(run, 'taste-gate.txt'), gateOutput);
        taste = { code: checked.code, status: safeOutput.split('\n').filter(line => line.startsWith('GATE:')).at(-1) ?? 'No gate result' };
        process.exitCode = checked.code;
    }
    const report = { result: 'PASS', realLaravelApi: true, isolatedSqlite: true, sqlConnections: setup.sql_connections, steps, views, requests, mutationHeaders, consoleErrors: errors, persistence: JSON.parse(verified.output), taste };
    writeFileSync(path.join(run, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ result: report.result, realLaravelApi: true, steps: steps.length, views: views.length, persistence: report.persistence, taste, artifacts: run }));
} finally {
    clearTimeout(guard); ws?.close(); chrome.kill(); server.kill();
    writeFileSync(path.join(run, 'server.log'), serverLog);
}
