// Credential-store wording. The server names the store it really uses (`keyring_name` in /credentials/status):
// "KDE Wallet" or "GNOME Keyring" on Linux desktops, "Windows Credential Manager", "macOS Keychain".
// Anything unknown, and text shown before the server answers, says "System keyring".

export const SYSTEM_KEYRING = 'System keyring';

interface HasKeyringName {
  keyring_name?: string | null;
}

/** Name for titles, badges and buttons: "KDE Wallet", "Windows Credential Manager", … or "System keyring". */
export function keyringName(status?: HasKeyringName | null): string {
  const name = (status?.keyring_name ?? '').trim();
  return name || SYSTEM_KEYRING;
}

/** Name inside a sentence: the real store's name, or "the system keyring". */
export function keyringPhrase(status?: HasKeyringName | null): string {
  const name = keyringName(status);
  return name === SYSTEM_KEYRING ? 'the system keyring' : name;
}

/** Name at the start of a sentence. */
export function keyringSubject(status?: HasKeyringName | null): string {
  const phrase = keyringPhrase(status);
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** Short label for a retry button: "Retry KDE Wallet", or "Retry keyring" when the store is not named. */
export function keyringRetryLabel(status?: HasKeyringName | null): string {
  const name = keyringName(status);
  return name === SYSTEM_KEYRING ? 'keyring' : name;
}

/** True only for the Linux Secret Service stores, where the D-Bus service name is worth showing. */
export function keyringIsSecretService(status?: HasKeyringName | null): boolean {
  const name = keyringName(status);
  return name === 'KDE Wallet' || name === 'GNOME Keyring';
}
