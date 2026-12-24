import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  evaluatePortalEntry,
  isBootstrappedAdminEmail,
  resolveEffectiveRole,
  sanitizeFirestoreDocId,
  validateSnippetPayload,
} from './auth.ts';

test('bootstrapped admin email requires email verification', () => {
  assert.equal(isBootstrappedAdminEmail(BOOTSTRAPPED_ADMIN_EMAIL, true), true);
  assert.equal(isBootstrappedAdminEmail(BOOTSTRAPPED_ADMIN_EMAIL.toUpperCase(), true), true);
  assert.equal(isBootstrappedAdminEmail(BOOTSTRAPPED_ADMIN_EMAIL, false), false);
  assert.equal(isBootstrappedAdminEmail('student@example.com', true), false);
});

test('resolveEffectiveRole grants admin to bootstrapped or admin-record verified users', () => {
  assert.deepEqual(
    resolveEffectiveRole({
      email: 'student@example.com',
      emailVerified: true,
      hasAdminRecord: false,
    }),
    { role: 'user', isAdmin: false }
  );

  assert.deepEqual(
    resolveEffectiveRole({
      email: 'delegate@example.com',
      emailVerified: true,
      hasAdminRecord: true,
    }),
    { role: 'admin', isAdmin: true }
  );

  assert.deepEqual(
    resolveEffectiveRole({
      email: 'delegate@example.com',
      emailVerified: false,
      hasAdminRecord: true,
    }),
    { role: 'user', isAdmin: false }
  );
});

test('evaluatePortalEntry blocks non-admins from admin portal', () => {
  assert.equal(evaluatePortalEntry('user', false).allowed, true);
  assert.equal(evaluatePortalEntry('user', true).allowed, true);
  assert.equal(evaluatePortalEntry('admin', true).allowed, true);
  const denied = evaluatePortalEntry('admin', false);
  assert.equal(denied.allowed, false);
  assert.ok(denied.reason && denied.reason.includes('Student/User'));
});

test('sanitizeFirestoreDocId blocks traversal and oversized IDs', () => {
  assert.equal(sanitizeFirestoreDocId('user_123-abc'), true);
  assert.equal(sanitizeFirestoreDocId('../admins/me'), false);
  assert.equal(sanitizeFirestoreDocId(''), false);
  assert.equal(sanitizeFirestoreDocId('a'.repeat(129)), false);
});

test('validateSnippetPayload enforces field bounds', () => {
  assert.equal(
    validateSnippetPayload({
      title: 'Greeting Demo',
      code: 'print("hi")',
      overview: 'Prints a greeting.',
    }),
    null
  );
  assert.ok(
    validateSnippetPayload({
      title: '',
      code: 'print("hi")',
      overview: 'Prints a greeting.',
    })
  );
  assert.ok(
    validateSnippetPayload({
      title: 'Too Big',
      code: 'x'.repeat(25001),
      overview: 'Oversized.',
    })
  );
});
