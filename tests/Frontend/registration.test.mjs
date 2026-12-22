import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthStore } from '../../resources/js/auth/store.js';
import { resolveRoute } from '../../resources/js/routing/routes.js';
import { registrationPayload } from '../../resources/js/pages/registration.js';
import { checkinPoints, loadCheckinPoints } from '../../resources/js/pages/member.js';
import { bindPasswordValidation, passwordError } from '../../resources/js/auth/password-policy.js';

test('registration is public and authenticated accounts return to their dashboard', () => {
    assert.equal(resolveRoute('#/register', { status: 'guest', user: null }).kind, 'register');
    assert.deepEqual(resolveRoute('#/register', { status: 'authenticated', user: { role: 'member' } }), { redirect: '/member/home' });
    assert.deepEqual(resolveRoute('#/member/home', { status: 'guest', user: null }), { redirect: '/login' });
});

test('active registered credentials restore a Member session without approval state', async () => {
    const auth = createAuthStore({ request: async () => ({ data: { id: '123e4567-e89b-42d3-a456-426614174000', name: 'KOL', role: 'member' } }) });
    await auth.login('member@example.test', 'SyntheticPassword123');
    assert.equal(auth.getState().status, 'authenticated');
    assert.equal(resolveRoute('#/member/home', auth.getState()).kind, 'foundation');
    await auth.logout();
    assert.equal(auth.getState().status, 'guest');
});

const registration = { name: '  Nama KOL  ', email: ' KOL@EXAMPLE.TEST ', phone: '081234567890', password: 'SyntheticPassword123!', password_confirmation: 'SyntheticPassword123!', gender: 'female', initial_weight_kg: '63.25', initial_height_cm: '167.50' };

test('password policy accepts eight characters and gives live policy and confirmation feedback', () => {
    for (const value of ['Aa1!aaa', 'aa1!aaaa', 'AA1!AAAA', 'Aa!!aaaa', 'Aa11aaaa', 'Aa11aaa ', 'Éa1!aaaa', 'Aa1!aaa\0', 'Aa1!' + 'é'.repeat(35)]) {
        assert.equal(passwordError(value), 'Kata sandi belum memenuhi ketentuan.');
    }
    assert.equal(passwordError('Aa1!aaaa'), '');
    assert.equal(passwordError('Aa1!' + 'é'.repeat(34)), '');
    const field = () => {
        const input = new EventTarget();
        Object.assign(input, { value: '', setCustomValidity(message) { this.message = message; },
            setAttribute() {}, removeAttribute() {} });
        return { input, error: { hidden: true, textContent: '' } };
    };
    const password = field(), confirmation = field();
    bindPasswordValidation(password, confirmation);
    password.input.value = 'weak';
    password.input.dispatchEvent(new Event('input'));
    assert.equal(password.error.hidden, false);
    assert.equal(password.input.message, 'Kata sandi belum memenuhi ketentuan.');
    password.input.value = 'Aa1!aaaa';
    confirmation.input.value = 'Aa1!aaab';
    password.input.dispatchEvent(new Event('input'));
    assert.equal(password.error.hidden, true);
    assert.equal(confirmation.input.message, 'Konfirmasi kata sandi tidak cocok.');
    confirmation.input.value = password.input.value;
    confirmation.input.dispatchEvent(new Event('input'));
    assert.equal(confirmation.input.message, '');
    assert.equal(confirmation.error.hidden, true);
});

test('registration normalizes identity, preserves decimal precision and whitelists fields', () => {
    const payload = registrationPayload({ ...registration, role: 'operational_admin', consents: { program_terms: 'invented' } });
    assert.equal(payload.name, 'Nama KOL'); assert.equal(payload.email, 'kol@example.test');
    assert.equal(payload.initial_height_cm, '167.50');
    assert.equal(payload.gender, 'female');
    assert.equal('role' in payload, false); assert.equal('consents' in payload, false);
    for (const phone of ['081234567', '6281234567', '0812345678901', '62812345678901']) assert.equal(registrationPayload({ ...registration, phone }).phone, phone);
});

test('registration rejects invalid phones, unsafe passwords and out-of-contract measurements', () => {
    for (const gender of ['', null, 'other']) assert.throws(() => registrationPayload({ ...registration, gender }));
    for (const phone of ['abc', '+62812345678', '08123456', '08123456789012', '071234567890']) assert.throws(() => registrationPayload({ ...registration, phone }));
    for (const key of ['initial_weight_kg', 'initial_height_cm']) {
        for (const value of ['', 'NaN', 'Infinity', '-1', '1e2', '90.001', '9999']) assert.throws(() => registrationPayload({ ...registration, [key]: value }));
    }
    for (const password of ['Short123', 'alllowercase123', 'ALLUPPERCASE123', 'NoNumbersHere', 'Aa1' + 'é'.repeat(35)]) assert.throws(() => registrationPayload({ ...registration, password, password_confirmation: password }));
    assert.throws(() => registrationPayload({ ...registration, password_confirmation: 'Mismatch' }));
    for (const [weight, height] of [['20', '80'], ['350', '250']]) assert.doesNotThrow(() => registrationPayload({ ...registration, initial_weight_kg: weight, initial_height_cm: height }));
});

test('check-in reward uses the credited API value and the program timezone', () => {
    const transactions = [{ event_type: 'daily_checkin', created_at: '2026-12-02 18:00:00', points_delta: 17 }];
    assert.equal(checkinPoints(transactions, '2026-12-03', 'Asia/Jakarta'), 17);
    assert.equal(checkinPoints(transactions, '2026-12-02', 'Asia/Jakarta'), null);
    assert.equal(checkinPoints([], '2026-12-03', 'Asia/Jakarta'), null);
    assert.equal(checkinPoints([{ ...transactions[0], event_type: 'onboarding' }], '2026-12-03', 'Asia/Jakarta'), null);
    assert.equal(checkinPoints([{ ...transactions[0], points_delta: 0 }], '2026-12-03', 'Asia/Jakarta'), 0);
});

test('check-in reward follows ledger pages without requesting server-provided origins', async () => {
    const requests = [], data = { today: '2026-12-03', timezone: 'Asia/Jakarta' };
    const api = { request: async path => {
        requests.push(path);
        return { transactions: { data: path.endsWith('=1') ? [] : [{ event_type: 'daily_checkin', created_at: '2026-12-03 00:00:00', points_delta: 23 }], next_page_url: 'https://untrusted.invalid/api/wallet?page=2' } };
    } };
    assert.equal(await loadCheckinPoints(api, '/member/programs/uuid', data), 23);
    assert.deepEqual(requests, ['/member/programs/uuid/wallet?page=1', '/member/programs/uuid/wallet?page=2']);
    for (const next_page_url of [null, '?page=1', '?page=-1', '?page=NaN']) assert.equal(await loadCheckinPoints({ request: async () => ({ transactions: { data: [], next_page_url } }) }, '/member/programs/uuid', data), null);
    await assert.rejects(loadCheckinPoints({ request: async () => { throw new Error('Unavailable'); } }, '/member/programs/uuid', data), /Unavailable/);
});
