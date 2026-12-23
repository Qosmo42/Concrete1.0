/** Keys whose value still starts with "TODO", in key order. */
export function findPlaceholders(settings: Record<string, string>): string[] {
  return Object.entries(settings)
    .filter(([, value]) => value.startsWith('TODO'))
    .map(([key]) => key);
}

/** Every field of SITE that some page uses. A missing one would leave a blank on the live site. */
export const REQUIRED_FIELDS = [
  'name',
  'headline',
  'intro',
  'description',
  'url',
  'githubUrl',
  'linkedinUrl',
  'email',
  'cvPath',
] as const;

/** Required keys that are absent or blank, in the order given. */
export function findMissing(settings: Record<string, unknown>, required: readonly string[]): string[] {
  return required.filter((key) => {
    const value = settings[key];
    return typeof value !== 'string' || value.trim() === '';
  });
}
