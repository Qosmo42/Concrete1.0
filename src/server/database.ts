import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { BuildingView, ChatMessageView, InventoryItemView, Point, RelationshipStage, Surface, TileView, Volume } from "../shared/types.js";
import { quadraticCurve, WORLD_SIZE } from "./world.js";

export interface RoutineEntry extends Point {
  activity: string;
  duration: number;
}

export interface PawnRecord extends Point {
  id: string;
  isPlayer: boolean;
  officialName: string;
  descriptor: string;
  appearance: string;
  personality: string;
  speechStyle: string;
  color: string;
  introduced: boolean;
  activity: string;
  routine: RoutineEntry[];
  path: Point[];
  nextPlanAt: number;
  engagedUntil: number;
  waitingSince: number | null;
  followTargetId: string | null;
  note: string;
  relation: number;
  relationReason: string;
  romance: number;
  relationshipStage: RelationshipStage;
}

interface MemoryRow {
  id: number;
  content: string;
  created_at: number;
}

export interface DialogueRecord {
  id: number;
  members: string[];
  lastSpeakerId: string | null;
  topic: string | null;
  playerGoal: string | null;
  pendingAction: string | null;
  pendingActionTurn: number | null;
  updatedAt: number;
}

export interface ActionResult {
  ok: boolean;
  message: string;
  quantity?: number;
}

export class NovaDatabase {
  readonly db: DatabaseSync;

