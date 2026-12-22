import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  generateId,
  generateVotingCode,
  hashPassword,
  safeComparePlaintext,
  sanitizeMember,
  sanitizeSettingsInput,
  store,
  verifyPasswordHash,
} from './server/store';
import { computeLeaderboard, sanitizeSafeUrl } from './src/shared/scoring';
import {
  ArchiveEntry,
  AuthSession,
  CountryEntry,
  JuryVoteRecord,
  MemberAccount,
  TeleVoteRecord,
  VoteAllocation,
  VotingCodeRecord,
} from './src/shared/types';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Attach session types
interface AuthedRequest extends Request {
  session?: AuthSession;
}

// ---------- SSE Real-Time Hub ----------
const sseClients = new Set<Response>();

function broadcastEvent(event: string, payload: unknown) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

function broadcastStateUpdate(reason: string) {
  broadcastEvent('state:updated', {
    reason,
    timestamp: new Date().toISOString(),
    state: store.buildPublicState(),
  });
}

// Keep SSE alive with heartbeats every 25 seconds
setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 25000);

// ---------- Helpers ----------
function extractToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return undefined;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const session = store.getSession(extractToken(req));
  if (!session) {
    res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
      code: 'AUTH_REQUIRED',
      hint: 'Your session may have expired. Sign in again with your account credentials.',
    });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const session = store.getSession(extractToken(req));
  if (!session || session.role !== 'admin') {
    res.status(403).json({
      error: 'Administrator access required.',
      code: 'FORBIDDEN',
      hint: 'Sign in with your administrator password to manage the contest.',
    });
    return;
  }
  req.session = session;
  next();
}

function isPastDeadline(deadline: string): boolean {
  if (!deadline || !deadline.trim()) return false;
  const dt = new Date(deadline);
  if (Number.isNaN(dt.getTime())) return false;
  return Date.now() > dt.getTime();
}

function normalizeCode(code: string): string {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
}

// ---------- Public State & SSE ----------
app.get('/api/state', (_req, res) => {
  res.json(store.buildPublicState());
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);
  res.write(
    `event: state:updated\ndata: ${JSON.stringify({
      reason: 'initial',
      timestamp: new Date().toISOString(),
      state: store.buildPublicState(),
    })}\n\n`
  );

  req.on('close', () => {
    sseClients.delete(res);
  });
});

// ---------- Auth Endpoints ----------
app.get('/api/auth/status', (_req, res) => {
  res.json({
    setupRequired: store.isAdminSetupRequired(),
    envOverrideActive: Boolean(store.getEnvAdminPasscode()),
  });
});

