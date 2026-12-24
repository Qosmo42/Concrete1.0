// Turns raw Supabase / network failures into messages a CRM user can act on.
// Pure functions (no imports) so they are unit-tested.

export const DB_SETUP_MESSAGE =
  'SignuDoc is not installed in your Supabase database yet. Run supabase/SIGNUDOC_SETUP.sql in the Supabase SQL Editor, then try again.';
export const FUNCTIONS_SETUP_MESSAGE =
  'The SignuDoc server functions are not reachable. Deploy signudoc-admin, signudoc-sign and signudoc-verify (see SIGNUDOC_CRM_INTEGRATION.md), then try again.';
export const ACCESS_MESSAGE =
  'Your CRM role does not have SignuDoc access. Ask an admin to grant it (admin, super admin and BDM roles have it by default).';

export const isMissingSchemaMessage = (raw: string): boolean =>
  /schema cache|PGRST20[0-9]|Could not find the (table|function)|relation .* does not exist|Bucket not found/i.test(raw);

export const isNetworkMessage = (raw: string): boolean =>
  /Failed to send a request to the Edge Function|Failed to fetch|NetworkError|ERR_FAILED|Load failed|Network request failed|CORS/i.test(raw);

export const isPermissionMessage = (raw: string): boolean =>
  /row-level security|permission denied|not authorized|violates row-level/i.test(raw);

export const friendlyMessage = (raw: string): string => {
  const text = raw || 'Something went wrong.';
  if (isMissingSchemaMessage(text)) return DB_SETUP_MESSAGE;
  if (isNetworkMessage(text)) return FUNCTIONS_SETUP_MESSAGE;
  if (isPermissionMessage(text)) return ACCESS_MESSAGE;
  return text;
};

/** Rejects if `promise` does not settle in time, so the UI can never spin forever. */
export const withTimeout = <T>(promise: Promise<T>, ms: number, message: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
