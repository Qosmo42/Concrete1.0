import type { Point, SessionLogView, Volume, WorldState } from "../shared/types.js";
import { AiService } from "./ai.js";
import type { Config } from "./config.js";
import type { ActionResult, NovaDatabase, PawnRecord } from "./database.js";
import { distance, findPath, HEARING_RADIUS, key, WORLD_SIZE } from "./world.js";

const CONVERSATION_HOLD_MS = 30_000;
const LOG_LIMIT = 180;

export class Game {
  readonly ai: AiService;
  private timer: NodeJS.Timeout | undefined;
  private thinking = new Set<string>();
  private lastPlayerStep = 0;
  private npcSegmentEnds = new Map<string, number>();
  private routineIndexes = new Map<string, number>();
  private destinationActivities = new Map<string, string>();
  private nextFollowPaths = new Map<string, number>();
  private typing = false;
  private lastBroadcast = 0;
  private lastWorldTick = 0;
  private currentTurn = 0;
  private currentPlayerText = "";
  private actionTurn = 0;
  private logs: SessionLogView[] = [];
  private nextLogId = 1;
  private pendingAdmin: { id: string; command: string; message: string } | null = null;

  constructor(private db: NovaDatabase, config: Config, private broadcast: () => void) {
    this.db.clearMessages();
    this.ai = new AiService(config, db, {
      sendMessage: (npcId, text, volume, expectsResponse, turnId) => this.sendNpcMessage(npcId, text, volume, expectsResponse, turnId),
      isTurnCurrent: (turnId) => turnId === undefined || turnId === this.currentTurn,
      setPlan: (npcId, activity) => this.setPlan(npcId, activity),
      movePawn: (npcId, point) => this.moveNpcTo(npcId, point),
      followPlayer: (npcId) => this.followPlayer(npcId),
      stopFollowing: (npcId) => this.stopFollowing(npcId),
      giveItem: (npcId, itemId, quantity) => this.giveItem(npcId, itemId, quantity),
      takeItem: (npcId, itemId, quantity) => this.takeItem(npcId, itemId, quantity),
      gatherTogether: (npcId) => this.gatherTogether(npcId),
      log: (kind, text) => this.log(kind, text),
      changed: () => this.emit(),
    });
    this.log("system", "Сессия мира запущена");
  }

