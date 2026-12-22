export const ROLES = ['viewer', 'member', 'admin', 'owner'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_RANK: Record<Role, number> = {
  viewer: 1,
  member: 2,
  admin: 3,
  owner: 4,
};

// Roles that can be assigned through the API (owner is only the creator)
export const ASSIGNABLE_ROLES = ['admin', 'member', 'viewer'] as const;