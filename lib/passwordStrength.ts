// Password rules for the reset flow. The minimum length matches the project's registerSchema (8).
export const MIN_PASSWORD_LENGTH = 8;

export interface PasswordStrength {
  /** 0 (empty) .. 4 (strong) */
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too short' | 'Weak' | 'Fair' | 'Good' | 'Strong';
}

export const scorePassword = (password: string): PasswordStrength => {
  if (!password) return { score: 0, label: 'Too short' };
  if (password.length < MIN_PASSWORD_LENGTH) return { score: 1, label: 'Too short' };
  let points = 0;
  if (password.length >= 12) points += 1;
  if (password.length >= 16) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;
  // very repetitive or common patterns do not count as strong
  if (/^(.)\1+$/.test(password) || /^(password|12345678|qwertyui|letmein1)/i.test(password)) points = 0;
  const score = (points <= 1 ? 1 : points === 2 ? 2 : points === 3 ? 3 : 4) as 1 | 2 | 3 | 4;
  return { score, label: (['Too short', 'Weak', 'Fair', 'Good', 'Strong'] as const)[score] };
};

/** Returns an error message, or null when the pair is acceptable. */
export const validateNewPassword = (password: string, confirm: string): string | null => {
  if (!password) return 'Enter a new password.';
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > 72) return 'Password must be 72 characters or fewer.';
  if (scorePassword(password).score < 2) return 'Choose a less predictable password (mix letters, numbers or symbols).';
  if (password !== confirm) return 'The two passwords do not match.';
  return null;
};