app.post('/api/auth/setup-admin', async (req, res) => {
  try {
    if (!store.isAdminSetupRequired()) {
      res.status(403).json({
        error: 'Administrator account is already configured.',
        code: 'ALREADY_SETUP',
        hint: 'Use the standard administrator login form with your configured password.',
      });
      return;
    }

    const username = String(req.body?.username || 'admin').trim().slice(0, 40);
    const fullName = String(req.body?.fullName || 'Contest Administrator').trim().slice(0, 80);
    const password = String(req.body?.password || '');

    if (!username || username.length < 3) {
      res.status(400).json({
        error: 'Administrator username must be at least 3 characters.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({
        error: 'Administrator password must be at least 6 characters long.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const db = store.getData();
    db.adminAuth = {
      username,
      fullName,
      passwordHash: hashPassword(password),
      claimedAt: new Date().toISOString(),
    };
    await store.save();

    const session = store.createSession({
      role: 'admin',
      userId: 'admin',
      username,
      nickname: 'Admin',
      fullName,
      assignedCountryIds: [],
    });

    broadcastStateUpdate('admin_setup');
    res.status(201).json({ session });
  } catch (err) {
    console.error('setup-admin error:', err);
    res.status(500).json({
      error: 'Database failed while saving administrator credentials.',
      code: 'DATABASE_ERROR',
      hint: 'Check server write permissions and try again.',
    });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const mode = req.body?.mode === 'admin' ? 'admin' : 'member';
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!password) {
      res.status(400).json({
        error: 'Please enter your password.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const db = store.getData();

    if (mode === 'admin') {
      const envPass = store.getEnvAdminPasscode();
      let valid = false;
      let adminUsername = db.adminAuth?.username || 'admin';
      let adminFullName = db.adminAuth?.fullName || 'Contest Administrator';

      if (envPass) {
        valid = safeComparePlaintext(password, envPass);
      } else if (db.adminAuth) {
        const userMatches =
          !username || username.toLowerCase() === db.adminAuth.username.toLowerCase();
        valid = userMatches && verifyPasswordHash(password, db.adminAuth.passwordHash);
      } else {
        res.status(400).json({
          error: 'Administrator password has not been configured yet.',
          code: 'SETUP_REQUIRED',
          hint: 'Complete the first-run administrator setup form to claim the account.',
        });
        return;
      }

      if (!valid) {
        res.status(401).json({
          error: 'Invalid administrator credentials.',
          code: 'INVALID_CREDENTIALS',
          hint: 'Double-check your username and password and try again.',
        });
        return;
      }

      const session = store.createSession({
        role: 'admin',
        userId: 'admin',
        username: adminUsername,
        nickname: 'Admin',
        fullName: adminFullName,
        assignedCountryIds: [],
      });
      res.json({ session });
      return;
    }

    // Jury / Curator login
    if (!username) {
      res.status(400).json({
        error: 'Please enter your username.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const member = db.members.find(
      (m) => m.username.toLowerCase() === username.toLowerCase()
    );
    if (!member || !verifyPasswordHash(password, member.passwordHash)) {
      res.status(401).json({
        error: 'Invalid username or password.',
        code: 'INVALID_CREDENTIALS',
        hint: 'Contact the contest administrator if you need a password reset.',
      });
      return;
    }

    if (!member.active) {
      res.status(403).json({
        error: 'This account has been deactivated by the administrator.',
        code: 'ACCOUNT_DISABLED',
      });
      return;
    }

    const session = store.createSession({
      role: member.role,
      userId: member.id,
      username: member.username,
      nickname: member.nickname,
      fullName: member.fullName,
      assignedCountryIds: [...member.assignedCountryIds],
    });
    res.json({ session });
  } catch (err) {
    console.error('login error:', err);
    res.status(500).json({
      error: 'Unable to complete login right now.',
      code: 'SERVER_ERROR',
    });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ session: req.session });
});

app.post('/api/auth/logout', (req, res) => {
  store.deleteSession(extractToken(req));
  res.json({ ok: true });
});

// ---------- Televoting Endpoints (Public + Code-Protected) ----------
app.post('/api/televote/verify', (req, res) => {
  const rawCode = normalizeCode(req.body?.code);
  if (!rawCode) {
    res.status(400).json({
      valid: false,
      error: 'Please enter a voting code.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const db = store.getData();
  if (!db.settings.teleOpen) {
    res.status(403).json({
      valid: false,
      error: 'Televoting is currently closed.',
      code: 'VOTING_CLOSED',
    });
    return;
  }

  if (isPastDeadline(db.settings.teleDeadline)) {
    res.status(403).json({
      valid: false,
      error: 'The televoting deadline has passed.',
      code: 'DEADLINE_PASSED',
    });
    return;
  }

  const record = db.codes.find((c) => normalizeCode(c.code) === rawCode);
  if (!record) {
    res.status(404).json({
      valid: false,
      error: 'Voting code not found.',
      code: 'CODE_INVALID',
      hint: 'Check the code characters or request a new code from the organizer.',
    });
    return;
  }
  if (record.revoked) {
    res.status(403).json({
      valid: false,
      error: 'This voting code has been revoked by the administrator.',
      code: 'CODE_REVOKED',
    });
    return;
  }
  if (record.used) {
    res.status(409).json({
      valid: false,
      error: 'This voting code has already been used.',
      code: 'CODE_USED',
      hint: 'Each unique code can only be redeemed once.',
    });
    return;
  }

  const homeCountry = record.homeCountryId
    ? db.countries.find((c) => c.id === record.homeCountryId) || null
    : null;

  res.json({
    valid: true,
    code: record.code,
    label: record.label,
    homeCountryId: record.homeCountryId || null,
    homeCountryNameEn: homeCountry?.nameEn || null,
    homeCountryNameUk: homeCountry?.nameUk || null,
    restrictedOwnCountry: Boolean(db.settings.teleRestrictOwnCountry && record.homeCountryId),
  });
});

app.post('/api/televote/submit', async (req, res) => {
  try {
    const rawCode = normalizeCode(req.body?.code);
    const incomingAllocations = Array.isArray(req.body?.allocations)
      ? (req.body.allocations as VoteAllocation[])
      : [];

    const db = store.getData();

    if (!db.settings.teleOpen) {
      res.status(403).json({
        error: 'Televoting is currently closed.',
        code: 'VOTING_CLOSED',
      });
      return;
    }

    if (isPastDeadline(db.settings.teleDeadline)) {
      res.status(403).json({
        error: 'The televoting deadline has passed.',
        code: 'DEADLINE_PASSED',
      });
      return;
    }

    const codeRecord = db.codes.find((c) => normalizeCode(c.code) === rawCode);
    if (!codeRecord) {
      res.status(404).json({
        error: 'Voting code not found.',
        code: 'CODE_INVALID',
      });
      return;
    }
    if (codeRecord.revoked) {
      res.status(403).json({
        error: 'This voting code has been revoked.',
        code: 'CODE_REVOKED',
      });
      return;
    }
    if (codeRecord.used) {
      res.status(409).json({
        error: 'This voting code has already been used.',
        code: 'CODE_USED',
      });
      return;
    }

    const restrictedHomeId =
      db.settings.teleRestrictOwnCountry && codeRecord.homeCountryId
        ? codeRecord.homeCountryId
        : null;

    const eligibleCountries = db.countries.filter((c) => c.id !== restrictedHomeId);
    const requiredCount = Math.min(db.settings.teleCountryCount, eligibleCountries.length);
    const requiredTotal = db.settings.teleTotalPoints;

    if (incomingAllocations.length !== requiredCount) {
      res.status(400).json({
        error: `Please select exactly ${requiredCount} different countries.`,
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const seenCountries = new Set<string>();
    const countryIdsSet = new Set(db.countries.map((c) => c.id));
    const cleanAllocations: VoteAllocation[] = [];
    let total = 0;

    for (const item of incomingAllocations) {
      const countryId = String(item?.countryId || '').trim();
      const points = Number(item?.points);

      if (!countryIdsSet.has(countryId)) {
        res.status(400).json({
          error: 'One or more selected countries do not exist.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      if (restrictedHomeId && countryId === restrictedHomeId) {
        res.status(400).json({
          error: 'Voters cannot vote for their own country.',
          code: 'SELF_VOTE_BLOCKED',
        });
        return;
      }
      if (seenCountries.has(countryId)) {
        res.status(400).json({
          error: 'Duplicate country detected. Each country can only be selected once.',
          code: 'DUPLICATE_COUNTRY',
        });
        return;
      }
      if (!Number.isInteger(points) || points <= 0) {
        res.status(400).json({
          error: 'Every selected country must receive a positive whole number of points.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      seenCountries.add(countryId);
      total += points;
      cleanAllocations.push({ countryId, points });
    }

    if (db.settings.teleMode === 'fixed') {
      const expected = [...db.settings.teleFixedDistribution]
        .slice(0, requiredCount)
        .sort((a, b) => b - a);
      const expectedSum = expected.reduce((a, b) => a + b, 0);
      const received = cleanAllocations.map((a) => a.points).sort((a, b) => b - a);
      if (expected.length === requiredCount && expectedSum === requiredTotal) {
        const matches = expected.every((val, idx) => received[idx] === val);
        if (!matches) {
          res.status(400).json({
            error: `Point distribution must exactly match: ${expected.join(', ')} (total ${requiredTotal}).`,
            code: 'INVALID_DISTRIBUTION',
          });
          return;
        }
      }
    }

    if (total !== requiredTotal) {
      res.status(400).json({
        error: `Total points distributed must equal exactly ${requiredTotal} (currently ${total}).`,
        code: 'INVALID_TOTAL',
      });
      return;
    }

    const now = new Date().toISOString();
    codeRecord.used = true;
    codeRecord.usedAt = now;

    const vote: TeleVoteRecord = {
      id: generateId('tele'),
      code: codeRecord.code,
      homeCountryId: codeRecord.homeCountryId,
      voterLabel: codeRecord.label || 'Viewer',
      allocations: cleanAllocations,
      submittedAt: now,
    };

    db.teleVotes.push(vote);
    await store.save();

    broadcastStateUpdate('vote:tele');
    res.status(201).json({
      ok: true,
      voteId: vote.id,
      submittedAt: vote.submittedAt,
      allocations: vote.allocations,
    });
  } catch (err) {
    console.error('televote submit error:', err);
    res.status(500).json({
      error: 'Database failed to save your televote. Please try again.',
      code: 'DATABASE_ERROR',
    });
  }
});

// ---------- Jury & Curator Voting Endpoints ----------
app.get('/api/jury/my-assignments', requireAuth, (req: AuthedRequest, res) => {
  const session = req.session!;
  if (session.role !== 'jury' && session.role !== 'curator' && session.role !== 'admin') {
    res.status(403).json({ error: 'Jury or curator access required.' });
    return;
  }

  const db = store.getData();
  const countries = [...db.countries].sort((a, b) => a.runningOrder - b.runningOrder);

  const allowedIds =
    session.role === 'admin'
      ? countries.map((c) => c.id)
      : countries
          .filter(
            (c) =>
              session.assignedCountryIds.includes(c.id) ||
              (session.role === 'curator' && c.curatorId === session.userId)
          )
          .map((c) => c.id);

  const assignments = countries
    .filter((c) => allowedIds.includes(c.id))
    .map((country) => {
      const existingVote = db.juryVotes.find((v) => v.fromCountryId === country.id) || null;
      return {
        country,
        submitted: Boolean(existingVote),
        unlocked: Boolean(country.juryUnlocked),
        existingVote,
      };
    });

  res.json({
    assignments,
    juryOpen: db.settings.juryOpen,
    juryDeadline: db.settings.juryDeadline,
    juryPoints: db.settings.juryPoints,
  });
});

app.post('/api/jury/submit', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const session = req.session!;
    const fromCountryId = String(req.body?.fromCountryId || '').trim();
    const incomingAllocations = Array.isArray(req.body?.allocations)
      ? (req.body.allocations as VoteAllocation[])
      : [];

    const db = store.getData();
    const fromCountry = db.countries.find((c) => c.id === fromCountryId);

    if (!fromCountry) {
      res.status(400).json({
        error: 'Selected voting country does not exist.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    if (session.role !== 'admin') {
      const allowed =
        session.assignedCountryIds.includes(fromCountryId) ||
        (session.role === 'curator' && fromCountry.curatorId === session.userId);
      if (!allowed) {
        res.status(403).json({
          error: 'You are not authorized to vote on behalf of this country.',
          code: 'UNAUTHORIZED_COUNTRY',
        });
        return;
      }

      if (!db.settings.juryOpen) {
        res.status(403).json({
          error: 'Jury voting is currently closed.',
          code: 'VOTING_CLOSED',
        });
        return;
      }

      if (isPastDeadline(db.settings.juryDeadline) && !fromCountry.juryUnlocked) {
        res.status(403).json({
          error: 'The jury voting deadline has passed.',
          code: 'DEADLINE_PASSED',
        });
        return;
      }
    }

    const existingIdx = db.juryVotes.findIndex((v) => v.fromCountryId === fromCountryId);
    if (existingIdx !== -1 && !fromCountry.juryUnlocked && session.role !== 'admin') {
      res.status(409).json({
        error: `The jury for ${fromCountry.nameEn} has already submitted its votes.`,
        code: 'ALREADY_SUBMITTED',
        hint: 'Ask the contest administrator to unlock corrections if a change is needed.',
      });
      return;
    }

    const eligibleCountries = db.countries.filter((c) => c.id !== fromCountryId);
    const scaleSorted = [...db.settings.juryPoints].sort((a, b) => b - a);
    const requiredCount = Math.min(scaleSorted.length, eligibleCountries.length);
    const expectedPoints = scaleSorted.slice(0, requiredCount);

    if (incomingAllocations.length !== requiredCount) {
      res.status(400).json({
        error: `You must award points to exactly ${requiredCount} different countries.`,
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const validCountryIds = new Set(eligibleCountries.map((c) => c.id));
    const usedCountries = new Set<string>();
    const cleanAllocations: VoteAllocation[] = [];

    for (const item of incomingAllocations) {
      const targetId = String(item?.countryId || '').trim();
      const points = Number(item?.points);

      if (targetId === fromCountryId) {
        res.status(400).json({
          error: 'Countries cannot vote for themselves.',
          code: 'SELF_VOTE_BLOCKED',
        });
        return;
      }
      if (!validCountryIds.has(targetId)) {
        res.status(400).json({
          error: 'Invalid recipient country selected.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      if (usedCountries.has(targetId)) {
        res.status(400).json({
          error: 'Each country may only receive one point value from your jury.',
          code: 'DUPLICATE_COUNTRY',
        });
        return;
      }
      if (!Number.isInteger(points) || points <= 0) {
        res.status(400).json({
          error: 'Invalid point value.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      usedCountries.add(targetId);
      cleanAllocations.push({ countryId: targetId, points });
    }

    const submittedPointsSorted = cleanAllocations.map((a) => a.points).sort((a, b) => b - a);
    const exactMatch = expectedPoints.every((val, idx) => submittedPointsSorted[idx] === val);
    if (!exactMatch) {
      res.status(400).json({
        error: `Each jury point value must be used exactly once: ${expectedPoints.join(', ')}.`,
        code: 'INVALID_POINT_SCALE',
      });
      return;
    }

    const now = new Date().toISOString();
    const record: JuryVoteRecord = {
      id: existingIdx !== -1 ? db.juryVotes[existingIdx].id : generateId('jury'),
      fromCountryId,
      memberId: session.userId,
      voterUsername: session.username,
      voterNickname: session.nickname,
      allocations: cleanAllocations,
      submittedAt: existingIdx !== -1 ? db.juryVotes[existingIdx].submittedAt : now,
      updatedAt: existingIdx !== -1 ? now : undefined,
    };

    if (existingIdx !== -1) {
      db.juryVotes[existingIdx] = record;
    } else {
      db.juryVotes.push(record);
    }

    // Re-lock country after valid submission
    fromCountry.juryUnlocked = false;
    await store.save();

    broadcastStateUpdate('vote:jury');
    res.status(201).json({
      ok: true,
      vote: record,
    });
  } catch (err) {
    console.error('jury submit error:', err);
    res.status(500).json({
      error: 'Database failed to save jury votes. Please try again.',
      code: 'DATABASE_ERROR',
    });
  }
});

// ---------- Administrator Endpoints ----------
app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  res.json(store.buildAdminOverview());
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const nextSettings = sanitizeSettingsInput(req.body || {}, db.settings);

    if (nextSettings.teleMode === 'fixed') {
      const fixedSlice = nextSettings.teleFixedDistribution.slice(0, nextSettings.teleCountryCount);
      const sum = fixedSlice.reduce((a, b) => a + b, 0);
      if (fixedSlice.length !== nextSettings.teleCountryCount) {
        res.status(400).json({
          error: `Fixed televote distribution must have exactly ${nextSettings.teleCountryCount} values.`,
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      if (sum !== nextSettings.teleTotalPoints) {
        res.status(400).json({
          error: `Fixed televote values sum to ${sum}, but total points must equal ${nextSettings.teleTotalPoints}.`,
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      nextSettings.teleFixedDistribution = fixedSlice;
    }

    db.settings = nextSettings;
    await store.save();

    broadcastStateUpdate('settings:updated');
    res.json({ ok: true, settings: db.settings });
  } catch (err) {
    console.error('settings update error:', err);
    res.status(500).json({
      error: 'Settings could not be saved to the database.',
      code: 'DATABASE_ERROR',
    });
  }
});

app.post('/api/admin/countries', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const code = String(req.body?.code || '').trim().toUpperCase().slice(0, 4);
    const nameEn = String(req.body?.nameEn || '').trim().slice(0, 60);
    const nameUk = String(req.body?.nameUk || nameEn).trim().slice(0, 60);
    const artist = String(req.body?.artist || '').trim().slice(0, 80);
    const nickname = String(req.body?.nickname || artist).trim().slice(0, 50);
    const songTitle = String(req.body?.songTitle || '').trim().slice(0, 100);

    if (!code || !nameEn || !artist || !songTitle) {
      res.status(400).json({
        error: 'Please fill in country code, country name, artist, and song title.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const baseId = code.toLowerCase().replace(/[^a-z0-9]/g, '') || generateId('c');
    const id = db.countries.some((c) => c.id === baseId) ? generateId(baseId) : baseId;
    const maxOrder = db.countries.reduce((max, c) => Math.max(max, c.runningOrder), 0);

    const entry: CountryEntry = {
      id,
      code,
      nameEn,
      nameUk,
      artist,
      nickname,
      songTitle,
      duration: String(req.body?.duration || '03:00').trim().slice(0, 10),
      runningOrder: Number(req.body?.runningOrder) || maxOrder + 1,
      performanceInfo: String(req.body?.performanceInfo || '').trim().slice(0, 320),
      performanceInfoUk: String(req.body?.performanceInfoUk || req.body?.performanceInfo || '')
        .trim()
        .slice(0, 320),
      curatorId: req.body?.curatorId ? String(req.body.curatorId).trim() : undefined,
      juryUnlocked: false,
      imageUrl: sanitizeSafeUrl(String(req.body?.imageUrl || '')) || undefined,
    };

    db.countries.push(entry);
    await store.save();

    broadcastStateUpdate('country:created');
    res.status(201).json({ ok: true, country: entry });
  } catch (err) {
    console.error('country create error:', err);
    res.status(500).json({ error: 'Database failed to add country.', code: 'DATABASE_ERROR' });
  }
});

app.put('/api/admin/countries/:id', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const country = db.countries.find((c) => c.id === req.params.id);
    if (!country) {
      res.status(404).json({ error: 'Country not found.', code: 'NOT_FOUND' });
      return;
    }

    if (req.body?.code) country.code = String(req.body.code).trim().toUpperCase().slice(0, 4);
    if (req.body?.nameEn) country.nameEn = String(req.body.nameEn).trim().slice(0, 60);
    if (req.body?.nameUk !== undefined) country.nameUk = String(req.body.nameUk).trim().slice(0, 60);
    if (req.body?.artist) country.artist = String(req.body.artist).trim().slice(0, 80);
    if (req.body?.nickname !== undefined) country.nickname = String(req.body.nickname).trim().slice(0, 50);
    if (req.body?.songTitle) country.songTitle = String(req.body.songTitle).trim().slice(0, 100);
    if (req.body?.duration !== undefined) country.duration = String(req.body.duration).trim().slice(0, 10);
    if (req.body?.runningOrder !== undefined) {
      country.runningOrder = Math.max(1, Math.floor(Number(req.body.runningOrder) || country.runningOrder));
    }
    if (req.body?.performanceInfo !== undefined) {
      country.performanceInfo = String(req.body.performanceInfo).trim().slice(0, 320);
    }
    if (req.body?.performanceInfoUk !== undefined) {
      country.performanceInfoUk = String(req.body.performanceInfoUk).trim().slice(0, 320);
    }
    if (req.body?.curatorId !== undefined) {
      country.curatorId = req.body.curatorId ? String(req.body.curatorId).trim() : undefined;
    }
    if (req.body?.juryUnlocked !== undefined) {
      country.juryUnlocked = Boolean(req.body.juryUnlocked);
    }
    if (req.body?.imageUrl !== undefined) {
      country.imageUrl = sanitizeSafeUrl(String(req.body.imageUrl)) || undefined;
    }

    await store.save();
    broadcastStateUpdate('country:updated');
    res.json({ ok: true, country });
  } catch (err) {
    console.error('country update error:', err);
    res.status(500).json({ error: 'Database failed to update country.', code: 'DATABASE_ERROR' });
  }
});

app.delete('/api/admin/countries/:id', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const id = req.params.id;
    const exists = db.countries.some((c) => c.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Country not found.', code: 'NOT_FOUND' });
      return;
    }

    db.countries = db.countries.filter((c) => c.id !== id);
    db.juryVotes = db.juryVotes.filter((v) => v.fromCountryId !== id);
    for (const m of db.members) {
      m.assignedCountryIds = m.assignedCountryIds.filter((cid) => cid !== id);
    }

    await store.save();
    broadcastStateUpdate('country:deleted');
    res.json({ ok: true });
  } catch (err) {
    console.error('country delete error:', err);
    res.status(500).json({ error: 'Database failed to delete country.', code: 'DATABASE_ERROR' });
  }
});

// Members (Jury & Curators)
app.post('/api/admin/members', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const role = req.body?.role === 'curator' ? 'curator' : 'jury';
    const fullName = String(req.body?.fullName || '').trim().slice(0, 80);
    const username = String(req.body?.username || '').trim().slice(0, 40);
    const nickname = String(req.body?.nickname || fullName || username).trim().slice(0, 50);
    const password = String(req.body?.password || '');

    if (!fullName || !username || password.length < 4) {
      res.status(400).json({
        error: 'Full name, username, and a password (at least 4 characters) are required.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    if (db.members.some((m) => m.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({
        error: 'That username is already in use.',
        code: 'DUPLICATE_USERNAME',
      });
      return;
    }

    const validCountryIds = new Set(db.countries.map((c) => c.id));
    const assignedCountryIds = Array.isArray(req.body?.assignedCountryIds)
      ? Array.from(
          new Set(
            req.body.assignedCountryIds
              .map((id: unknown) => String(id).trim())
              .filter((id: string) => validCountryIds.has(id))
          )
        )
      : [];

    const assignedJuryIds = Array.isArray(req.body?.assignedJuryIds)
      ? Array.from(
          new Set(
            req.body.assignedJuryIds
              .map((id: unknown) => String(id).trim())
              .filter((id: string) => db.members.some((m) => m.id === id && m.role === 'jury'))
          )
        )
      : [];

    const member: MemberAccount = {
      id: generateId(role),
      role,
      fullName,
      username,
      nickname,
      passwordHash: hashPassword(password),
      assignedCountryIds: assignedCountryIds as string[],
      assignedJuryIds: assignedJuryIds as string[],
      active: req.body?.active !== false,
      notes: String(req.body?.notes || '').trim().slice(0, 240),
      createdAt: new Date().toISOString(),
    };

    db.members.push(member);

    if (role === 'curator') {
      for (const cid of member.assignedCountryIds) {
        const c = db.countries.find((item) => item.id === cid);
        if (c) c.curatorId = member.id;
      }
    }

    await store.save();
    broadcastStateUpdate('member:created');
    res.status(201).json({ ok: true, member: sanitizeMember(member) });
  } catch (err) {
    console.error('member create error:', err);
    res.status(500).json({ error: 'Database failed to create account.', code: 'DATABASE_ERROR' });
  }
});

app.put('/api/admin/members/:id', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member account not found.', code: 'NOT_FOUND' });
      return;
    }

    if (req.body?.role === 'jury' || req.body?.role === 'curator') {
      member.role = req.body.role;
    }
    if (req.body?.fullName) member.fullName = String(req.body.fullName).trim().slice(0, 80);
    if (req.body?.username) {
      const nextUser = String(req.body.username).trim().slice(0, 40);
      const conflict = db.members.some(
        (m) => m.id !== member.id && m.username.toLowerCase() === nextUser.toLowerCase()
      );
      if (conflict) {
        res.status(409).json({ error: 'Username is already taken by another account.', code: 'DUPLICATE_USERNAME' });
        return;
      }
      member.username = nextUser;
    }
    if (req.body?.nickname !== undefined) member.nickname = String(req.body.nickname).trim().slice(0, 50);
    if (req.body?.password && String(req.body.password).length >= 4) {
      member.passwordHash = hashPassword(String(req.body.password));
    }
    if (req.body?.active !== undefined) {
      member.active = Boolean(req.body.active);
      if (!member.active) store.revokeMemberSessions(member.id);
    }
    if (req.body?.notes !== undefined) member.notes = String(req.body.notes).trim().slice(0, 240);

    if (Array.isArray(req.body?.assignedCountryIds)) {
      const validCountryIds = new Set(db.countries.map((c) => c.id));
      member.assignedCountryIds = Array.from(
        new Set(
          req.body.assignedCountryIds
            .map((id: unknown) => String(id).trim())
            .filter((id: string) => validCountryIds.has(id))
        )
      ) as string[];

      if (member.role === 'curator') {
        for (const c of db.countries) {
          if (member.assignedCountryIds.includes(c.id)) {
            c.curatorId = member.id;
          } else if (c.curatorId === member.id) {
            c.curatorId = undefined;
          }
        }
      }
    }

    if (Array.isArray(req.body?.assignedJuryIds)) {
      member.assignedJuryIds = Array.from(
        new Set(
          req.body.assignedJuryIds
            .map((id: unknown) => String(id).trim())
            .filter((id: string) => db.members.some((m) => m.id === id && m.role === 'jury'))
        )
      ) as string[];
    }

    await store.save();
    broadcastStateUpdate('member:updated');
    res.json({ ok: true, member: sanitizeMember(member) });
  } catch (err) {
    console.error('member update error:', err);
    res.status(500).json({ error: 'Database failed to update account.', code: 'DATABASE_ERROR' });
  }
});

app.delete('/api/admin/members/:id', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const id = req.params.id;
    db.members = db.members.filter((m) => m.id !== id);
    for (const c of db.countries) {
      if (c.curatorId === id) c.curatorId = undefined;
    }
    for (const m of db.members) {
      m.assignedJuryIds = m.assignedJuryIds.filter((jid) => jid !== id);
    }
    store.revokeMemberSessions(id);
    await store.save();
    broadcastStateUpdate('member:deleted');
    res.json({ ok: true });
  } catch (err) {
    console.error('member delete error:', err);
    res.status(500).json({ error: 'Database failed to delete account.', code: 'DATABASE_ERROR' });
  }
});

// Voting Codes
app.post('/api/admin/codes/generate', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const count = Math.max(1, Math.min(200, Math.floor(Number(req.body?.count) || 1)));
    const label = String(req.body?.label || '').trim().slice(0, 60);
    const homeCountryId =
      req.body?.homeCountryId && db.countries.some((c) => c.id === req.body.homeCountryId)
        ? String(req.body.homeCountryId)
        : undefined;
    const customCode = req.body?.customCode ? normalizeCode(String(req.body.customCode)) : '';

    const created: VotingCodeRecord[] = [];
    const now = new Date().toISOString();

    if (customCode) {
      if (db.codes.some((c) => normalizeCode(c.code) === customCode)) {
        res.status(409).json({
          error: 'That custom voting code already exists.',
          code: 'DUPLICATE_CODE',
        });
        return;
      }
      const rec: VotingCodeRecord = {
        code: customCode,
        label: label || 'Custom Viewer Code',
        homeCountryId,
        used: false,
        createdAt: now,
      };
      db.codes.push(rec);
      created.push(rec);
    } else {
      for (let i = 0; i < count; i++) {
        let code = generateVotingCode();
        while (db.codes.some((c) => c.code === code)) {
          code = generateVotingCode();
        }
        const rec: VotingCodeRecord = {
          code,
          label: label || 'Televote Batch',
          homeCountryId,
          used: false,
          createdAt: now,
        };
        db.codes.push(rec);
        created.push(rec);
      }
    }

    await store.save();
    res.status(201).json({ ok: true, created });
  } catch (err) {
    console.error('code generate error:', err);
    res.status(500).json({ error: 'Database failed to generate voting codes.', code: 'DATABASE_ERROR' });
  }
});

app.post('/api/admin/codes/revoke', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const code = normalizeCode(req.body?.code);
    const rec = db.codes.find((c) => normalizeCode(c.code) === code);
    if (!rec) {
      res.status(404).json({ error: 'Voting code not found.', code: 'NOT_FOUND' });
      return;
    }
    rec.revoked = Boolean(req.body?.revoked ?? true);
    await store.save();
    res.json({ ok: true, code: rec });
  } catch (err) {
    console.error('code revoke error:', err);
    res.status(500).json({ error: 'Database failed to update voting code.', code: 'DATABASE_ERROR' });
  }
});

app.delete('/api/admin/codes/:code', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const target = normalizeCode(req.params.code);
    db.codes = db.codes.filter((c) => normalizeCode(c.code) !== target);
    await store.save();
    res.json({ ok: true });
  } catch (err) {
    console.error('code delete error:', err);
    res.status(500).json({ error: 'Database failed to delete voting code.', code: 'DATABASE_ERROR' });
  }
});

// Vote Controls
app.post('/api/admin/votes/unlock-jury', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const country = db.countries.find((c) => c.id === req.body?.countryId);
    if (!country) {
      res.status(404).json({ error: 'Country not found.', code: 'NOT_FOUND' });
      return;
    }
    country.juryUnlocked = Boolean(req.body?.unlocked ?? true);
    await store.save();
    broadcastStateUpdate('jury:unlock');
    res.json({ ok: true, countryId: country.id, unlocked: country.juryUnlocked });
  } catch (err) {
    console.error('unlock-jury error:', err);
    res.status(500).json({ error: 'Failed to update jury lock status.', code: 'DATABASE_ERROR' });
  }
});

app.delete('/api/admin/votes/jury/:id', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const target = db.juryVotes.find((v) => v.id === req.params.id);
    db.juryVotes = db.juryVotes.filter((v) => v.id !== req.params.id);
    if (target) {
      const c = db.countries.find((item) => item.id === target.fromCountryId);
      if (c) c.juryUnlocked = false;
    }
    await store.save();
    broadcastStateUpdate('vote:deleted');
    res.json({ ok: true });
  } catch (err) {
    console.error('delete jury vote error:', err);
    res.status(500).json({ error: 'Failed to delete jury ballot.', code: 'DATABASE_ERROR' });
  }
});

app.delete('/api/admin/votes/tele/:id', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    db.teleVotes = db.teleVotes.filter((v) => v.id !== req.params.id);
    await store.save();
    broadcastStateUpdate('vote:deleted');
    res.json({ ok: true });
  } catch (err) {
    console.error('delete tele vote error:', err);
    res.status(500).json({ error: 'Failed to delete televote ballot.', code: 'DATABASE_ERROR' });
  }
});

// Archive & Reset
app.post('/api/admin/contest/archive', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const title =
      String(req.body?.title || `${db.settings.contestName} — ${db.settings.contestYear}`)
        .trim()
        .slice(0, 100);

    const countries = [...db.countries].sort((a, b) => a.runningOrder - b.runningOrder);
    const { leaderboard, winner } = computeLeaderboard(
      countries,
      db.juryVotes,
      db.teleVotes,
      db.settings.juryPoints
    );

    if (!winner) {
      res.status(400).json({
        error: 'Cannot archive contest results before any votes have been cast.',
        code: 'NO_VOTES',
      });
      return;
    }

    const archive: ArchiveEntry = {
      id: generateId('arch'),
      title,
      contestName: db.settings.contestName,
      contestYear: db.settings.contestYear,
      hostCity: db.settings.hostCity,
      hostCountry: db.settings.hostCountry,
      archivedAt: new Date().toISOString(),
      winnerCountryId: winner.country.id,
      winnerNameEn: winner.country.nameEn,
      winnerNameUk: winner.country.nameUk,
      winnerCode: winner.country.code,
      winnerArtist: winner.country.artist,
      winnerSong: winner.country.songTitle,
      winnerTotalPoints: winner.totalPoints,
      standings: leaderboard.map((row) => ({
        rank: row.rank,
        countryId: row.country.id,
        code: row.country.code,
        nameEn: row.country.nameEn,
        nameUk: row.country.nameUk,
        artist: row.country.artist,
        songTitle: row.country.songTitle,
        juryPoints: row.juryPoints,
        telePoints: row.telePoints,
        totalPoints: row.totalPoints,
      })),
      juryBallotsCount: db.juryVotes.length,
      teleBallotsCount: db.teleVotes.length,
    };

    db.archives.push(archive);
    await store.save();
    broadcastStateUpdate('archive:created');
    res.status(201).json({ ok: true, archive });
  } catch (err) {
    console.error('archive error:', err);
    res.status(500).json({ error: 'Failed to archive contest results.', code: 'DATABASE_ERROR' });
  }
});

app.delete('/api/admin/contest/archive/:id', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    db.archives = db.archives.filter((a) => a.id !== req.params.id);
    await store.save();
    broadcastStateUpdate('archive:deleted');
    res.json({ ok: true });
  } catch (err) {
    console.error('archive delete error:', err);
    res.status(500).json({ error: 'Failed to delete archived contest.', code: 'DATABASE_ERROR' });
  }
});

app.post('/api/admin/contest/reset', requireAdmin, async (req, res) => {
  try {
    const db = store.getData();
    const scope = String(req.body?.scope || 'votes');

    if (scope === 'jury' || scope === 'votes' || scope === 'all') {
      db.juryVotes = [];
      for (const c of db.countries) c.juryUnlocked = false;
    }
    if (scope === 'tele' || scope === 'votes' || scope === 'all') {
      db.teleVotes = [];
      for (const code of db.codes) {
        code.used = false;
        code.usedAt = undefined;
      }
    }
    if (scope === 'codes' || scope === 'all') {
      db.codes = [];
    }

    await store.save();
    broadcastStateUpdate('contest:reset');
    res.json({ ok: true, scope });
  } catch (err) {
    console.error('reset error:', err);
    res.status(500).json({ error: 'Failed to reset contest data.', code: 'DATABASE_ERROR' });
  }
});

app.get('/api/admin/export', requireAdmin, (_req, res) => {
  const db = store.getData();
  const safeDump = {
    exportedAt: new Date().toISOString(),
    settings: db.settings,
    countries: db.countries,
    members: db.members.map(sanitizeMember),
    juryVotes: db.juryVotes,
    teleVotes: db.teleVotes,
    codes: db.codes,
    archives: db.archives,
  };
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="starvision-09-backup.json"');
  res.send(JSON.stringify(safeDump, null, 2));
});

// Unknown API route handler
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
});

// ---------- Vite Dev / Static Prod Server ----------
async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distPath, 'index.html'));

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`STAR VISION 09 server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start STAR VISION 09 server:', err);
  process.exit(1);
});
