// Public display names of the two roles. Provisional until final branding approval: change them here only.
// Internal identifiers stay 'luna' (Guide) and 'sol' (Architect) everywhere: API values, database rows, prompts,
// stored history, frozen configurations and the moon and sun visual identity.
export const GUIDE = 'Guide';
export const ARCHITECT = 'Architect';

export const ROLE_NAMES: Record<'luna' | 'sol', string> = { luna: GUIDE, sol: ARCHITECT };

/** Display name for a role id; unknown ids are shown as they are. */
export function roleName(role: string | null | undefined): string {
  if (role === 'luna') return GUIDE;
  if (role === 'sol') return ARCHITECT;
  return role || '';
}