  constructor(filename: string) {
    mkdirSync(path.dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.migrate();
    this.seed();
    this.db.prepare("INSERT OR IGNORE INTO inventory (owner_id, item_id, quantity) VALUES ('mira', 'herb', 3)").run();
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS world_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1), tick INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS chunks (
        cx INTEGER NOT NULL, cy INTEGER NOT NULL, generated_at INTEGER NOT NULL,
        PRIMARY KEY (cx, cy)
      );
      CREATE TABLE IF NOT EXISTS tiles (
        x INTEGER NOT NULL, y INTEGER NOT NULL, cx INTEGER NOT NULL, cy INTEGER NOT NULL,
        walkable INTEGER NOT NULL, surface TEXT NOT NULL, poi TEXT,
        PRIMARY KEY (x, y)
      );
      CREATE TABLE IF NOT EXISTS world_curves (
        id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
        points TEXT NOT NULL, width REAL NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pawns (
        id TEXT PRIMARY KEY, is_player INTEGER NOT NULL, size REAL NOT NULL,
        x INTEGER NOT NULL, y INTEGER NOT NULL, official_name TEXT NOT NULL,
        descriptor TEXT NOT NULL, appearance TEXT NOT NULL, personality TEXT NOT NULL,
        speech_style TEXT NOT NULL, color TEXT NOT NULL, introduced INTEGER NOT NULL,
        activity TEXT NOT NULL, routine TEXT NOT NULL, path TEXT NOT NULL,
        next_plan_at INTEGER NOT NULL, engaged_until INTEGER NOT NULL,
        waiting_since INTEGER, follow_target TEXT
      );
      CREATE TABLE IF NOT EXISTS player_npc_notes (
        npc_id TEXT PRIMARY KEY REFERENCES pawns(id), note TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS npc_memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT, npc_id TEXT NOT NULL REFERENCES pawns(id),
        content TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS relations (
        from_id TEXT NOT NULL REFERENCES pawns(id), to_id TEXT NOT NULL REFERENCES pawns(id),
        value INTEGER NOT NULL, reason TEXT NOT NULL,
        romance INTEGER NOT NULL DEFAULT 0, relationship_stage TEXT NOT NULL DEFAULT 'stranger',
        PRIMARY KEY (from_id, to_id)
      );
      CREATE TABLE IF NOT EXISTS quests (
        id INTEGER PRIMARY KEY AUTOINCREMENT, npc_id TEXT NOT NULL,
        title TEXT NOT NULL, status TEXT NOT NULL, details TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT, pawn_id TEXT,
        speaker TEXT NOT NULL, text TEXT NOT NULL, volume TEXT NOT NULL,
        kind TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dialogue_groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT, status TEXT NOT NULL,
        last_speaker_id TEXT, topic TEXT, player_goal TEXT, pending_action TEXT, pending_action_turn INTEGER,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dialogue_members (
        group_id INTEGER NOT NULL, npc_id TEXT NOT NULL,
        joined_at INTEGER NOT NULL, last_spoke INTEGER,
        PRIMARY KEY (group_id, npc_id)
      );
      CREATE TABLE IF NOT EXISTS inventory (
        owner_id TEXT NOT NULL REFERENCES pawns(id), item_id TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity >= 0),
        PRIMARY KEY (owner_id, item_id)
      );
      CREATE TABLE IF NOT EXISTS buildings (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
    const pawnColumns = this.db.prepare("PRAGMA table_info(pawns)").all() as unknown as Array<{ name: string }>;
    if (!pawnColumns.some((column) => column.name === "follow_target")) {
      this.db.exec("ALTER TABLE pawns ADD COLUMN follow_target TEXT");
    }
    const relationColumns = this.db.prepare("PRAGMA table_info(relations)").all() as unknown as Array<{ name: string }>;
    if (!relationColumns.some((column) => column.name === "romance")) {
      this.db.exec("ALTER TABLE relations ADD COLUMN romance INTEGER NOT NULL DEFAULT 0");
    }
    if (!relationColumns.some((column) => column.name === "relationship_stage")) {
      this.db.exec("ALTER TABLE relations ADD COLUMN relationship_stage TEXT NOT NULL DEFAULT 'stranger'");
    }
    const dialogueColumns = this.db.prepare("PRAGMA table_info(dialogue_groups)").all() as unknown as Array<{ name: string }>;
    for (const column of ["topic", "player_goal", "pending_action"]) {
      if (!dialogueColumns.some((existing) => existing.name === column)) this.db.exec(`ALTER TABLE dialogue_groups ADD COLUMN ${column} TEXT`);
    }
    if (!dialogueColumns.some((column) => column.name === "pending_action_turn")) {
      this.db.exec("ALTER TABLE dialogue_groups ADD COLUMN pending_action_turn INTEGER");
    }
  }

  private seed(): void {
    if (this.db.prepare("SELECT COUNT(*) AS count FROM pawns").get()!.count !== 0) return;
    const now = Date.now();
    this.db.exec("BEGIN");
    try {
      this.db.prepare("INSERT INTO world_meta (id, tick) VALUES (1, 0)").run();
      this.db.prepare("INSERT INTO chunks VALUES (0, 0, ?)").run(now);
      const tile = this.db.prepare("INSERT INTO tiles VALUES (?, ?, 0, 0, 1, ?, ?)");
      const pois = new Map([[key(3, 4), "Придорожный камень"], [key(12, 4), "Северный край"], [key(4, 12), "Тихий луг"], [key(12, 12), "Старый перекрёсток"]]);
      for (let y = 0; y < WORLD_SIZE; y += 1) {
        for (let x = 0; x < WORLD_SIZE; x += 1) tile.run(x, y, "meadow", pois.get(key(x, y)) ?? null);
      }
      const curve = quadraticCurve({ x: 0, y: 9 }, { x: 8, y: 4 }, { x: 15, y: 8 });
      this.db.prepare("INSERT INTO world_curves (kind, points, width) VALUES ('road', ?, 1)").run(JSON.stringify(curve));
      const road = this.db.prepare("UPDATE tiles SET surface = 'road' WHERE x = ? AND y = ?");
      for (const point of curve) road.run(point.x, point.y);

      const addPawn = this.db.prepare(`
        INSERT INTO pawns (
          id, is_player, size, x, y, official_name, descriptor, appearance,
          personality, speech_style, color, introduced, activity, routine, path,
          next_plan_at, engaged_until, waiting_since
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 0, NULL)
      `);
      addPawn.run("player", 1, 7, 11, "Игрок", "Путник", "Путник в дорожном плаще.", "", "", "#493c32", 1, "Осматривается", "[]", 0);
      addPawn.run("mira", 0, 4, 4, "Мира", "Женщина в медном плаще", "Тёмная коса, медный плащ и спокойный взгляд.", "Внимательная травница, мягкая, но не позволяет себя обманывать. Любит полезные разговоры.", "Говорит тепло и образно, короткими фразами.", "#a75f42", 0, "Собирает травы", JSON.stringify([
        { x: 4, y: 4, activity: "Собирает травы", duration: 8000 },
        { x: 4, y: 12, activity: "Осматривает луг", duration: 6000 },
        { x: 12, y: 12, activity: "Сушит найденные травы", duration: 7000 },
      ]), now + 4000);
      addPawn.run("torvin", 0, 11, 4, "Торвин", "Носатый стражник в латах", "Крупный нос, потёртые латы и короткий топор на поясе.", "Прямолинейный стражник. Недоверчив к грубости, уважает честность и спокойствие.", "Говорит коротко, по-солдатски, иногда ворчит.", "#68747a", 0, "Осматривает дорогу", JSON.stringify([
        { x: 11, y: 4, activity: "Осматривает дорогу", duration: 7000 },
        { x: 12, y: 12, activity: "Проверяет перекрёсток", duration: 5000 },
        { x: 3, y: 8, activity: "Патрулирует западную дорогу", duration: 6000 },
      ]), now + 5000);
      addPawn.run("sel", 0, 12, 12, "Сэль", "Бард в зелёном капюшоне", "Зелёный капюшон, лира за спиной и лёгкая ухмылка.", "Любопытный странствующий бард, общительный и наблюдательный. Обожает новости и необычные фразы.", "Говорит легко, чуть театрально, любит метафоры.", "#657653", 0, "Настраивает лиру", JSON.stringify([
        { x: 12, y: 12, activity: "Настраивает лиру", duration: 9000 },
        { x: 8, y: 8, activity: "Слушает разговоры на дороге", duration: 7000 },
        { x: 12, y: 4, activity: "Ищет вдохновение", duration: 5000 },
      ]), now + 6500);

      const relation = this.db.prepare("INSERT INTO relations (from_id, to_id, value, reason) VALUES (?, 'player', 0, 'Вы ещё не знакомы')");
      const memory = this.db.prepare("INSERT INTO npc_memories (npc_id, content, created_at) VALUES (?, ?, ?)");
      for (const id of ["mira", "torvin", "sel"]) {
        relation.run(id);
        memory.run(id, id === "mira" ? "На лугу после дождя много целебных трав." : id === "torvin" ? "На дороге сегодня спокойно." : "Хочу сочинить балладу об этом перекрёстке.", now);
      }
      this.db.prepare("INSERT INTO chat_messages (pawn_id, speaker, text, volume, kind, created_at) VALUES (NULL, 'Мир', 'Ветер шелестит над старым перекрёстком. Три незнакомца заняты своими делами.', 'normal', 'system', ?)").run(now);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  tiles(): TileView[] {
    return this.db.prepare("SELECT x, y, surface FROM tiles ORDER BY y, x").all() as unknown as TileView[];
  }

  pawns(): PawnRecord[] {
    const rows = this.db.prepare(`
      SELECT p.*, COALESCE(n.note, '') AS note,
        COALESCE(r.value, 0) AS relation, COALESCE(r.reason, '') AS relation_reason,
        COALESCE(r.romance, 0) AS romance, COALESCE(r.relationship_stage, 'stranger') AS relationship_stage
      FROM pawns p
      LEFT JOIN player_npc_notes n ON n.npc_id = p.id
      LEFT JOIN relations r ON r.from_id = p.id AND r.to_id = 'player'
      ORDER BY p.is_player DESC, p.id
    `).all() as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id), isPlayer: Boolean(row.is_player), x: Number(row.x), y: Number(row.y),
      officialName: String(row.official_name), descriptor: String(row.descriptor),
      appearance: String(row.appearance), personality: String(row.personality),
      speechStyle: String(row.speech_style), color: String(row.color),
      introduced: Boolean(row.introduced), activity: String(row.activity),
      routine: JSON.parse(String(row.routine)) as RoutineEntry[], path: JSON.parse(String(row.path)) as Point[],
      nextPlanAt: Number(row.next_plan_at), engagedUntil: Number(row.engaged_until),
      waitingSince: row.waiting_since === null ? null : Number(row.waiting_since),
      followTargetId: row.follow_target === null ? null : String(row.follow_target),
      note: String(row.note), relation: Number(row.relation), relationReason: String(row.relation_reason),
      romance: Number(row.romance ?? 0), relationshipStage: String(row.relationship_stage ?? "stranger") as RelationshipStage,
    }));
  }

  pawn(id: string): PawnRecord {
    const pawn = this.pawns().find((entry) => entry.id === id);
    if (!pawn) throw new Error("Пешка не найдена");
    return pawn;
  }

  label(id: string): string {
    const pawn = this.pawn(id);
    return pawn.isPlayer ? "Вы" : pawn.note || (pawn.introduced ? pawn.officialName : pawn.descriptor);
  }

  setPath(id: string, pathPoints: Point[]): void {
    this.db.prepare("UPDATE pawns SET path = ? WHERE id = ?").run(JSON.stringify(pathPoints), id);
  }

  move(id: string, point: Point, remaining: Point[]): void {
    this.db.prepare("UPDATE pawns SET x = ?, y = ?, path = ? WHERE id = ?").run(point.x, point.y, JSON.stringify(remaining), id);
  }

  setActivity(id: string, activity: string, nextPlanAt?: number): void {
    if (nextPlanAt === undefined) this.db.prepare("UPDATE pawns SET activity = ? WHERE id = ?").run(activity, id);
    else this.db.prepare("UPDATE pawns SET activity = ?, next_plan_at = ? WHERE id = ?").run(activity, nextPlanAt, id);
  }

  engage(id: string, until: number): void {
    this.db.prepare("UPDATE pawns SET engaged_until = ? WHERE id = ?").run(until, id);
  }

  setWaiting(id: string, since: number | null): void {
    this.db.prepare("UPDATE pawns SET waiting_since = ? WHERE id = ?").run(since, id);
  }

  setFollow(id: string, targetId: string | null): void {
    this.db.prepare("UPDATE pawns SET follow_target = ? WHERE id = ?").run(targetId, id);
  }

  reveal(id: string): void {
    this.db.prepare("UPDATE pawns SET introduced = 1 WHERE id = ?").run(id);
    this.db.prepare("UPDATE relations SET relationship_stage = 'acquaintance' WHERE from_id = ? AND to_id = 'player' AND relationship_stage = 'stranger'").run(id);
  }

  setNote(id: string, note: string): void {
    this.db.prepare("INSERT INTO player_npc_notes (npc_id, note) VALUES (?, ?) ON CONFLICT(npc_id) DO UPDATE SET note = excluded.note").run(id, note);
  }

  addMessage(pawnId: string | null, speaker: string, text: string, volume: Volume, kind: ChatMessageView["kind"]): void {
    this.db.prepare("INSERT INTO chat_messages (pawn_id, speaker, text, volume, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(pawnId, speaker, text, volume, kind, Date.now());
  }

  clearMessages(): void {
    this.db.prepare("DELETE FROM chat_messages").run();
  }

  createNpc(id: string, name: string, descriptor: string, appearance: string, x: number, y: number): void {
    this.db.prepare(`
      INSERT INTO pawns (
        id, is_player, size, x, y, official_name, descriptor, appearance,
        personality, speech_style, color, introduced, activity, routine, path,
        next_plan_at, engaged_until, waiting_since
      ) VALUES (?, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, '[]', '[]', ?, 0, NULL)
    `).run(
      id,
      x,
      y,
      name,
      descriptor,
      appearance,
      "Персонаж, созданный админом. Реагирует на ситуацию и держится естественно.",
      "Говорит коротко и по делу.",
      "#6f5f8f",
      "Осматривается",
      Date.now() + 5000,
    );
    this.db.prepare("INSERT INTO relations (from_id, to_id, value, reason) VALUES (?, 'player', 0, 'Создан админом')").run(id);
  }

  deleteNpc(id: string): void {
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM player_npc_notes WHERE npc_id = ?").run(id);
      this.db.prepare("DELETE FROM npc_memories WHERE npc_id = ?").run(id);
      this.db.prepare("DELETE FROM relations WHERE from_id = ? OR to_id = ?").run(id, id);
      this.db.prepare("DELETE FROM inventory WHERE owner_id = ?").run(id);
      this.db.prepare("DELETE FROM dialogue_members WHERE npc_id = ?").run(id);
      this.db.prepare("DELETE FROM chat_messages WHERE pawn_id = ?").run(id);
      this.db.prepare("DELETE FROM pawns WHERE id = ? AND is_player = 0").run(id);
      this.db.exec("COMMIT");
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }

  updateNpc(id: string, fields: { name?: string; personality?: string; speechStyle?: string; descriptor?: string; appearance?: string; activity?: string; color?: string }): void {
    const values: string[] = [];
    const args: any[] = [];
    for (const [column, value] of [["official_name", fields.name], ["personality", fields.personality], ["speech_style", fields.speechStyle], ["descriptor", fields.descriptor], ["appearance", fields.appearance], ["activity", fields.activity], ["color", fields.color]] as const) {
      if (value !== undefined) { values.push(`${column} = ?`); args.push(value.slice(0, 500)); }
    }
    if (values.length) { args.push(id); this.db.prepare(`UPDATE pawns SET ${values.join(", ")} WHERE id = ? AND is_player = 0`).run(...args); }
  }

  createBuilding(id: string, name: string, x: number, y: number): void { this.db.prepare("INSERT INTO buildings (id, name, x, y, created_at) VALUES (?, ?, ?, ?, ?)").run(id, name, x, y, Date.now()); }
  buildings(): BuildingView[] { return (this.db.prepare("SELECT id, name, x, y FROM buildings ORDER BY created_at").all() as unknown as Array<Record<string, unknown>>).map((row) => ({ id: String(row.id), name: String(row.name), x: Number(row.x), y: Number(row.y) })); }

  messages(limit = 100): ChatMessageView[] {
    const rows = this.db.prepare("SELECT * FROM (SELECT * FROM chat_messages ORDER BY id DESC LIMIT ?) ORDER BY id").all(limit) as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => {
      const pawnId = row.pawn_id === null ? null : String(row.pawn_id);
      return {
        id: Number(row.id), pawnId, speaker: pawnId ? this.label(pawnId) : String(row.speaker),
        text: String(row.text), volume: String(row.volume) as Volume,
        kind: String(row.kind) as ChatMessageView["kind"], createdAt: Number(row.created_at),
      };
    });
  }

  dialogue(): DialogueRecord | null {
    const group = this.db.prepare("SELECT * FROM dialogue_groups WHERE status = 'active' ORDER BY id DESC LIMIT 1").get() as unknown as Record<string, unknown> | undefined;
    if (!group) return null;
    const groupId = Number(group.id);
    const members = this.db.prepare("SELECT npc_id FROM dialogue_members WHERE group_id = ? ORDER BY joined_at, npc_id").all(groupId) as unknown as Array<{ npc_id: string }>;
    return {
      id: groupId,
      members: members.map((member) => member.npc_id),
      lastSpeakerId: group.last_speaker_id === null ? null : String(group.last_speaker_id),
      topic: group.topic === null ? null : String(group.topic),
      playerGoal: group.player_goal === null ? null : String(group.player_goal),
      pendingAction: group.pending_action === null ? null : String(group.pending_action),
      pendingActionTurn: group.pending_action_turn === null ? null : Number(group.pending_action_turn),
      updatedAt: Number(group.updated_at),
    };
  }

  joinDialogue(npcIds: string[]): DialogueRecord {
    let group = this.dialogue();
    const now = Date.now();
    if (!group) {
      const result = this.db.prepare("INSERT INTO dialogue_groups (status, created_at, updated_at) VALUES ('active', ?, ?)").run(now, now);
      group = { id: Number(result.lastInsertRowid), members: [], lastSpeakerId: null, topic: null, playerGoal: null, pendingAction: null, pendingActionTurn: null, updatedAt: now };
    }
    const add = this.db.prepare("INSERT OR IGNORE INTO dialogue_members (group_id, npc_id, joined_at) VALUES (?, ?, ?)");
    for (const id of npcIds) add.run(group.id, id, now);
    this.db.prepare("UPDATE dialogue_groups SET updated_at = ? WHERE id = ?").run(now, group.id);
    return this.dialogue()!;
  }

  replaceDialogue(npcIds: string[]): DialogueRecord {
    this.closeDialogue();
    return this.joinDialogue(npcIds);
  }

  setDialogueContext(topic: string | null, playerGoal: string | null, pendingAction: string | null, turnId?: number): void {
    const group = this.dialogue();
    if (!group) return;
    const pendingActionTurn = pendingAction ? turnId ?? group.pendingActionTurn : null;
    this.db.prepare("UPDATE dialogue_groups SET topic = ?, player_goal = ?, pending_action = ?, pending_action_turn = ?, updated_at = ? WHERE id = ?")
      .run(topic, playerGoal, pendingAction, pendingActionTurn, Date.now(), group.id);
  }

  resolveDialogueAction(): void {
    const group = this.dialogue();
    if (group) this.setDialogueContext(group.topic, group.playerGoal, null);
  }

  setDialogueSpeaker(npcId: string): void {
    const group = this.dialogue();
    if (!group) return;
    const now = Date.now();
    this.db.prepare("UPDATE dialogue_groups SET last_speaker_id = ?, updated_at = ? WHERE id = ?").run(npcId, now, group.id);
    this.db.prepare("UPDATE dialogue_members SET last_spoke = ? WHERE group_id = ? AND npc_id = ?").run(now, group.id, npcId);
  }

  leaveDialogue(npcId: string): void {
    const group = this.dialogue();
    if (!group) return;
    this.db.prepare("DELETE FROM dialogue_members WHERE group_id = ? AND npc_id = ?").run(group.id, npcId);
    const remaining = this.db.prepare("SELECT COUNT(*) AS count FROM dialogue_members WHERE group_id = ?").get(group.id)!.count;
    if (remaining === 0) this.db.prepare("UPDATE dialogue_groups SET status = 'closed', updated_at = ? WHERE id = ?").run(Date.now(), group.id);
    else this.db.prepare("UPDATE dialogue_groups SET last_speaker_id = CASE WHEN last_speaker_id = ? THEN NULL ELSE last_speaker_id END, updated_at = ? WHERE id = ?").run(npcId, Date.now(), group.id);
  }

  closeDialogue(): void {
    this.db.prepare("UPDATE dialogue_groups SET status = 'closed', updated_at = ? WHERE status = 'active'").run(Date.now());
  }

  closeExpiredDialogues(now: number, idleMs: number): void {
    this.db.prepare("UPDATE dialogue_groups SET status = 'closed', updated_at = ? WHERE status = 'active' AND updated_at < ?").run(now, now - idleMs);
  }

  addMemory(id: string, content: string): void {
    this.db.prepare("INSERT INTO npc_memories (npc_id, content, created_at) VALUES (?, ?, ?)").run(id, content, Date.now());
  }

  memories(id: string, query = "", limit = 8): string[] {
    let rows: MemoryRow[];
    if (query.trim()) {
      const terms = query.toLocaleLowerCase("ru").split(/\s+/).filter((term) => term.length > 3).slice(0, 4);
      const pattern = terms.length ? `%${terms[0]}%` : `%${query}%`;
      rows = this.db.prepare("SELECT * FROM npc_memories WHERE npc_id = ? AND LOWER(content) LIKE ? ORDER BY id DESC LIMIT ?").all(id, pattern, limit) as unknown as MemoryRow[];
      if (rows.length > 0) return rows.map((row) => row.content);
    }
    rows = this.db.prepare("SELECT * FROM npc_memories WHERE npc_id = ? ORDER BY id DESC LIMIT ?").all(id, limit) as unknown as MemoryRow[];
    return rows.map((row) => row.content);
  }

  updateRelation(id: string, delta: number, reason: string): void {
    this.updateRelationship(id, delta, 0, reason);
  }

  updateRelationship(id: string, trustDelta: number, romanceDelta: number, reason: string): void {
    const pawn = this.pawn(id);
    const value = clamp(Math.round(trustDelta), -100, 100, pawn.relation);
    const romance = clamp(Math.round(romanceDelta), -100, 100, pawn.romance);
    const ranks: RelationshipStage[] = ["stranger", "acquaintance", "friend", "romantic", "partner"];
    let stage = pawn.relationshipStage;
    if (ranks.indexOf(stage) < 1 && (pawn.introduced || value > 0)) stage = "acquaintance";
    if (ranks.indexOf(stage) < 2 && value >= 15) stage = "friend";
    if (ranks.indexOf(stage) < 3 && value >= 10 && romance >= 15) stage = "romantic";
    this.db.prepare(`
      INSERT INTO relations (from_id, to_id, value, reason, romance, relationship_stage)
      VALUES (?, 'player', ?, ?, ?, ?)
      ON CONFLICT(from_id, to_id) DO UPDATE SET value = excluded.value, reason = excluded.reason,
        romance = excluded.romance, relationship_stage = excluded.relationship_stage
    `).run(id, value, reason.slice(0, 300), romance, stage);
  }

  resetRelations(): void {
    this.db.prepare("UPDATE relations SET value = 0, reason = 'Сброшено админом', romance = 0, relationship_stage = 'stranger'").run();
  }

  acceptPartnership(id: string): ActionResult {
    const pawn = this.pawn(id);
    if (pawn.relationshipStage !== "partner" && (pawn.relation < 30 || pawn.romance < 30)) {
      return { ok: false, message: "Для брака нужны доверие и взаимная симпатия не ниже 30." };
    }
    this.db.prepare("UPDATE relations SET relationship_stage = 'partner', reason = ? WHERE from_id = ? AND to_id = 'player'")
      .run("Вы решили стать партнёрами", id);
    return { ok: true, message: `${pawn.officialName} теперь ваш партнёр.` };
  }

  inventory(ownerId: string): InventoryItemView[] {
    const rows = this.db.prepare("SELECT item_id, quantity FROM inventory WHERE owner_id = ? AND quantity > 0 ORDER BY item_id").all(ownerId) as unknown as Array<{ item_id: string; quantity: number }>;
    return rows.map((row) => ({ id: row.item_id, label: itemLabel(row.item_id), quantity: row.quantity }));
  }

  addItem(ownerId: string, itemId: string, quantity: number): number {
    const amount = Math.max(1, Math.min(99, Math.round(quantity)));
    this.db.prepare(`
      INSERT INTO inventory (owner_id, item_id, quantity) VALUES (?, ?, ?)
      ON CONFLICT(owner_id, item_id) DO UPDATE SET quantity = inventory.quantity + excluded.quantity
    `).run(ownerId, normalizeItemId(itemId), amount);
    return this.inventory(ownerId).find((item) => item.id === normalizeItemId(itemId))?.quantity ?? amount;
  }

  transferItem(fromId: string, toId: string, itemId: string, quantity: number): ActionResult {
    const item = normalizeItemId(itemId);
    const amount = Math.max(1, Math.min(99, Math.round(quantity)));
    const available = this.inventory(fromId).find((entry) => entry.id === item)?.quantity ?? 0;
    if (available < amount) return { ok: false, message: `Недостаточно предмета «${itemLabel(item)}»: есть ${available}, нужно ${amount}.` };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("UPDATE inventory SET quantity = quantity - ? WHERE owner_id = ? AND item_id = ?").run(amount, fromId, item);
      this.db.prepare(`
        INSERT INTO inventory (owner_id, item_id, quantity) VALUES (?, ?, ?)
        ON CONFLICT(owner_id, item_id) DO UPDATE SET quantity = inventory.quantity + excluded.quantity
      `).run(toId, item, amount);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return { ok: true, message: `Передано: ${itemLabel(item)} ×${amount}.`, quantity: amount };
  }

  manageQuest(id: string, title: string, status: string, details: string): void {
    const existing = this.db.prepare("SELECT id FROM quests WHERE npc_id = ? AND title = ?").get(id, title);
    if (existing) this.db.prepare("UPDATE quests SET status = ?, details = ? WHERE id = ?").run(status, details, existing.id);
    else this.db.prepare("INSERT INTO quests (npc_id, title, status, details) VALUES (?, ?, ?, ?)").run(id, title, status, details);
  }

  tick(): number {
    this.db.prepare("UPDATE world_meta SET tick = tick + 1 WHERE id = 1").run();
    return Number(this.db.prepare("SELECT tick FROM world_meta WHERE id = 1").get()!.tick);
  }
}

function key(x: number, y: number): string {
  return `${x},${y}`;
}

function normalizeItemId(itemId: string): string {
  return /трав|herb|мят|зверобо/i.test(itemId) ? "herb" : itemId.trim().toLocaleLowerCase("ru").slice(0, 40);
}

function itemLabel(itemId: string): string {
  return itemId === "herb" ? "Трава" : itemId;
}

function clamp(delta: number, min: number, max: number, current: number): number {
  return Math.max(min, Math.min(max, current + (Number.isFinite(delta) ? delta : 0)));
}