  start(): void {
    this.timer = setInterval(() => this.tick(), 50);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  state(): WorldState {
    const tick = Number(this.db.db.prepare("SELECT tick FROM world_meta WHERE id = 1").get()!.tick);
    const dialogue = this.db.dialogue();
    const minutes = 8 * 60 + Math.floor(tick / 4);
    return {
      size: WORLD_SIZE,
      tick,
      worldTime: `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
      tiles: this.db.tiles(),
      buildings: this.db.buildings(),
      pawns: this.db.pawns().map((pawn) => ({
        id: pawn.id,
        label: this.db.label(pawn.id),
        descriptor: pawn.descriptor,
        appearance: pawn.appearance,
        x: pawn.x,
        y: pawn.y,
        color: pawn.color,
        isPlayer: pawn.isPlayer,
        introduced: pawn.introduced,
        note: pawn.note,
        activity: pawn.activity,
        relation: pawn.isPlayer ? null : pawn.relation,
        relationReason: pawn.relationReason,
        romance: pawn.isPlayer ? null : pawn.romance,
        relationshipStage: pawn.isPlayer ? null : pawn.relationshipStage,
        waiting: pawn.waitingSince !== null,
        following: pawn.followTargetId === "player",
        personality: pawn.personality,
        speechStyle: pawn.speechStyle,
        routine: pawn.routine.map((entry) => `${entry.activity} (x${entry.x}, y${entry.y})`),
      })),
      messages: this.db.messages(),
      thinking: [...this.thinking],
      dialogue: {
        id: dialogue?.id ?? null,
        members: dialogue?.members ?? [],
        lastSpeakerId: dialogue?.lastSpeakerId ?? null,
        topic: dialogue?.topic ?? null,
        playerGoal: dialogue?.playerGoal ?? null,
        pendingAction: dialogue?.pendingAction ?? null,
        pendingActionTurn: dialogue?.pendingActionTurn ?? null,
      },
      inventory: this.db.inventory("player"),
      logs: this.logs,
      quests: dialogue?.pendingAction ? [{ id: "dialogue-intent", title: dialogue.topic ?? "Текущая задача", description: dialogue.pendingAction, status: "active" }] : [],
      typingPaused: this.typing && this.db.pawns().some((pawn) => pawn.waitingSince !== null),
      ai: {
        enabled: this.ai.enabled,
        model: this.ai.enabled ? this.ai.model : "Локальные правила",
        lastError: this.ai.lastError,
      },
    };
  }

  movePlayer(dx: number, dy: number): boolean {
    const player = this.db.pawn("player");
    const destination = { x: player.x + Math.sign(dx), y: player.y + Math.sign(dy) };
    this.db.setPath("player", []);
    if (Math.abs(dx) + Math.abs(dy) !== 1 || !this.canEnter(destination, "player")) {
      this.emit();
      return false;
    }
    this.db.move("player", destination, []);
    this.lastPlayerStep = Date.now();
    this.emit();
    return true;
  }

  movePlayerTo(point: Point): boolean {
    const player = this.db.pawn("player");
    const path = this.pathFor(player, point);
    if (!path.length) return false;
    this.db.move("player", path.at(-1)!, []);
    this.emit();
    return true;
  }

  async playerMessage(rawText: string, volume: Volume): Promise<void> {
    const text = rawText.trim().slice(0, 500);
    if (!text) return;
    const turnId = ++this.currentTurn;
    this.currentPlayerText = text;
    this.typing = false;
    this.log("dialogue", `Ход ${turnId}: игрок сказал (${volume}): ${text}`);
    const player = this.db.pawn("player");
    this.db.addMessage("player", "Вы", text, volume, "player");
    const actionResult = this.gatherFromEmote(text);
    const candidates = this.db.pawns().filter((pawn) => !pawn.isPlayer && distance(player, pawn) <= HEARING_RADIUS[volume]);
    for (const npc of candidates) {
      this.db.setWaiting(npc.id, null);
      this.db.engage(npc.id, Date.now() + 4000);
    }
    this.emit();

    const dialogue = this.db.dialogue();
    const decision = await this.ai.route(text, candidates, dialogue);
    const selected = decision.selected;
    const switchesAddressee = decision.mode === "specific" && dialogue && selected.length && !selected.some((npc) => dialogue.members.includes(npc.id));
    if ((decision.mode === "ambient" || switchesAddressee) && dialogue && selected.length && !selected.some((npc) => dialogue.members.includes(npc.id))) {
      this.db.closeDialogue();
      this.log("dialogue", "Активная группа диалога закрыта из-за смены адресата");
    }
    if (!selected.length) {
      this.db.addMessage(null, "Мир", candidates.length ? "Никто не отвечает." : "Твои слова затихают — поблизости никто не слышит.", "normal", "system");
      this.emit();
      return;
    }

    if (switchesAddressee) this.db.replaceDialogue(selected.map((npc) => npc.id));
    else this.db.joinDialogue(selected.map((npc) => npc.id));
    this.log("dialogue", `Адресаты хода ${turnId}: ${selected.map((npc) => npc.officialName).join(", ")}`);
    this.updateDialogueIntent(text, turnId);
    for (const npc of selected) {
      this.db.engage(npc.id, Date.now() + CONVERSATION_HOLD_MS);
      this.thinking.add(npc.id);
    }
    this.emit();
    for (const npc of selected) {
      try {
        await this.ai.respond(npc.id, { kind: actionResult ? "action" : "message", text, volume, actionResult, turnId });
        if (/пока|прощай|до встречи/i.test(text)) this.db.leaveDialogue(npc.id);
      } finally {
        this.thinking.delete(npc.id);
        this.emit();
      }
    }
  }

  setTyping(typing: boolean): void {
    if (this.typing === typing) return;
    this.typing = typing;
    if (typing) {
      const now = Date.now();
      const dialogue = this.db.dialogue();
      if (dialogue) this.db.joinDialogue(dialogue.members);
      for (const npc of this.db.pawns().filter((pawn) => !pawn.isPlayer && (pawn.waitingSince !== null || pawn.engagedUntil > now))) {
        this.db.engage(npc.id, now + CONVERSATION_HOLD_MS);
      }
    }
    this.emit();
  }

  setNote(npcId: string, rawNote: string): void {
    const npc = this.db.pawn(npcId);
    if (npc.isPlayer) return;
    this.db.setNote(npcId, rawNote.trim().slice(0, 32));
    this.emit();
  }

  updateNpc(npcId: string, fields: { personality?: string; speechStyle?: string; descriptor?: string; appearance?: string; activity?: string }): void {
    const npc = this.db.pawn(npcId);
    if (npc.isPlayer) throw new Error("Нельзя изменить игрока");
    this.db.updateNpc(npcId, fields);
    this.log("admin", `Параметры NPC ${this.db.label(npcId)} обновлены через панель`);
    this.emit();
  }

  private sendNpcMessage(npcId: string, text: string, volume: Volume, expectsResponse: boolean, turnId?: number): void {
    if (turnId !== undefined && turnId !== this.currentTurn) return;
    const clean = text.trim().slice(0, 1000);
    if (!clean) throw new Error("Пустая реплика NPC");
    this.db.addMessage(npcId, this.db.label(npcId), clean, volume, "npc");
    this.log("dialogue", `${this.db.label(npcId)} ответил: ${clean}`);
    this.db.setDialogueSpeaker(npcId);
    this.db.setWaiting(npcId, expectsResponse ? Date.now() : null);
    this.db.engage(npcId, Date.now() + CONVERSATION_HOLD_MS);
    if (this.db.dialogue()?.pendingAction?.includes("прямо и последовательно")) this.db.resolveDialogueAction();
    this.emit();
  }

  private updateDialogueIntent(text: string, turnId: number): void {
    const dialogue = this.db.dialogue();
    if (!dialogue) return;
    const normalized = text.toLocaleLowerCase("ru");
    let topic = dialogue.topic;
    let playerGoal = dialogue.playerGoal;
    let pendingAction = dialogue.pendingAction;
    let pendingActionTurn = dialogue.pendingActionTurn;
    const setPendingAction = (action: string | null): void => {
      pendingAction = action;
      pendingActionTurn = action ? turnId : null;
    };
    if (/трав|мят[аы]|зверобо|чая|чай/.test(normalized)) {
      topic = "Травы и совместный сбор";
      if (/для чая/.test(normalized)) playerGoal = "Получить траву для чая";
      else if (!playerGoal || topic !== dialogue.topic) playerGoal = "Разобраться со сбором трав";
      if (/дай|передай|поделись/.test(normalized)) setPendingAction("NPC должен реально передать траву или объяснить отказ");
      if (/вместе|пойд[её]м|давай собер/.test(normalized) && /собер|собира/.test(normalized)) {
        playerGoal = "Собрать траву вместе";
        setPendingAction("NPC должен выполнить совместный сбор травы");
      }
      if (/^\s*\*[^*]*собира\w*[^*]*трав[^*]*\*\s*$/i.test(text)) setPendingAction(null);
      if (/вот|держи|как ты и просила/.test(normalized) && /\*|трава\w*\s*[x×]\s*\d+/i.test(text)) {
        setPendingAction("NPC должен принять переданную траву через инвентарь");
      }
    }
    if (/жен|замуж|выходи за меня|люблю|ради тебя|серь[её]зен/.test(normalized)) {
      const marriage = /выходи за меня|стань.*женой|станешь.*(?:женой|ей)|будешь моей женой|замуж за меня/.test(normalized);
      const confirmation = /серь[её]зен|^да[, !]/.test(normalized) && dialogue.playerGoal?.includes("брака");
      if (topic !== "Отношения") setPendingAction(null);
      topic = "Отношения";
      playerGoal = marriage || confirmation ? "Получить ответ на предложение брака" : "Понять, есть ли взаимная симпатия";
      if (marriage || confirmation) setPendingAction("NPC должен прямо и последовательно ответить на предложение брака");
    }
    if (/охот|кабан/.test(normalized)) {
      topic = "История охоты";
      playerGoal = "Рассказать о своей охоте";
      setPendingAction(null);
    }
    this.db.setDialogueContext(topic, playerGoal, pendingAction, pendingActionTurn ?? undefined);
  }

  private prepareAdminTool(tool: string, args: Record<string, unknown>): { ok: boolean; message: string; requiresConfirmation?: boolean; confirmationId?: string } {
    let message: string;
    if (tool === "list_npcs") return { ok: true, message: this.searchNpcs(args) };
    if (tool === "delete_npcs") {
      const ids = Array.isArray(args.ids) ? args.ids.map(String) : [];
      const npcs = ids.map((id) => this.db.pawns().find((pawn) => pawn.id === id)).filter((pawn): pawn is PawnRecord => Boolean(pawn && !pawn.isPlayer));
      if (!npcs.length) return { ok: false, message: "NPC не найдены." };
      const id = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      message = `${npcs.map((npc) => `${npc.officialName} (x${npc.x}, y${npc.y})`).join(", ")} — удалить полностью?`;
      this.pendingAdmin = { id, command: JSON.stringify({ tool, args: { ids: npcs.map((npc) => npc.id) } }), message };
      this.log("admin", `Ожидает подтверждения: ${message}`);
      return { ok: true, message, requiresConfirmation: true, confirmationId: id };
    }
    if (tool === "delete_npc") {
      const target = String(args.target ?? "");
      const player = this.db.pawn("player");
      const requested = Array.isArray(args.targets) ? args.targets.map(String) : [target];
      const npcs = target === "nearest" ? [this.db.pawns().filter((pawn) => !pawn.isPlayer).sort((a, b) => distance(player, a) - distance(player, b))[0]].filter(Boolean) : requested.map((name) => this.findPawnByText(name)).filter((pawn): pawn is PawnRecord => Boolean(pawn && !pawn.isPlayer));
      if (!npcs.length) return { ok: false, message: "NPC не найден." };
      const id = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      message = `${npcs.map((npc) => `${npc.officialName} (x${npc.x}, y${npc.y})`).join(", ")} — удалить полностью?`;
      this.pendingAdmin = { id, command: JSON.stringify({ tool, args: { targets: npcs.map((npc) => npc.id) } }), message };
      this.log("admin", `Ожидает подтверждения: ${message}`);
      return { ok: true, message, requiresConfirmation: true, confirmationId: id };
    }
    const id = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    message = `AI выбрал инструмент «${tool}». Выполнить операцию?`;
    this.pendingAdmin = { id, command: JSON.stringify({ tool, args }), message };
    this.log("admin", `Ожидает подтверждения: ${message}`);
    return { ok: true, message, requiresConfirmation: true, confirmationId: id };
  }

  private giveItem(npcId: string, itemId: string, quantity: number): ActionResult {
    this.log("system", `Действие начато: ${this.db.label(npcId)} передаёт игроку ${itemId} ×${quantity}`);
    if (this.actionTurn === this.currentTurn) {
      const message = "В этом ходу действие уже выполнено.";
      this.log("system", `Действие отклонено: передача ${itemId} — ${message}`);
      return { ok: false, message };
    }
    const result = this.db.transferItem(npcId, "player", itemId, quantity);
    if (result.ok) {
      this.actionTurn = this.currentTurn;
      this.log("system", `${this.db.label(npcId)} передал игроку ${itemId} x${result.quantity ?? quantity}`);
      this.db.updateRelationship(npcId, 2, 0, "Поделился предметом с игроком");
      this.db.resolveDialogueAction();
      this.db.addMessage(null, "Мир", `${this.db.label(npcId)} → Вы: ${result.message}`, "normal", "system");
    } else {
      this.log("system", `Действие не выполнено: ${this.db.label(npcId)} не смог передать ${itemId} — ${result.message}`);
    }
    return result;
  }

  private takeItem(npcId: string, itemId: string, quantity: number): ActionResult {
    this.log("system", `Действие начато: игрок передаёт ${this.db.label(npcId)} ${itemId} ×${quantity}`);
    if (this.actionTurn === this.currentTurn) {
      const message = "В этом ходу действие уже выполнено.";
      this.log("system", `Действие отклонено: передача ${itemId} — ${message}`);
      return { ok: false, message };
    }
    const result = this.db.transferItem("player", npcId, itemId, quantity);
    if (result.ok) {
      this.actionTurn = this.currentTurn;
      this.log("system", `Игрок передал ${this.db.label(npcId)} ${itemId} x${result.quantity ?? quantity}`);
      this.db.updateRelationship(npcId, 3, 0, "Игрок выполнил обещание и передал предмет");
      this.db.resolveDialogueAction();
      this.db.addMessage(null, "Мир", `Вы → ${this.db.label(npcId)}: ${result.message}`, "normal", "system");
    } else {
      this.log("system", `Действие не выполнено: игрок не смог передать ${itemId} — ${result.message}`);
    }
    return result;
  }

  private gatherTogether(npcId: string): ActionResult {
    this.log("system", `Действие начато: совместный сбор с ${this.db.label(npcId)}`);
    if (this.actionTurn === this.currentTurn) {
      const message = "В этом ходу действие уже выполнено.";
      this.log("system", `Действие отклонено: совместный сбор — ${message}`);
      return { ok: false, message };
    }
    const dialogue = this.db.dialogue();
    const requested = dialogue?.pendingAction?.includes("совместный сбор") ?? false;
    const fresh = dialogue?.pendingActionTurn !== null && (dialogue?.pendingActionTurn ?? 0) >= this.currentTurn - 1;
    if (!requested || !fresh) {
      const message = "Совместный сбор не согласован в текущем намерении.";
      this.log("system", `Действие не выполнено: совместный сбор — ${message}`);
      return { ok: false, message };
    }
    this.actionTurn = this.currentTurn;
    this.db.addItem("player", "herb", 1);
    this.db.addItem(npcId, "herb", 1);
    this.db.updateRelationship(npcId, 4, 0, "Собирали травы вместе");
    this.db.setPath(npcId, []);
    this.db.setActivity(npcId, "Собирает травы с героем", Date.now() + 20_000);
    this.db.resolveDialogueAction();
    const message = "Совместный сбор завершён: Вы и NPC получили Трава ×1.";
    this.db.addMessage(null, "Мир", message, "normal", "system");
    this.log("system", `${this.db.label(npcId)} и игрок выполнили совместный сбор травы`);
    return { ok: true, message, quantity: 1 };
  }

  private gatherFromEmote(text: string): string | undefined {
    if (!/^\s*\*[^*]*собира\w*[^*]*трав[^*]*\*\s*$/i.test(text)) return undefined;
    this.log("system", "Действие начато: игрок собирает траву");
    if (this.actionTurn === this.currentTurn) return "В этом ходу действие уже выполнено.";
    this.actionTurn = this.currentTurn;
    const total = this.db.addItem("player", "herb", 1);
    const message = `Действие выполнено: Вы собрали Трава ×1. Всего у вас: ${total}.`;
    this.db.addMessage(null, "Мир", message, "normal", "system");
    this.log("system", "Игрок собрал Трава x1");
    return message;
  }

  private setPlan(npcId: string, activity: string): void {
    this.db.setPath(npcId, []);
    this.db.setActivity(npcId, activity, Date.now() + 20_000);
    this.destinationActivities.delete(npcId);
  }

  private followPlayer(npcId: string): void {
    this.db.setFollow(npcId, "player");
    this.db.setActivity(npcId, "Следует за героем", Date.now() + 60_000);
    this.nextFollowPaths.delete(npcId);
    this.log("movement", `${this.db.label(npcId)} начал следовать за игроком`);
  }

  private stopFollowing(npcId: string): void {
    this.db.setFollow(npcId, null);
    this.db.setPath(npcId, []);
    this.db.setActivity(npcId, "Остаётся на месте", Date.now() + 10_000);
    this.destinationActivities.delete(npcId);
    this.nextFollowPaths.delete(npcId);
    this.log("movement", `${this.db.label(npcId)} прекратил следовать за игроком`);
  }

  private moveNpcTo(npcId: string, point: Point): boolean {
    const npc = this.db.pawn(npcId);
    this.db.setFollow(npcId, null);
    this.nextFollowPaths.delete(npcId);
    const path = this.pathFor(npc, point);
    if (!path.length) return false;
    this.db.setPath(npcId, path);
    this.db.setActivity(npcId, "Следует к выбранной точке", Date.now() + 60_000);
    this.destinationActivities.set(npcId, "Осматривает окрестности");
    this.log("movement", `${this.db.label(npcId)} получил путь к x${point.x}, y${point.y}`);
    return true;
  }

  async prepareAdminCommand(rawText: string): Promise<{ ok: boolean; message: string; requiresConfirmation?: boolean; confirmationId?: string; steps?: string[] }> {
    let text = rawText.trim().slice(0, 500);
    if (!text) return { ok: false, message: "Введите админ-команду" };
    this.log("admin", `Запрос: ${text}`);
    const steps: string[] = [];
    text = await this.ai.interpretAdminCommand(
      text,
      (tool, args) => tool === "list_npcs" ? this.searchNpcs(args) : null,
      (step) => { steps.push(step); this.log("admin", step); this.emit(); },
    );
    const normalized = text.toLocaleLowerCase("ru");
    const intent = JSON.parse(text) as { tool?: string; args?: Record<string, unknown> };
    if (!intent.tool || !intent.args) return { ok: false, message: "AI не выбрал системный инструмент." };
    this.log("ai_tool", `admin.tool=${intent.tool} args=${JSON.stringify(intent.args).slice(0, 500)}`);
    // list_npcs is a read step, not a valid final result for a mutation request.
    // The model may stop after that call, so resolve the common delete-by-filter
    // case deterministically in the orchestrator.
    if (intent.tool === "list_npcs" && /\b(удал|уничтож|убер)/i.test(rawText)) {
      const source = rawText.toLocaleLowerCase("ru");
      const npcs = this.db.pawns().filter((pawn) => {
        if (pawn.isPlayer) return false;
        if (/\b(ник|имя|назван)/i.test(source) && /нпс|npc/i.test(source)) {
          return pawn.officialName.toLocaleLowerCase("ru").includes("нпс")
            || this.db.label(pawn.id).toLocaleLowerCase("ru").includes("нпс");
        }
        return false;
      });
      if (npcs.length) {
        this.log("ai_tool", `admin.delete_npcs ids=${JSON.stringify(npcs.map((npc) => npc.id))} (orchestrated after list_npcs)`);
        return { ...(this.prepareAdminTool("delete_npcs", { ids: npcs.map((npc) => npc.id) })), steps };
      }
    }
    return { ...(this.prepareAdminTool(intent.tool, intent.args)), steps };
    let preview = text;
    const nearest = /(?:ближайш\w*|самого близкого).*?(?:нпс|npc|персонаж)/i.test(normalized) || /(?:удали|уничтожь|убери).*?(?:ближайш\w*)/i.test(normalized);
    if (nearest && /удал|уничтож|убер/.test(normalized)) {
      const player = this.db.pawn("player");
      const target = this.db.pawns().filter((pawn) => !pawn.isPlayer).sort((a, b) => distance(player, a) - distance(player, b))[0];
      if (!target) return { ok: false, message: "В мире нет NPC." };
      preview = `удали ${target.officialName}`;
      const message = `${target.officialName} — ближайший NPC (x${target.x}, y${target.y}), расстояние ${distance(player, target).toFixed(1)}. Удалить его?`;
      const id = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      this.pendingAdmin = { id, command: preview, message };
      this.log("admin", `Ожидает подтверждения: ${message}`);
      return { ok: true, message, requiresConfirmation: true, confirmationId: id };
    }
    const id = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const message = `Выполнить админскую операцию: «${text}»?`;
    this.pendingAdmin = { id, command: text, message };
    this.log("admin", `Ожидает подтверждения: ${message}`);
    return { ok: true, message, requiresConfirmation: true, confirmationId: id };
  }

  confirmAdminCommand(id: string, accepted: boolean): { ok: boolean; message: string } {
    if (!this.pendingAdmin || this.pendingAdmin.id !== id) return { ok: false, message: "Подтверждение устарело." };
    const command = this.pendingAdmin.command;
    this.pendingAdmin = null;
    if (!accepted) { this.log("admin", `Операция отменена: ${command}`); return { ok: true, message: "Операция отменена." }; }
    return this.executeAdminCommand(command);
  }

  private executeAdminCommand(rawText: string): { ok: boolean; message: string } {
    const text = rawText.trim().slice(0, 500);
    if (!text) return { ok: false, message: "Введите админ-команду" };
    const intent = JSON.parse(text) as { tool?: string; args?: Record<string, unknown> };
    if (!intent.tool || !intent.args) return { ok: false, message: "Некорректный вызов AI tool." };
    return this.executeAdminTool(intent.tool, intent.args);
  }

  private executeAdminTool(tool: string, args: Record<string, unknown>): { ok: boolean; message: string } {
    this.log("ai_tool", `admin.${tool}(${JSON.stringify(args).slice(0, 500)})`);
    if (tool === "delete_npcs") {
      const ids = Array.isArray(args.ids) ? args.ids.map(String) : [];
      const pawns = ids.map((id) => this.db.pawns().find((pawn) => pawn.id === id)).filter((pawn): pawn is PawnRecord => Boolean(pawn && !pawn.isPlayer));
      for (const pawn of pawns) this.db.deleteNpc(pawn.id);
      const result = { ok: true, message: `Удалены NPC: ${pawns.length}.` };
      this.log("ai_tool", `admin.delete_npcs ids=${JSON.stringify(ids)} deleted=${pawns.length}`);
      this.emit();
      return result;
    }
    if (tool === "delete_npc") {
      const targets = Array.isArray(args.targets) ? args.targets.map(String) : [String(args.target ?? "")];
      const pawns = targets.map((target) => this.findPawnByText(target)).filter((pawn): pawn is PawnRecord => Boolean(pawn && !pawn.isPlayer));
      if (!pawns.length) { const result = { ok: false, message: "NPC не найден." }; this.log("ai_tool", `admin.delete_npc -> ${JSON.stringify(result)}`); return result; }
      for (const pawn of pawns) this.db.deleteNpc(pawn.id);
      const result = { ok: true, message: `Удалены: ${pawns.map((pawn) => pawn.officialName).join(", ")}.` };
      this.log("ai_tool", `admin.delete_npc -> ${JSON.stringify(result)}`);
      this.emit();
      return result;
    }
    if (tool === "reset_relations") { this.db.resetRelations(); this.log("ai_tool", "admin.reset_relations -> ok"); this.emit(); return { ok: true, message: "Все отношения сброшены." }; }
    if (tool === "close_dialogue") { this.db.closeDialogue(); this.log("ai_tool", "admin.close_dialogue -> ok"); this.emit(); return { ok: true, message: "Диалог закрыт." }; }
    if (tool === "give_item") { const quantity = Math.max(1, Math.min(99, Number(args.quantity))); const total = this.db.addItem("player", String(args.item), quantity); this.log("ai_tool", `admin.give_item -> ${String(args.item)} ×${quantity}`); this.emit(); return { ok: true, message: `Игроку выдан предмет. Всего: ${total}.` }; }
    if (tool === "move_npc") { const pawn = this.findPawnByText(String(args.target)); if (!pawn || pawn.isPlayer) return { ok: false, message: "NPC не найден." }; const point = { x: clampNumber(Number(args.x), 0, WORLD_SIZE - 1), y: clampNumber(Number(args.y), 0, WORLD_SIZE - 1) }; this.db.move(pawn.id, point, []); this.db.setPath(pawn.id, []); this.log("ai_tool", `admin.move_npc -> ${this.db.label(pawn.id)} x${point.x},y${point.y}`); this.emit(); return { ok: true, message: `${this.db.label(pawn.id)} перемещён.` }; }
    if (tool === "update_npc") { const pawn = this.findPawnByText(String(args.target)); if (!pawn || pawn.isPlayer) return { ok: false, message: "NPC не найден." }; const field = String(args.field); if (!['personality', 'speechStyle', 'descriptor', 'appearance', 'activity'].includes(field)) return { ok: false, message: "Недопустимый параметр NPC." }; this.db.updateNpc(pawn.id, { [field]: String(args.value) }); this.log("ai_tool", `admin.update_npc -> ${this.db.label(pawn.id)} ${field}`); this.emit(); return { ok: true, message: `Параметр ${field} обновлён.` }; }
    if (tool === "edit_npc") {
      const targets = Array.isArray(args.targets) ? args.targets.map(String) : [];
      const pawns = targets.map((target) => this.findPawnByText(target)).filter((pawn): pawn is PawnRecord => Boolean(pawn && !pawn.isPlayer));
      if (!pawns.length) return { ok: false, message: "NPC не найден." };
      const changes = (args.changes ?? {}) as Record<string, unknown>;
      const individual = Array.isArray(args.per_target) ? args.per_target as Array<{ target?: unknown; changes?: Record<string, unknown> }> : [];
      const allowed = ["descriptor", "appearance", "personality", "speechStyle", "activity"];
      const fields: Record<string, string> = {};
      for (const field of allowed) if (changes[field] !== undefined) fields[field] = String(changes[field]).slice(0, 500);
      if (changes.color !== undefined) fields.color = String(changes.color).slice(0, 30);
      if (changes.name !== undefined) fields.name = String(changes.name).slice(0, 60);
      for (const pawn of pawns) {
        const own = individual.find((entry) => this.findPawnByText(String(entry.target ?? ""))?.id === pawn.id)?.changes ?? changes;
        const ownFields: Record<string, string> = {};
        for (const field of allowed) if (own[field] !== undefined) ownFields[field] = String(own[field]).slice(0, 500);
        if (own.color !== undefined) ownFields.color = String(own.color).slice(0, 30);
        if (own.name !== undefined) ownFields.name = String(own.name).slice(0, 60);
        this.db.updateNpc(pawn.id, ownFields);
        if (own.note !== undefined) this.db.setNote(pawn.id, String(own.note).slice(0, 32));
      }
      const result = { ok: true, message: `Изменены NPC: ${pawns.map((pawn) => pawn.officialName).join(", ")}.` };
      this.log("ai_tool", `admin.edit_npc -> ${JSON.stringify(result)}`);
      this.emit();
      return result;
    }
    if (tool === "create_npc") {
      const count = Math.max(1, Math.min(50, Math.round(Number(args.count ?? 1))));
      const definitions = Array.isArray(args.npcs) ? args.npcs as Array<Record<string, unknown>> : [];
      const created: string[] = [];
      for (let index = 0; index < count; index += 1) {
        const definition = definitions[index] ?? {};
        const name = String(definition.name ?? args.name ?? `НПС ${index + 1}`).slice(0, 40);
        const id = uniqueNpcId(name, this.db.pawns().map((pawn) => pawn.id));
        const point = this.freePointNearPlayer();
        this.db.createNpc(id, name, String(definition.descriptor ?? "Новый NPC"), String(definition.appearance ?? `${name} создан администратором.`), point.x, point.y);
        const fields = { personality: definition.personality, speechStyle: definition.speechStyle, activity: definition.activity, color: definition.color };
        this.db.updateNpc(id, Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)));
        created.push(name);
      }
      const result = { ok: true, message: `Созданы NPC: ${created.join(", ")}.` }; this.log("ai_tool", `admin.create_npc -> ${JSON.stringify(result)}`); this.emit(); return result;
    }
    if (tool === "create_building") { const name = String(args.name).slice(0, 60); const player = this.db.pawn("player"); const x = clampNumber(Number(args.x ?? player.x), 0, WORLD_SIZE - 1); const y = clampNumber(Number(args.y ?? player.y), 0, WORLD_SIZE - 1); const id = uniqueNpcId(name, this.db.buildings().map((entry) => entry.id)); this.db.createBuilding(`building-${id}`, name, x, y); this.log("admin", `Tool create_building: ${name}`); this.emit(); return { ok: true, message: `Постройка ${name} создана.` }; }
    if (tool === "create_quest") { const pawn = this.findPawnByText(String(args.target)); if (!pawn || pawn.isPlayer) return { ok: false, message: "NPC не найден." }; this.db.manageQuest(pawn.id, String(args.title), "active", String(args.details)); this.log("admin", `Tool create_quest: ${args.title}`); this.emit(); return { ok: true, message: `Квест «${args.title}» создан.` }; }
    return { ok: false, message: `Инструмент ${tool} пока не реализован.` };
  }

  private pathFor(pawn: PawnRecord, point: Point): Point[] {
    const blocked = new Set(this.db.pawns().filter((other) => other.id !== pawn.id).map((other) => key(other)));
    return findPath(pawn, point, blocked);
  }

  private canEnter(point: Point, pawnId: string): boolean {
    return !this.db.pawns().some((pawn) => pawn.id !== pawnId && pawn.x === point.x && pawn.y === point.y)
      && point.x >= 0 && point.y >= 0 && point.x < WORLD_SIZE && point.y < WORLD_SIZE;
  }

  private tick(): void {
    const now = Date.now();
    if (now - this.lastWorldTick >= 250) {
      this.db.tick();
      this.lastWorldTick = now;
    }
    this.db.closeExpiredDialogues(now, 60_000);
    const dialogue = this.db.dialogue();
    const pawns = this.db.pawns();
    const player = pawns.find((pawn) => pawn.isPlayer)!;
    const playerNext = player.path[0];
    const playerDelay = playerNext && playerNext.x !== player.x && playerNext.y !== player.y ? (1000 / 3) * 1.2 : 1000 / 3;
    if (player.path.length && now - this.lastPlayerStep >= playerDelay) {
      this.step(player, now);
      this.lastPlayerStep = now;
    }

    for (const npc of pawns.filter((pawn) => !pawn.isPlayer)) {
      if (npc.waitingSince !== null && now - npc.waitingSince >= 20_000 && !this.typing && !this.thinking.has(npc.id)) {
        this.db.setWaiting(npc.id, null);
        this.thinking.add(npc.id);
        this.emit();
        void this.ai.respond(npc.id, { kind: "silence", text: "", volume: "normal", turnId: this.currentTurn }).finally(() => {
          this.thinking.delete(npc.id);
          this.emit();
        });
        continue;
      }
      if (npc.waitingSince !== null || dialogue?.members.includes(npc.id) || now < npc.engagedUntil || this.thinking.has(npc.id)) continue;
      if (npc.followTargetId) this.updateFollow(npc, now);
      if (npc.path.length) {
        this.teleportNpcToDestination(npc, now);
      } else if (!npc.followTargetId && now >= npc.nextPlanAt) {
        this.planRoutine(npc, now);
      }
    }
    if (now - this.lastBroadcast >= 200) this.emit();
  }

  private teleportNpcToDestination(npc: PawnRecord, now: number): void {
    const destination = npc.path.at(-1);
    if (!destination || !this.canEnter(destination, npc.id)) {
      this.db.setPath(npc.id, []);
      return;
    }
    this.db.move(npc.id, destination, []);
    const activity = this.destinationActivities.get(npc.id) ?? "Осматривается";
    this.db.setActivity(npc.id, activity, now + 6000);
    this.destinationActivities.delete(npc.id);
    this.emit();
  }

  private advanceNpcSegment(npc: PawnRecord, now: number): void {
    const first = npc.path[0];
    if (!first || !this.canEnter(first, npc.id)) {
      this.db.setPath(npc.id, []);
      this.db.setActivity(npc.id, "Ищет другой путь", now + 1000);
      return;
    }
    const dx = first.x - npc.x;
    const dy = first.y - npc.y;
    let end = first;
    let count = 1;
    while (count < npc.path.length) {
      const next = npc.path[count];
      if (next.x - end.x !== dx || next.y - end.y !== dy || !this.canEnter(next, npc.id)) break;
      end = next;
      count++;
    }
    const duration = count * (1000 / 6) * (dx !== 0 && dy !== 0 ? 1.2 : 1);
    const previousEnd = this.npcSegmentEnds.get(npc.id);
    const startedAt = previousEnd && now - previousEnd < 100 ? previousEnd : now;
    this.npcSegmentEnds.set(npc.id, startedAt + duration);
    this.db.move(npc.id, end, npc.path.slice(count));
    if (count === npc.path.length) {
      const activity = this.destinationActivities.get(npc.id) ?? "Осматривается";
      this.db.setActivity(npc.id, activity, now + duration + 6000);
      this.destinationActivities.delete(npc.id);
    }
    this.emit();
  }

  private updateFollow(npc: PawnRecord, now: number): void {
    const target = this.db.pawns().find((pawn) => pawn.id === npc.followTargetId);
    if (!target) {
      this.stopFollowing(npc.id);
      return;
    }
    if (distance(npc, target) <= 1.75) {
      if (npc.path.length) this.db.setPath(npc.id, []);
      if (npc.activity !== "Следует за героем") this.db.setActivity(npc.id, "Следует за героем");
      this.nextFollowPaths.set(npc.id, now + 400);
      return;
    }
    if (now < (this.nextFollowPaths.get(npc.id) ?? 0)) return;
    this.nextFollowPaths.set(npc.id, now + 650);
    const candidates: Point[] = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const point = { x: target.x + dx, y: target.y + dy };
        if (this.canEnter(point, npc.id)) candidates.push(point);
      }
    }
    candidates.sort((a, b) => distance(npc, a) - distance(npc, b));
    let bestPath: Point[] = [];
    for (const candidate of candidates) {
      const path = this.pathFor(npc, candidate);
      if (path.length && (!bestPath.length || path.length < bestPath.length)) bestPath = path;
    }
    if (bestPath.length) {
      this.db.setPath(npc.id, bestPath);
      this.db.setActivity(npc.id, "Следует за героем", now + 60_000);
      this.destinationActivities.set(npc.id, "Следует за героем");
    } else if (npc.activity !== "Ищет путь к герою") {
      this.db.setActivity(npc.id, "Ищет путь к герою", now + 1200);
    }
  }

  private step(pawn: PawnRecord, now: number): void {
    const [next, ...remaining] = pawn.path;
    if (!next || !this.canEnter(next, pawn.id)) {
      this.db.setPath(pawn.id, []);
      if (!pawn.isPlayer) this.db.setActivity(pawn.id, "Ищет другой путь", now + 1000);
      this.emit();
      return;
    }
    this.db.move(pawn.id, next, remaining);
    if (!pawn.isPlayer && remaining.length === 0) {
      const activity = this.destinationActivities.get(pawn.id) ?? "Осматривается";
      this.log("movement", `${this.db.label(pawn.id)} пришёл к точке x${next.x}, y${next.y}: ${activity}`);
      this.db.setActivity(pawn.id, activity, now + 6000);
      this.destinationActivities.delete(pawn.id);
    }
    this.emit();
  }

  private planRoutine(npc: PawnRecord, now: number): void {
    if (!npc.routine.length) {
      this.db.setActivity(npc.id, "Наблюдает за окрестностью", now + 5000);
      return;
    }
    const index = this.routineIndexes.get(npc.id) ?? 0;
    const destination = npc.routine[index % npc.routine.length];
    this.routineIndexes.set(npc.id, index + 1);
    if (npc.x === destination.x && npc.y === destination.y) {
      this.db.setActivity(npc.id, destination.activity, now + destination.duration);
      return;
    }
    const path = this.pathFor(npc, destination);
    if (!path.length) {
      this.db.setActivity(npc.id, "Ищет другой путь", now + 2000);
      return;
    }
    this.db.setActivity(npc.id, `Идёт: ${destination.activity.toLocaleLowerCase("ru")}`, now + 60_000);
    this.db.setPath(npc.id, path);
    this.destinationActivities.set(npc.id, destination.activity);
    this.log("movement", `${this.db.label(npc.id)} направился к точке x${destination.x}, y${destination.y}: ${destination.activity}`);
    this.emit();
  }

  private emit(): void {
    this.lastBroadcast = Date.now();
    this.broadcast();
  }

  private log(kind: SessionLogView["kind"], text: string): void {
    this.logs.push({ id: this.nextLogId++, createdAt: Date.now(), kind, text });
    if (this.logs.length > LOG_LIMIT) this.logs.splice(0, this.logs.length - LOG_LIMIT);
  }

  private findPawnByText(text: string): PawnRecord | undefined {
    const normalized = text.toLocaleLowerCase("ru");
    const exact = this.db.pawns().find((pawn) =>
      pawn.id.toLocaleLowerCase("ru") === normalized
      || pawn.officialName.toLocaleLowerCase("ru") === normalized
      || this.db.label(pawn.id).toLocaleLowerCase("ru") === normalized
      || pawn.officialName.toLocaleLowerCase("ru") === `нпс ${normalized}`
      || pawn.id.toLocaleLowerCase("ru") === `npc-${normalized}`);
    if (exact) return exact;
    return this.db.pawns().find((pawn) => !pawn.isPlayer && [pawn.officialName, pawn.note, pawn.descriptor, pawn.appearance, pawn.personality, pawn.speechStyle, pawn.activity].join(" ").toLocaleLowerCase("ru").includes(normalized));
  }

  private searchNpcs(args: Record<string, unknown>): string {
    const player = this.db.pawn("player");
    const fields = ["query", "name", "id", "descriptor", "appearance", "personality", "speechStyle", "activity", "note"] as const;
    const values = new Map(fields.map((field) => [field, String(args[field] ?? "").trim().toLocaleLowerCase("ru")]));
    const x = args.x === undefined ? undefined : Number(args.x);
    const y = args.y === undefined ? undefined : Number(args.y);
    const maxDistance = args.maxDistance === undefined ? undefined : Number(args.maxDistance);
    const queryText = values.get("query") ?? "";
    const result = this.db.pawns().filter((pawn) => {
      if (pawn.isPlayer) return false;
      const searchable = [pawn.id, pawn.officialName, this.db.label(pawn.id), pawn.note, pawn.descriptor, pawn.appearance, pawn.personality, pawn.speechStyle, pawn.activity].join(" ").toLocaleLowerCase("ru");
      for (const field of fields) if (field !== "query" && values.get(field) && !String(field === "name" ? pawn.officialName : field === "id" ? pawn.id : pawn[field]).toLocaleLowerCase("ru").includes(values.get(field)!)) return false;
      if (queryText && !searchable.includes(queryText)) return false;
      if (x !== undefined && pawn.x !== x) return false;
      if (y !== undefined && pawn.y !== y) return false;
      if (maxDistance !== undefined && distance(player, pawn) > maxDistance) return false;
      return true;
    }).slice(0, Math.max(1, Math.min(100, Number(args.limit) || 100)));
    if (!result.length) return "NPC не найдены по заданным параметрам.";
    return `Найдено NPC: ${result.length}\n${result.map((pawn) => `${pawn.officialName} [id=${pawn.id}] — ${pawn.descriptor}; внешность: ${pawn.appearance}; занятие: ${pawn.activity}; характер: ${pawn.personality}; координаты: (${pawn.x}, ${pawn.y}); расстояние до игрока: ${distance(player, pawn).toFixed(1)}`).join("\n")}`;
  }

  private freePointNearPlayer(): Point {
    const player = this.db.pawn("player");
    for (let radius = 1; radius < WORLD_SIZE; radius += 1) {
      for (let y = player.y - radius; y <= player.y + radius; y += 1) {
        for (let x = player.x - radius; x <= player.x + radius; x += 1) {
          const point = { x, y };
          if (this.canEnter(point, "admin")) return point;
        }
      }
    }
    return { x: 0, y: 0 };
  }
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? Math.round(value) : min));
}

function uniqueNpcId(name: string, existing: string[]): string {
  const base = name.toLocaleLowerCase("ru").replace(/[^а-яёa-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "npc";
  let id = base;
  let index = 2;
  while (existing.includes(id)) {
    id = `${base}-${index}`;
    index += 1;
  }
  return id;
}
