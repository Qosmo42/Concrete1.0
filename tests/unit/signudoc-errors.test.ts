import { describe, it, expect, vi } from 'vitest';
import {
  ACCESS_MESSAGE, DB_SETUP_MESSAGE, FUNCTIONS_SETUP_MESSAGE, friendlyMessage, isMissingSchemaMessage, isNetworkMessage, withTimeout,
} from '../../lib/signudocErrors';

describe('friendlyMessage: the exact errors seen in production', () => {
  it("maps the PostgREST 'schema cache' error to the database setup instruction", () => {
    expect(friendlyMessage("Could not find the table 'public.signudoc_documents' in the schema cache")).toBe(DB_SETUP_MESSAGE);
  });
  it('maps a missing storage bucket to the database setup instruction', () => {
    expect(friendlyMessage('Bucket not found')).toBe(DB_SETUP_MESSAGE);
  });
  it('maps a missing relation / PGRST205 code', () => {
    expect(isMissingSchemaMessage('PGRST205 something')).toBe(true);
    expect(friendlyMessage('relation "public.signudoc_signers" does not exist')).toBe(DB_SETUP_MESSAGE);
  });
  it('maps blocked preflight / unreachable Edge Function to the deploy instruction', () => {
    expect(friendlyMessage('Failed to send a request to the Edge Function')).toBe(FUNCTIONS_SETUP_MESSAGE);
    expect(friendlyMessage('TypeError: Failed to fetch')).toBe(FUNCTIONS_SETUP_MESSAGE);
    expect(isNetworkMessage('net::ERR_FAILED')).toBe(true);
  });
  it('maps RLS / permission failures to the access message', () => {
    expect(friendlyMessage('new row violates row-level security policy for table "signudoc_documents"')).toBe(ACCESS_MESSAGE);
  });
  it('leaves other messages untouched and never returns an empty string', () => {
    expect(friendlyMessage('Title is required.')).toBe('Title is required.');
    expect(friendlyMessage('')).toBeTruthy();
  });
});

describe('withTimeout', () => {
  it('resolves when the promise settles in time', async () => {
    await expect(withTimeout(Promise.resolve(7), 50, 'late')).resolves.toBe(7);
  });
  it('propagates the original rejection', async () => {
    await expect(withTimeout(Promise.reject(new Error('boom')), 50, 'late')).rejects.toThrow('boom');
  });
  it('rejects with the timeout message when the promise never settles (no endless spinner)', async () => {
    vi.useFakeTimers();
    const p = withTimeout(new Promise(() => undefined), 1000, 'Saving is taking too long.');
    const assertion = expect(p).rejects.toThrow('Saving is taking too long.');
    await vi.advanceTimersByTimeAsync(1001);
    await assertion;
    vi.useRealTimers();
  });
});
