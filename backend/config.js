import 'dotenv/config';

export const config = {
  port: Number(process.env.SADAKSAATHI_API_PORT || 8787),
  aiServiceUrl: process.env.SADAKSAATHI_AI_URL || 'http://127.0.0.1:8000',
  jwtSecret: process.env.SADAKSAATHI_JWT_SECRET || 'sadaksaathi-dev-jwt-secret-change-in-production',
  frontendOrigin: process.env.SADAKSAATHI_FRONTEND_ORIGIN || 'http://localhost:5173',
};

export const VALID_STATUSES = [
  'Submitted',
  'AI Verified',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
  'Rejected',
];

export const VALID_CATEGORIES = [
  'Pothole',
  'Crack',
  'Waterlogging',
  'Broken Road',
  'Missing Signage',
  'Unsafe Construction',
  'Drainage Issue',
  'Other',
];

// Permission map preserved from reference
export const roles = {
  citizen: ['complaints:create', 'complaints:read', 'complaints:validate', 'forums:write'],
  junior_officer: ['complaints:read', 'complaints:verify', 'complaints:reject', 'complaints:escalate', 'forums:moderate'],
  road_inspector: ['complaints:read', 'inspections:write', 'ai:read', 'roads:read'],
  executive_engineer: ['repairs:write', 'budgets:approve', 'contractors:assign', 'complaints:assign'],
  district_authority: ['analytics:district', 'authorities:read', 'contractors:read', 'budgets:read'],
  state_authority: ['analytics:state', 'authorities:rank', 'budgets:read'],
  contractor: ['repairs:read', 'repairs:update', 'complaints:assigned'],
  admin: ['admin:users', 'admin:authorities', 'admin:contractors', 'admin:complaints', 'admin:community'],
  super_admin: ['*'],
};
