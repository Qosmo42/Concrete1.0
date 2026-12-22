import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { UserMembership, MembershipLogEntry } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_DIR = join(__dirname, '..', 'db');
const MEMBERSHIPS_FILE = join(DB_DIR, 'memberships.json');
const LOGS_FILE = join(DB_DIR, 'membership_logs.json');

interface MembershipsData {
    memberships: Record<string, UserMembership>;
}

interface LogsData {
    logs: MembershipLogEntry[];
}

function ensureDb(): void {
    if (!existsSync(DB_DIR)) {
        mkdirSync(DB_DIR, { recursive: true });
    }
    if (!existsSync(MEMBERSHIPS_FILE)) {
        const init: MembershipsData = { memberships: {} };
        writeFileSync(MEMBERSHIPS_FILE, JSON.stringify(init, null, 2), 'utf-8');
    }
    if (!existsSync(LOGS_FILE)) {
        const init: LogsData = { logs: [] };
        writeFileSync(LOGS_FILE, JSON.stringify(init, null, 2), 'utf-8');
    }
}

export class MembershipRepository {
    private static readData(): MembershipsData {
        ensureDb();
        try {
            const raw = readFileSync(MEMBERSHIPS_FILE, 'utf-8');
            return JSON.parse(raw) as MembershipsData;
        } catch {
            return { memberships: {} };
        }
    }

    private static writeData(data: MembershipsData): void {
        ensureDb();
        writeFileSync(MEMBERSHIPS_FILE, JSON.stringify(data, null, 2), 'utf-8');
    }

    public static getMembership(userId: string): UserMembership | null {
        const data = this.readData();
        return data.memberships[userId] ?? null;
    }

    public static saveMembership(membership: UserMembership): void {
        const data = this.readData();
        data.memberships[membership.userId] = membership;
        this.writeData(data);
    }

    public static deleteMembership(userId: string): boolean {
        const data = this.readData();
        if (!data.memberships[userId]) return false;
        delete data.memberships[userId];
        this.writeData(data);
        return true;
    }

    public static getAllMemberships(): UserMembership[] {
        const data = this.readData();
        return Object.values(data.memberships);
    }

    public static addLog(log: MembershipLogEntry): void {
        ensureDb();
        try {
            let logsData: LogsData = { logs: [] };
            if (existsSync(LOGS_FILE)) {
                logsData = JSON.parse(readFileSync(LOGS_FILE, 'utf-8')) as LogsData;
            }
            logsData.logs.unshift(log);
            if (logsData.logs.length > 1000) {
                logsData.logs = logsData.logs.slice(0, 1000);
            }
            writeFileSync(LOGS_FILE, JSON.stringify(logsData, null, 2), 'utf-8');
        } catch (e) {
            console.error('[MembershipRepository] Failed to save log:', e);
        }
    }

    public static getLogs(limit: number = 50): MembershipLogEntry[] {
        ensureDb();
        try {
            if (!existsSync(LOGS_FILE)) return [];
            const data = JSON.parse(readFileSync(LOGS_FILE, 'utf-8')) as LogsData;
            return data.logs.slice(0, limit);
        } catch {
            return [];
        }
    }
}
