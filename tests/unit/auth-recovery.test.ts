import { describe, it, expect } from 'vitest';
import { parseRecoveryLink } from '../../lib/recoveryLink';
import { MIN_PASSWORD_LENGTH, scorePassword, validateNewPassword } from '../../lib/passwordStrength';

describe('parseRecoveryLink', () => {
  it('detects the implicit-flow recovery fragment', () => {
    expect(parseRecoveryLink('#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery', '')).toEqual({ isRecovery: true, error: null });
  });
  it('detects a PKCE recovery link in the query string', () => {
    expect(parseRecoveryLink('', '?code=abc&type=recovery').isRecovery).toBe(true);
  });
  it('ignores normal logins and the app\'s own hash routes', () => {
    expect(parseRecoveryLink('#/signudoc', '')).toEqual({ isRecovery: false, error: null });
    expect(parseRecoveryLink('', '?go=/signudoc-sign/abc')).toEqual({ isRecovery: false, error: null });
    expect(parseRecoveryLink('#access_token=a&type=signup', '').isRecovery).toBe(false);
  });
  it('turns an expired link into a friendly error', () => {
    const r = parseRecoveryLink('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', '');
    expect(r.isRecovery).toBe(true);
    expect(r.error).toMatch(/expired or was already used/);
  });
  it('does not treat unrelated errors as a recovery link', () => {
    expect(parseRecoveryLink('#error=server_error&error_description=boom', '').isRecovery).toBe(false);
  });
});

describe('password strength and validation', () => {
  it('scores by length and variety', () => {
    expect(scorePassword('').score).toBe(0);
    expect(scorePassword('short1A').label).toBe('Too short');
    expect(scorePassword('abcdefgh').score).toBeLessThanOrEqual(1);
    expect(scorePassword('Abcdefgh1').score).toBeGreaterThanOrEqual(2);
    expect(scorePassword('Correct-Horse-Battery-9').score).toBe(4);
  });
  it('rejects obviously weak passwords', () => {
    expect(scorePassword('password').score).toBeLessThanOrEqual(1);
    expect(scorePassword('aaaaaaaaaaaa').score).toBeLessThanOrEqual(1);
  });
  it('validates length, strength and confirmation in order', () => {
    expect(validateNewPassword('', '')).toMatch(/Enter/);
    expect(validateNewPassword('Ab1', 'Ab1')).toContain(String(MIN_PASSWORD_LENGTH));
    expect(validateNewPassword('aaaaaaaaaa', 'aaaaaaaaaa')).toMatch(/predictable/);
    expect(validateNewPassword('Str0ng-Passw0rd', 'Str0ng-Passw0rD')).toMatch(/do not match/);
    expect(validateNewPassword('Str0ng-Passw0rd', 'Str0ng-Passw0rd')).toBeNull();
  });
  it('caps absurd lengths', () => {
    expect(validateNewPassword('A1'.repeat(40), 'A1'.repeat(40))).toMatch(/72/);
  });
});
