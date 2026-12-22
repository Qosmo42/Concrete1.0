import {
  AdminOverviewPayload,
  ArchiveEntry,
  AuthSession,
  ContestSettings,
  CountryEntry,
  PublicMemberSummary,
  PublicStatePayload,
  VoteAllocation,
  VotingCodeRecord,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  code: string;
  hint?: string;

  constructor(message: string, status: number, code = 'ERROR', hint?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError(
      'Database connection failed. Please check your network and try again.',
      0,
      'DATABASE_ERROR',
      'The server could not be reached. Wait a moment and retry.'
    );
  }

  let body: Record<string, unknown> = {};
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: text };
    }
  }

  if (!res.ok) {
    throw new ApiError(
      String(body.error || 'Operation failed. Please try again.'),
      res.status,
      String(body.code || 'ERROR'),
      body.hint ? String(body.hint) : undefined
    );
  }

  return body as T;
}

export const api = {
  getState: () => request<PublicStatePayload>('/api/state'),

  getAuthStatus: () =>
    request<{ setupRequired: boolean; envOverrideActive: boolean }>('/api/auth/status'),

  setupAdmin: (payload: { username: string; fullName: string; password: string }) =>
    request<{ session: AuthSession }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { mode: 'admin' | 'member'; username: string; password: string }) =>
    request<{ session: AuthSession }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: (token?: string) =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),

  getMe: (token: string) =>
    request<{ session: AuthSession }>('/api/auth/me', {}, token),

  // Televoting
  verifyTeleCode: (code: string) =>
    request<{
      valid: boolean;
      code: string;
      label: string;
      homeCountryId: string | null;
      homeCountryNameEn: string | null;
      homeCountryNameUk: string | null;
      restrictedOwnCountry: boolean;
    }>('/api/televote/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  submitTeleVote: (code: string, allocations: VoteAllocation[]) =>
    request<{ ok: boolean; voteId: string; submittedAt: string; allocations: VoteAllocation[] }>(
      '/api/televote/submit',
      {
        method: 'POST',
        body: JSON.stringify({ code, allocations }),
      }
    ),

  // Jury
  getJuryAssignments: (token: string) =>
    request<{
      assignments: Array<{
        country: CountryEntry;
        submitted: boolean;
        unlocked: boolean;
        existingVote: {
          id: string;
          allocations: VoteAllocation[];
          submittedAt: string;
          updatedAt?: string;
        } | null;
      }>;
      juryOpen: boolean;
      juryDeadline: string;
      juryPoints: number[];
    }>('/api/jury/my-assignments', {}, token),

  submitJuryVote: (token: string, fromCountryId: string, allocations: VoteAllocation[]) =>
    request<{ ok: boolean }>('/api/jury/submit', {
      method: 'POST',
      body: JSON.stringify({ fromCountryId, allocations }),
    }, token),

  // Admin
  getAdminOverview: (token: string) =>
    request<AdminOverviewPayload>('/api/admin/overview', {}, token),

  updateSettings: (token: string, settings: Partial<ContestSettings>) =>
    request<{ ok: boolean; settings: ContestSettings }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }, token),

  createCountry: (token: string, data: Partial<CountryEntry>) =>
    request<{ ok: boolean; country: CountryEntry }>('/api/admin/countries', {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),

  updateCountry: (token: string, id: string, data: Partial<CountryEntry>) =>
    request<{ ok: boolean; country: CountryEntry }>(`/api/admin/countries/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }, token),

  deleteCountry: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/admin/countries/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  createMember: (
    token: string,
    data: {
      role: 'jury' | 'curator';
      fullName: string;
      username: string;
      nickname: string;
      password: string;
      assignedCountryIds: string[];
      assignedJuryIds?: string[];
      active?: boolean;
      notes?: string;
    }
  ) =>
    request<{ ok: boolean; member: PublicMemberSummary }>('/api/admin/members', {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),

  updateMember: (
    token: string,
    id: string,
    data: {
      role?: 'jury' | 'curator';
      fullName?: string;
      username?: string;
      nickname?: string;
      password?: string;
      assignedCountryIds?: string[];
      assignedJuryIds?: string[];
      active?: boolean;
      notes?: string;
    }
  ) =>
    request<{ ok: boolean; member: PublicMemberSummary }>(
      `/api/admin/members/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(data),
      },
      token
    ),

  deleteMember: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/admin/members/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  generateCodes: (
    token: string,
    payload: { count: number; label: string; homeCountryId?: string; customCode?: string }
  ) =>
    request<{ ok: boolean; created: VotingCodeRecord[] }>('/api/admin/codes/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token),

  revokeCode: (token: string, code: string, revoked: boolean) =>
    request<{ ok: boolean; code: VotingCodeRecord }>('/api/admin/codes/revoke', {
      method: 'POST',
      body: JSON.stringify({ code, revoked }),
    }, token),

  deleteCode: (token: string, code: string) =>
    request<{ ok: boolean }>(`/api/admin/codes/${encodeURIComponent(code)}`, {
      method: 'DELETE',
    }, token),

  unlockJury: (token: string, countryId: string, unlocked: boolean) =>
    request<{ ok: boolean }>('/api/admin/votes/unlock-jury', {
      method: 'POST',
      body: JSON.stringify({ countryId, unlocked }),
    }, token),

  deleteJuryVote: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/admin/votes/jury/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  deleteTeleVote: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/admin/votes/tele/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  archiveContest: (token: string, title?: string) =>
    request<{ ok: boolean; archive: ArchiveEntry }>('/api/admin/contest/archive', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }, token),

  deleteArchive: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/admin/contest/archive/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }, token),

  resetContest: (token: string, scope: 'jury' | 'tele' | 'votes' | 'codes' | 'all') =>
    request<{ ok: boolean }>('/api/admin/contest/reset', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    }, token),

  exportBackup: async (token: string) => {
    const res = await fetch('/api/admin/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new ApiError('Failed to export database backup.', res.status, 'DATABASE_ERROR');
    }
    return res.blob();
  },
};
