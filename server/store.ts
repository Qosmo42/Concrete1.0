import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_COUNTRIES,
  DEFAULT_SETTINGS,
  DEFAULT_TELE_FIXED_60_8,
} from '../src/shared/defaults';
import {
  AdminOverviewPayload,
  ArchiveEntry,
  AuthSession,
  ContestSettings,
  CountryEntry,
  CountryStatistics,
  HistoryLogEntry,
  JuryVoteRecord,
  MemberAccount,
  PublicMemberSummary,
  PublicStatePayload,
  TeleVoteRecord,
  VotingCodeRecord,
} from '../src/shared/types';
import { computeLeaderboard, sanitizeHexColor, sanitizeSafeUrl } from '../src/shared/scoring';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'starvision-db.json');

export interface DatabaseSchema {
  version: number;
  adminAuth: {
    username: string;
    fullName: string;
    passwordHash: string;
    claimedAt: string;
  } | null;
  settings: ContestSettings;
  countries: CountryEntry[];
  members: MemberAccount[];
  juryVotes: JuryVoteRecord[];
  teleVotes: TeleVoteRecord[];
  codes: VotingCodeRecord[];
  archives: ArchiveEntry[];
}

interface StoredSession extends AuthSession {
  expiresAt: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

function createInitialDb(): DatabaseSchema {
  return {
    version: 1,
    adminAuth: null,
    settings: structuredClone(DEFAULT_SETTINGS),
    countries: structuredClone(DEFAULT_COUNTRIES),
    members: [],
    juryVotes: [],
    teleVotes: [],
    codes: [],
    archives: [],
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function safeComparePlaintext(input: string, secret: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function generateVotingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const block = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `SV09-${block(4)}-${block(4)}`;
}

function maskCode(code: string): string {
  if (!code || code.length < 6) return '****';
  return `${code.slice(0, 5)}••••-${code.slice(-4)}`;
}

export function sanitizeMember(member: MemberAccount): PublicMemberSummary {
  const { passwordHash: _ignored, ...rest } = member;
  return rest;
}

export function sanitizeSettingsInput(
  incoming: Partial<ContestSettings>,
  current: ContestSettings
): ContestSettings {
  const safeStr = (val: unknown, fallback: string, maxLen = 200) =>
    typeof val === 'string' ? val.trim().slice(0, maxLen) : fallback;

  const colors = incoming.colors || current.colors;
  const effects = incoming.effects || current.effects;

  const juryPoints = Array.isArray(incoming.juryPoints)
    ? incoming.juryPoints
        .map((n) => Math.floor(Number(n)))
        .filter((n) => Number.isFinite(n) && n > 0 && n <= 100)
        .slice(0, 20)
    : current.juryPoints;

  const finalJuryPoints = juryPoints.length > 0 ? juryPoints : current.juryPoints;

  const teleCountryCount =
    incoming.teleCountryCount !== undefined
      ? Math.max(1, Math.min(20, Math.floor(Number(incoming.teleCountryCount) || 8)))
      : current.teleCountryCount;

  const teleTotalPoints =
    incoming.teleTotalPoints !== undefined
      ? Math.max(teleCountryCount, Math.min(500, Math.floor(Number(incoming.teleTotalPoints) || 60)))
      : current.teleTotalPoints;

  const teleMode =
    incoming.teleMode === 'fixed' || incoming.teleMode === 'flexible'
      ? incoming.teleMode
      : current.teleMode;

  let teleFixedDistribution = Array.isArray(incoming.teleFixedDistribution)
    ? incoming.teleFixedDistribution
        .map((n) => Math.floor(Number(n)))
        .filter((n) => Number.isFinite(n) && n > 0)
    : current.teleFixedDistribution;

  if (teleFixedDistribution.length === 0) {
    teleFixedDistribution = [...DEFAULT_TELE_FIXED_60_8];
  }

  const themePreset =
    incoming.themePreset === 'christmas' ||
    incoming.themePreset === 'newyear' ||
    incoming.themePreset === 'classic'
      ? incoming.themePreset
      : current.themePreset;

  const fontPairing =
    incoming.fontPairing === 'cinzel-jakarta' ||
    incoming.fontPairing === 'playfair-dm' ||
    incoming.fontPairing === 'outfit-manrope'
      ? incoming.fontPairing
      : current.fontPairing;

  return {
    contestName: safeStr(incoming.contestName, current.contestName, 80),
    mainTitle: safeStr(incoming.mainTitle, current.mainTitle, 120),
    slogan: safeStr(incoming.slogan, current.slogan, 160),
    sloganUk: safeStr(incoming.sloganUk, current.sloganUk, 160),
    hostCity: safeStr(incoming.hostCity, current.hostCity, 80),
    hostCityUk: safeStr(incoming.hostCityUk, current.hostCityUk, 80),
    hostCountry: safeStr(incoming.hostCountry, current.hostCountry, 80),
    hostCountryUk: safeStr(incoming.hostCountryUk, current.hostCountryUk, 80),
    hostCountryCode: safeStr(incoming.hostCountryCode, current.hostCountryCode, 4).toUpperCase(),
    contestYear: safeStr(incoming.contestYear, current.contestYear, 12),
    customLogoUrl:
      incoming.customLogoUrl !== undefined
        ? sanitizeSafeUrl(String(incoming.customLogoUrl))
        : current.customLogoUrl,
    backgroundImageUrl:
      incoming.backgroundImageUrl !== undefined
        ? sanitizeSafeUrl(String(incoming.backgroundImageUrl)) || current.backgroundImageUrl
        : current.backgroundImageUrl,
    headerNote: safeStr(incoming.headerNote, current.headerNote, 80),
    footerText: safeStr(incoming.footerText, current.footerText, 240),
    themePreset,
    fontPairing,
    colors: {
      background: sanitizeHexColor(colors.background, current.colors.background),
      surface: sanitizeHexColor(colors.surface, current.colors.surface),
      surfaceAlt: sanitizeHexColor(colors.surfaceAlt, current.colors.surfaceAlt),
      primary: sanitizeHexColor(colors.primary, current.colors.primary),
      secondary: sanitizeHexColor(colors.secondary, current.colors.secondary),
      accent: sanitizeHexColor(colors.accent, current.colors.accent),
      text: sanitizeHexColor(colors.text, current.colors.text),
      mutedText: sanitizeHexColor(colors.mutedText, current.colors.mutedText),
      buttonBg: sanitizeHexColor(colors.buttonBg, current.colors.buttonBg),
      buttonText: sanitizeHexColor(colors.buttonText, current.colors.buttonText),
      border: sanitizeHexColor(colors.border, current.colors.border),
    },
    effects: {
      snowEnabled: Boolean(effects.snowEnabled),
      lightsEnabled: Boolean(effects.lightsEnabled),
      ornamentsEnabled: Boolean(effects.ornamentsEnabled),
      glowEnabled: Boolean(effects.glowEnabled),
    },
    juryOpen: incoming.juryOpen !== undefined ? Boolean(incoming.juryOpen) : current.juryOpen,
    teleOpen: incoming.teleOpen !== undefined ? Boolean(incoming.teleOpen) : current.teleOpen,
    juryDeadline: safeStr(incoming.juryDeadline, current.juryDeadline, 40),
    teleDeadline: safeStr(incoming.teleDeadline, current.teleDeadline, 40),
    juryPoints: finalJuryPoints,
    teleTotalPoints,
    teleCountryCount,
    teleMode,
    teleFixedDistribution,
    teleRestrictOwnCountry:
      incoming.teleRestrictOwnCountry !== undefined
        ? Boolean(incoming.teleRestrictOwnCountry)
        : current.teleRestrictOwnCountry,
    resultsPublic:
      incoming.resultsPublic !== undefined ? Boolean(incoming.resultsPublic) : current.resultsPublic,
  };
}

class StarVisionStore {
  private db: DatabaseSchema;
  private sessions = new Map<string, StoredSession>();
  private writeChain: Promise<void> = Promise.resolve();

  constructor() {
    this.db = this.loadFromDisk();
  }

  private loadFromDisk(): DatabaseSchema {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!fs.existsSync(DB_FILE)) {
        const initial = createInitialDb();
        this.writeAtomicSync(initial);
        return initial;
      }
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      return {
        version: 1,
        adminAuth: parsed.adminAuth ?? null,
        settings: {
          ...structuredClone(DEFAULT_SETTINGS),
          ...(parsed.settings || {}),
          colors: {
            ...structuredClone(DEFAULT_SETTINGS.colors),
            ...(parsed.settings?.colors || {}),
          },
          effects: {
            ...structuredClone(DEFAULT_SETTINGS.effects),
            ...(parsed.settings?.effects || {}),
          },
        },
        countries: Array.isArray(parsed.countries)
          ? parsed.countries
          : structuredClone(DEFAULT_COUNTRIES),
        members: Array.isArray(parsed.members) ? parsed.members : [],
        juryVotes: Array.isArray(parsed.juryVotes) ? parsed.juryVotes : [],
        teleVotes: Array.isArray(parsed.teleVotes) ? parsed.teleVotes : [],
        codes: Array.isArray(parsed.codes) ? parsed.codes : [],
        archives: Array.isArray(parsed.archives) ? parsed.archives : [],
      };
    } catch (err) {
      console.error('Failed to load database file, initializing clean state:', err);
      const initial = createInitialDb();
      this.writeAtomicSync(initial);
      return initial;
    }
  }

  private writeAtomicSync(data: DatabaseSchema) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  async save(): Promise<void> {
    const snapshot = JSON.stringify(this.db, null, 2);
    this.writeChain = this.writeChain.then(async () => {
      if (!fs.existsSync(DATA_DIR)) {
        await fs.promises.mkdir(DATA_DIR, { recursive: true });
      }
      const tmpFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
      await fs.promises.writeFile(tmpFile, snapshot, 'utf8');
      await fs.promises.rename(tmpFile, DB_FILE);
    });
    return this.writeChain;
  }

  getData(): DatabaseSchema {
    return this.db;
  }

  getEnvAdminPasscode(): string {
    return (process.env.ADMIN_PASSCODE || '').trim();
  }

  isAdminSetupRequired(): boolean {
    return !this.getEnvAdminPasscode() && !this.db.adminAuth;
  }

  createSession(session: Omit<AuthSession, 'token'>): AuthSession {
    const token = crypto.randomBytes(32).toString('hex');
    const full: StoredSession = {
      ...session,
      token,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    this.sessions.set(token, full);
    const { expiresAt: _ignored, ...publicSession } = full;
    return publicSession;
  }

  getSession(token: string | undefined): AuthSession | null {
    if (!token) return null;
    const stored = this.sessions.get(token);
    if (!stored) return null;
    if (stored.expiresAt < Date.now()) {
      this.sessions.delete(token);
      return null;
    }
    // Keep assignedCountryIds fresh for jury/curators
    if (stored.role === 'jury' || stored.role === 'curator') {
      const member = this.db.members.find((m) => m.id === stored.userId && m.active);
      if (!member) {
        this.sessions.delete(token);
        return null;
      }
      return {
        token: stored.token,
        role: member.role,
        userId: member.id,
        username: member.username,
        nickname: member.nickname,
        fullName: member.fullName,
        assignedCountryIds: [...member.assignedCountryIds],
      };
    }
    const { expiresAt: _ignored, ...publicSession } = stored;
    return publicSession;
  }

  deleteSession(token: string | undefined): void {
    if (!token) return;
    this.sessions.delete(token);
  }

  revokeMemberSessions(memberId: string): void {
    for (const [token, sess] of this.sessions.entries()) {
      if (sess.userId === memberId) {
        this.sessions.delete(token);
      }
    }
  }

  buildPublicState(): PublicStatePayload {
    const countries = [...this.db.countries].sort((a, b) => a.runningOrder - b.runningOrder);
    const { leaderboard, winner, matrix } = computeLeaderboard(
      countries,
      this.db.juryVotes,
      this.db.teleVotes,
      this.db.settings.juryPoints
    );

    const submittedJuryCountryIds = Array.from(
      new Set(this.db.juryVotes.map((v) => v.fromCountryId))
    );

    const totalPointsAwarded = leaderboard.reduce((acc, row) => acc + row.totalPoints, 0);

    // Strip internal curator/unlock fields from public view? Keep juryUnlocked only as boolean
    const publicCountries = countries.map((c) => ({
      ...c,
      curatorId: undefined,
    }));

    return {
      settings: this.db.settings,
      countries: publicCountries,
      leaderboard: this.db.settings.resultsPublic
        ? leaderboard
        : leaderboard.map((r) => ({
            ...r,
            juryPoints: 0,
            telePoints: 0,
            totalPoints: 0,
            juryVotesCount: 0,
            teleVotesCount: 0,
            topScoreCount: 0,
          })),
      winner: this.db.settings.resultsPublic ? winner : null,
      matrix: this.db.settings.resultsPublic ? matrix : [],
      submittedJuryCountryIds,
      stats: {
        totalCountries: countries.length,
        juryBallotsSubmitted: this.db.juryVotes.length,
        teleBallotsSubmitted: this.db.teleVotes.length,
        totalPointsAwarded: this.db.settings.resultsPublic ? totalPointsAwarded : 0,
      },
      archives: [...this.db.archives].sort(
        (a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime()
      ),
      setupRequired: this.isAdminSetupRequired(),
      serverTime: new Date().toISOString(),
    };
  }

  buildAdminOverview(): AdminOverviewPayload {
    const countries = [...this.db.countries].sort((a, b) => a.runningOrder - b.runningOrder);
    const countryMap = new Map(countries.map((c) => [c.id, c]));
    const members = this.db.members.map(sanitizeMember);

    const history: HistoryLogEntry[] = [];
    const statsMap = new Map<string, CountryStatistics>();

    for (const country of countries) {
      statsMap.set(country.id, {
        country,
        totalVotesReceived: 0,
        juryVotesReceived: 0,
        teleVotesReceived: 0,
        juryPoints: 0,
        telePoints: 0,
        totalPoints: 0,
        averagePointsPerVote: 0,
        voters: [],
      });
    }

    for (const vote of this.db.juryVotes) {
      const fromCountry = countryMap.get(vote.fromCountryId);
      const fromLabel = fromCountry ? `${fromCountry.nameEn} Jury` : vote.fromCountryId;
      for (const alloc of vote.allocations) {
        const target = countryMap.get(alloc.countryId);
        const stat = statsMap.get(alloc.countryId);
        if (!target || !stat) continue;
        stat.juryVotesReceived += 1;
        stat.totalVotesReceived += 1;
        stat.juryPoints += alloc.points;
        stat.totalPoints += alloc.points;
        stat.voters.push({
          type: 'jury',
          voterName: vote.voterUsername,
          voterNickname: vote.voterNickname,
          source: fromLabel,
          points: alloc.points,
          submittedAt: vote.updatedAt || vote.submittedAt,
        });
        history.push({
          id: `${vote.id}_${alloc.countryId}`,
          type: 'jury',
          voterUsername: vote.voterUsername,
          voterNickname: vote.voterNickname,
          fromSource: fromLabel,
          toCountryId: target.id,
          toCountryCode: target.code,
          toCountryNameEn: target.nameEn,
          toCountryNameUk: target.nameUk,
          points: alloc.points,
          submittedAt: vote.updatedAt || vote.submittedAt,
        });
      }
    }

    for (const vote of this.db.teleVotes) {
      const home = vote.homeCountryId ? countryMap.get(vote.homeCountryId) : null;
      const sourceLabel = home
        ? `${home.nameEn} (${maskCode(vote.code)})`
        : maskCode(vote.code);
      for (const alloc of vote.allocations) {
        const target = countryMap.get(alloc.countryId);
        const stat = statsMap.get(alloc.countryId);
        if (!target || !stat) continue;
        stat.teleVotesReceived += 1;
        stat.totalVotesReceived += 1;
        stat.telePoints += alloc.points;
        stat.totalPoints += alloc.points;
        stat.voters.push({
          type: 'televoting',
          voterName: vote.voterLabel || 'Viewer',
          voterNickname: maskCode(vote.code),
          source: sourceLabel,
          points: alloc.points,
          submittedAt: vote.submittedAt,
        });
        history.push({
          id: `${vote.id}_${alloc.countryId}`,
          type: 'televoting',
          voterUsername: vote.voterLabel || 'Viewer',
          voterNickname: maskCode(vote.code),
          fromSource: sourceLabel,
          toCountryId: target.id,
          toCountryCode: target.code,
          toCountryNameEn: target.nameEn,
          toCountryNameUk: target.nameUk,
          points: alloc.points,
          submittedAt: vote.submittedAt,
        });
      }
    }

    const statistics = Array.from(statsMap.values())
      .map((s) => ({
        ...s,
        averagePointsPerVote:
          s.totalVotesReceived > 0
            ? Math.round((s.totalPoints / s.totalVotesReceived) * 10) / 10
            : 0,
        voters: s.voters.sort(
          (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
        ),
      }))
      .sort((a, b) => b.totalPoints - a.totalPoints);

    history.sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    );

    const countryAssignments = countries.map((country) => {
      const curator =
        members.find(
          (m) =>
            m.role === 'curator' &&
            (m.id === country.curatorId || m.assignedCountryIds.includes(country.id))
        ) || null;
      const juryMembers = members.filter(
        (m) => m.role === 'jury' && m.assignedCountryIds.includes(country.id)
      );
      const submittedVote = this.db.juryVotes.find((v) => v.fromCountryId === country.id);
      return {
        countryId: country.id,
        code: country.code,
        nameEn: country.nameEn,
        nameUk: country.nameUk,
        curator,
        juryMembers,
        submitted: Boolean(submittedVote),
        unlocked: Boolean(country.juryUnlocked),
        submittedAt: submittedVote?.updatedAt || submittedVote?.submittedAt,
        submittedBy: submittedVote ? `${submittedVote.voterNickname} (@${submittedVote.voterUsername})` : undefined,
      };
    });

    const curatorSummaries = members
      .filter((m) => m.role === 'curator')
      .map((curator) => {
        const assignedCountries = countries.filter(
          (c) => c.curatorId === curator.id || curator.assignedCountryIds.includes(c.id)
        );
        const assignedIds = new Set(assignedCountries.map((c) => c.id));
        const assignedJuryMembers = members.filter(
          (m) =>
            m.role === 'jury' &&
            (curator.assignedJuryIds.includes(m.id) ||
              m.assignedCountryIds.some((cid) => assignedIds.has(cid)))
        );
        const submittedVotes = this.db.juryVotes.filter((v) => assignedIds.has(v.fromCountryId));
        return {
          curator,
          assignedCountries,
          assignedJuryMembers,
          submittedCount: submittedVotes.length,
          totalCountries: assignedCountries.length,
          submittedVotes,
        };
      });

    return {
      members,
      codes: [...this.db.codes].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      juryVotes: [...this.db.juryVotes].sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      ),
      teleVotes: [...this.db.teleVotes].sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      ),
      statistics,
      history,
      countryAssignments,
      curatorSummaries,
    };
  }
}

export const store = new StarVisionStore();
