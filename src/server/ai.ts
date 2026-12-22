import type { Point, Volume } from "../shared/types.js";
import type { Config } from "./config.js";
import type { ActionResult, NovaDatabase, PawnRecord } from "./database.js";
import { distance } from "./world.js";

export interface AgentBridge {
  sendMessage: (npcId: string, text: string, volume: Volume, expectsResponse: boolean, turnId?: number) => void;
  isTurnCurrent: (turnId?: number) => boolean;
  setPlan: (npcId: string, activity: string) => void;
  movePawn: (npcId: string, point: Point) => boolean;
  followPlayer: (npcId: string) => void;
  stopFollowing: (npcId: string) => void;
  giveItem: (npcId: string, itemId: string, quantity: number) => ActionResult;
  takeItem: (npcId: string, itemId: string, quantity: number) => ActionResult;
  gatherTogether: (npcId: string) => ActionResult;
  log: (kind: "ai_tool" | "dialogue" | "movement" | "system", text: string) => void;
  changed: () => void;
}

type DialogueEvent = { kind: "message" | "silence" | "action"; text: string; volume: Volume; actionResult?: string; turnId?: number };
type DialogueContext = { members: string[]; lastSpeakerId: string | null };
type AddressMode = "specific" | "group" | "ambient";
type RouteDecision = { selected: PawnRecord[]; mode: AddressMode };
type CompletionMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
};

const tools = [
  {
    type: "function",
    function: {
      name: "send_chat_message",
      description: "Произнести реплику игроку. Используй ровно один раз для финального ответа.",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string", description: "Реплика на русском языке, 1–4 предложения" },
          volume: { type: "string", enum: ["whisper", "normal", "shout"] },
          expects_response: { type: "boolean", description: "true, если NPC задал вопрос и ждёт ответа 20 секунд" },
        },
        required: ["text", "volume", "expects_response"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_memory",
      description: "Найти воспоминания NPC по смысловой подсказке.",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "add_memory",
      description: "Запомнить важный факт о игроке или событии. Не сохраняй каждую реплику.",
      parameters: { type: "object", properties: { content: { type: "string" } }, required: ["content"] },
    },
  },
  {
    type: "function",
    function: {
      name: "update_relation",
      description: "Изменить отношение к игроку только за значимый поступок или реплику.",
      parameters: {
        type: "object",
        properties: {
          delta: { type: "integer", minimum: -20, maximum: 20 },
          reason: { type: "string" },
        },
        required: ["delta", "reason"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_pawn_plan",
      description: "Изменить текущее занятие NPC.",
      parameters: { type: "object", properties: { activity: { type: "string" } }, required: ["activity"] },
    },
  },
  {
    type: "function",
    function: {
      name: "move_pawn",
      description: "Направить NPC к клетке карты 16×16. Координаты от 0 до 15.",
      parameters: {
        type: "object",
        properties: { x: { type: "integer" }, y: { type: "integer" } },
        required: ["x", "y"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "follow_player",
      description: "Начать постоянно следовать за игроком по его просьбе: «следуй за мной», «пойдём со мной», «не отставай».",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "stop_following",
      description: "Прекратить следование за игроком и остаться на месте по просьбе «оставайся», «не следуй», «стой здесь».",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "update_relationship",
      description: "Изменить доверие и романтическую симпатию после значимой реплики или совместного действия.",
      parameters: {
        type: "object",
        properties: {
          trust_delta: { type: "integer", minimum: -20, maximum: 20 },
          romance_delta: { type: "integer", minimum: -20, maximum: 20 },
          reason: { type: "string" },
        },
        required: ["trust_delta", "romance_delta", "reason"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "give_item",
      description: "Реально передать предмет игроку. Обязательно вызови при согласии дать траву; реплика возможна только после результата.",
      parameters: {
        type: "object",
        properties: { item_id: { type: "string", enum: ["herb"] }, quantity: { type: "integer", minimum: 1, maximum: 99 } },
        required: ["item_id", "quantity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "take_item",
      description: "Принять предмет, который игрок явно передаёт NPC. Проверяет настоящий инвентарь игрока.",
      parameters: {
        type: "object",
        properties: { item_id: { type: "string", enum: ["herb"] }, quantity: { type: "integer", minimum: 1, maximum: 99 } },
        required: ["item_id", "quantity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "gather_together",
      description: "Выполнить совместный сбор травы после согласия. Добавляет по одной траве игроку и NPC.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "accept_partnership",
      description: "Подтвердить взаимное партнёрство или брак. Сработает только при достаточных доверии и симпатии.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "update_dialogue",
      description: "Уточнить текущую тему, цель игрока и незавершённое действие, если они изменились.",
      parameters: {
        type: "object",
        properties: { topic: { type: "string" }, player_goal: { type: "string" }, pending_action: { type: "string", description: "Пустая строка, если действие завершено" } },
        required: ["topic", "player_goal", "pending_action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "reveal_identity",
      description: "Вызови, если NPC назвал игроку своё настоящее имя.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_quest",
      description: "Создать или обновить простое поручение, только если оно явно появилось в разговоре.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          status: { type: "string", enum: ["offered", "active", "completed", "failed"] },
          details: { type: "string" },
        },
        required: ["title", "status", "details"],
      },
    },
  },
];

export class AiService {
  lastError: string | null = null;

  constructor(private config: Config, private db: NovaDatabase, private bridge: AgentBridge) {}

  async interpretAdminCommand(text: string, runReadTool?: (name: string, args: Record<string, unknown>) => string | null, onStep?: (text: string) => void): Promise<string> {
    if (!this.enabled) return text;
    const adminTools: any[] = [
      { type: "function", function: { name: "list_npcs", description: "Получить список всех NPC или отфильтровать его по параметрам. Используй для вопросов «какие NPC», «все NPC», «найди NPC».", parameters: { type: "object", properties: { query: { type: "string", description: "Общий поиск по имени, ID, заметке, описанию, внешности, характеру, стилю речи или занятию" }, name: { type: "string" }, id: { type: "string" }, descriptor: { type: "string" }, appearance: { type: "string" }, personality: { type: "string" }, speechStyle: { type: "string" }, activity: { type: "string" }, note: { type: "string" }, x: { type: "integer" }, y: { type: "integer" }, maxDistance: { type: "number", description: "Максимальное расстояние от игрока" }, limit: { type: "integer", minimum: 1, maximum: 100 } } } } },
      { type: "function", function: { name: "delete_npc", description: "Удалить одного или нескольких NPC после подтверждения. Для ближайшего передай target=nearest, для нескольких targets.", parameters: { type: "object", properties: { target: { type: "string" }, targets: { type: "array", items: { type: "string" } } } } } },
      { type: "function", function: { name: "delete_npcs", description: "Пакетно удалить найденных NPC после подтверждения. Используй ids из результата list_npcs.", parameters: { type: "object", properties: { ids: { type: "array", items: { type: "string" } } }, required: ["ids"] } } },
      { type: "function", function: { name: "create_npc", description: "Создать одного или несколько NPC после подтверждения. Если пользователь просит придумать новые значения, ОБЯЗАТЕЛЬНО заполни npcs индивидуальными personality, speechStyle, descriptor, appearance, activity, color и name. Не оставляй их пустыми.", parameters: { type: "object", properties: { count: { type: "integer", minimum: 1, maximum: 50 }, name: { type: "string" }, npcs: { type: "array", items: { type: "object", properties: { name: { type: "string" }, descriptor: { type: "string" }, appearance: { type: "string" }, personality: { type: "string" }, speechStyle: { type: "string" }, activity: { type: "string" }, color: { type: "string" } } } } }, required: ["count"] } } },
      { type: "function", function: { name: "create_building", description: "Создать постройку после подтверждения.", parameters: { type: "object", properties: { name: { type: "string" }, x: { type: "integer" }, y: { type: "integer" } }, required: ["name"] } } },
      { type: "function", function: { name: "give_item", description: "Выдать игроку предмет после подтверждения.", parameters: { type: "object", properties: { item: { type: "string" }, quantity: { type: "integer" } }, required: ["item", "quantity"] } } },
      { type: "function", function: { name: "move_npc", description: "Переместить NPC на координаты после подтверждения.", parameters: { type: "object", properties: { target: { type: "string" }, x: { type: "integer" }, y: { type: "integer" } }, required: ["target", "x", "y"] } } },
      { type: "function", function: { name: "update_npc", description: "Изменить параметр NPC после подтверждения.", parameters: { type: "object", properties: { target: { type: "string" }, field: { type: "string", enum: ["personality", "speechStyle", "descriptor", "appearance", "activity"] }, value: { type: "string" } }, required: ["target", "field", "value"] } } },
      { type: "function", function: { name: "edit_npc", description: "Изменить одного или нескольких NPC одной подтверждаемой операцией. Понимай диапазоны вроде «НПС от 1 до 5» и передавай targets массивом. Для уникальных значений используй per_target — отдельные изменения для каждого target. changes может содержать name, descriptor, appearance, personality, speechStyle, activity, color, note.", parameters: { type: "object", properties: { targets: { type: "array", items: { type: "string" } }, changes: { type: "object" }, per_target: { type: "array", items: { type: "object", properties: { target: { type: "string" }, changes: { type: "object" } }, required: ["target", "changes"] } } }, required: ["targets"] } } },
      { type: "function", function: { name: "reset_relations", description: "Сбросить все отношения после подтверждения.", parameters: { type: "object", properties: {} } } },
      { type: "function", function: { name: "close_dialogue", description: "Закрыть текущий диалог после подтверждения.", parameters: { type: "object", properties: {} } } },
      { type: "function", function: { name: "create_quest", description: "Создать квест для NPC после подтверждения.", parameters: { type: "object", properties: { target: { type: "string" }, title: { type: "string" }, details: { type: "string" } }, required: ["target", "title", "details"] } } },
    ];
    const messages: CompletionMessage[] = [
      { role: "system", content: "Ты AI-администратор игровой отладки. Для запроса, который меняет объекты, выполни полный цикл: сначала получи данные, проанализируй результат, затем вызови инструмент изменения. Не завершай ответ после list_npcs, если задача ещё не выполнена. Для удаления по фильтру используй delete_npcs с ids найденных объектов. Не возвращай текстовую команду и не выполняй действие сам." },
      { role: "user", content: text },
    ];
    for (let step = 0; step < 8; step += 1) {
      const message = await this.completion(this.config.model, messages, adminTools, 0.1);
      const call = message.tool_calls?.[0];
      if (!call) throw new Error("AI-администратор не выбрал системный tool");
      const args = JSON.parse(call.function.arguments) as Record<string, unknown>;
      onStep?.(`Шаг ${step + 1}: ${call.function.name}`);
      if (!runReadTool || call.function.name !== "list_npcs") return JSON.stringify({ tool: call.function.name, args });
      const result = runReadTool(call.function.name, args);
      if (result === null) return JSON.stringify({ tool: call.function.name, args });
      messages.push({ role: "assistant", content: message.content, tool_calls: message.tool_calls });
      messages.push({ role: "tool", content: result, tool_call_id: call.id });
    }
    throw new Error("AI-администратор превысил лимит шагов");
  }

  get enabled(): boolean {
    return this.config.apiKey.length > 0;
  }

  get model(): string {
    return this.config.model;
  }

  async route(text: string, candidates: PawnRecord[], dialogue: DialogueContext | null): Promise<RouteDecision> {
    if (candidates.length === 0) return { selected: [], mode: "ambient" };
    const addressed = findAddressed(text, this.db.pawns().filter((npc) => !npc.isPlayer));
    if (addressed.length) {
      const addressedIds = new Set(addressed.map((npc) => npc.id));
      const audible = candidates.filter((npc) => addressedIds.has(npc.id)).slice(0, 3);
      return { selected: audible.length ? audible : addressed.slice(0, 3), mode: "specific" };
    }
    if (!this.enabled) return this.offlineRoute(text, candidates, dialogue);
    const roster = candidates.map((npc) => ({
      id: npc.id,
      visible_name: npc.note || (npc.introduced ? npc.officialName : npc.descriptor),
      real_name: npc.introduced ? npc.officialName : undefined,
      appearance: npc.appearance,
      activity: npc.activity,
      relation: npc.relation,
      is_dialogue_member: dialogue?.members.includes(npc.id) ?? false,
    }));
    try {
      const message = await this.completion(this.config.routerModel, [
        {
          role: "system",
          content: "Ты роутер реплик в RPG. Верни только JSON: {\"selected_ids\":[string],\"mode\":\"specific|group|ambient\"}. specific — есть явное обращение по имени или внешности; group — обращение ко всем; ambient — явного адресата нет. При active_dialogue_members обычную ambient-реплику могут получить только участники группы, посторонний NPC не может перехватить разговор. Новый NPC выбирается только при явном specific-обращении к нему. Для ambient без группы на приветствие или вопрос «кто слышит» выбери одного кандидата; только реплика самому себе может не иметь адресата. Не выбирай больше трёх.",
        },
        { role: "user", content: JSON.stringify({ player_message: text, candidates: roster, active_dialogue_members: dialogue?.members ?? [], last_npc_speaker: dialogue?.lastSpeakerId ?? null }) },
      ], undefined, 0.1);
      const parsed = JSON.parse(extractJson(message.content)) as { selected_ids?: string[]; mode?: AddressMode };
      const ids = new Set(parsed.selected_ids ?? []);
      const mode: AddressMode = parsed.mode === "group" || parsed.mode === "ambient" ? parsed.mode : "specific";
      let selected = candidates.filter((npc) => ids.has(npc.id)).slice(0, 3);
      if (mode === "group") {
        selected = dialogue?.members.length
          ? candidates.filter((npc) => dialogue.members.includes(npc.id))
          : candidates.slice(0, 3);
      } else if (mode === "ambient") {
        if (dialogue?.members.length) {
          const members = candidates.filter((npc) => dialogue.members.includes(npc.id));
          if (!members.length) return this.offlineRoute(text, candidates, null);
          const lastSpeaker = members.find((npc) => npc.id === dialogue.lastSpeakerId);
          selected = [lastSpeaker ?? members[0]];
        } else {
          selected = selected.slice(0, 1);
        }
      }
      if (!selected.length && (mode === "specific" || (mode === "ambient" && !dialogue?.members.length))) {
        return this.offlineRoute(text, candidates, dialogue);
      }
      return { selected, mode };
    } catch (error) {
      this.lastError = errorMessage(error);
      return this.offlineRoute(text, candidates, dialogue);
    }
  }

  async respond(npcId: string, event: DialogueEvent): Promise<void> {
    if (!this.bridge.isTurnCurrent(event.turnId)) return;
    if (this.enabled) {
      try {
        await this.llmRespond(npcId, event);
        this.lastError = null;
        return;
      } catch (error) {
        if (!this.bridge.isTurnCurrent(event.turnId)) return;
        this.lastError = errorMessage(error);
        console.error(`AI response failed for ${npcId}: ${this.lastError}`);
      }
    }
    if (this.bridge.isTurnCurrent(event.turnId)) this.offlineRespond(npcId, event);
  }

  private async completion(model: string, messages: CompletionMessage[], availableTools?: typeof tools, temperature = 0.8): Promise<CompletionMessage> {
    const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.config.apiKey}` },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        ...(availableTools ? { tools: availableTools, tool_choice: "auto", parallel_tool_calls: false } : {}),
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) throw new Error(`API ${response.status}: ${(await response.text()).slice(0, 240)}`);
    const data = await response.json() as { choices?: Array<{ message?: CompletionMessage }> };
    const message = data.choices?.[0]?.message;
    if (!message) throw new Error("API вернул пустой ответ");
    return message;
  }

  private async llmRespond(npcId: string, event: DialogueEvent): Promise<void> {
    const npc = this.db.pawn(npcId);
    const memories = this.db.memories(npcId, "", 8);
    const recentReplies = this.db.messages(30).filter((message) => message.pawnId === npcId).slice(-4).reverse().map((message) => message.text);
    const context = {
      your_id: npc.id,
      real_name: npc.officialName,
      name_known_to_player: npc.introduced || Boolean(npc.note),
      appearance: npc.appearance,
      personality: npc.personality,
      speech_style: npc.speechStyle,
      current_activity: npc.activity,
      following_player: npc.followTargetId === "player",
      position: { x: npc.x, y: npc.y },
      relation_to_player: { trust: npc.relation, romance: npc.romance, stage: npc.relationshipStage, reason: npc.relationReason },
      dialogue_state: this.db.dialogue(),
      your_inventory: this.db.inventory(npcId),
      player_inventory: this.db.inventory("player"),
      recent_replies: recentReplies,
      memories,
      event: event.kind === "silence"
        ? "Игрок не ответил на твой вопрос за 20 секунд. Продолжи текущую тему и не задавай новый вопрос."
        : event.kind === "action"
          ? { player_action: event.text, confirmed_result: event.actionResult, volume: event.volume }
          : { player_said: event.text, volume: event.volume },
    };
    const messages: CompletionMessage[] = [
      {
        role: "system",
        content: `Ты отыгрываешь одного NPC в живой настольной RPG. Отвечай на русском, оставайся в характере, не описывай механики и не упоминай ИИ. Сначала ответь на последнее намерение игрока и учти dialogue_state.pending_action; не меняй тему, пока намерение не завершено. Учитывай местоимения по текущей теме. Не повторяй recent_replies и не используй повторно один и тот же факт без новой причины. Реплика естественная и короткая. Для передачи травы вызови give_item, для принятия переданной игроком травы — take_item, для совместного сбора — gather_together. Не описывай успех действия, если tool вернул ошибку. На просьбу следовать вызови follow_player, остаться — stop_following. Если игрок просит вести к травам, используй move_pawn к тихому лугу {x:4,y:12}. На предложение брака дай прямой и последовательный ответ: при stage partner можешь принять через accept_partnership, на ранней стадии доброжелательно откажи и назови конкретное условие сближения; не уходи в постороннюю тему. Значимые чувства и поступки отражай через update_relationship. Если представился именем, вызови reveal_identity. При необходимости уточни состояние через update_dialogue. Затем обязательно отправь реплику через send_chat_message. Если событие — молчание, продолжи текущую тему, expects_response должен быть false.`, 
      },
      { role: "user", content: JSON.stringify(context) },
    ];
    let spoke = false;
    for (let step = 0; step < 6; step += 1) {
      const message = await this.completion(this.config.model, messages, tools);
      if (!this.bridge.isTurnCurrent(event.turnId)) return;
      messages.push(message);
      if (!message.tool_calls?.length) {
        if (message.content && !spoke) {
          if (isRepetitive(message.content, recentReplies)) {
            messages.push({ role: "user", content: "Этот ответ повторяет твои недавние реплики. Ответь по текущему намерению иначе, без повторения старых фактов." });
            continue;
          }
          this.bridge.sendMessage(npcId, message.content, "normal", event.kind !== "silence" && message.content.includes("?"), event.turnId);
          spoke = true;
          break;
        }
        throw new Error("Модель не вызвала send_chat_message");
      }
      for (const call of message.tool_calls) {
        const args = call.function.arguments ? JSON.parse(call.function.arguments) as Record<string, unknown> : {};
        let result: unknown = { ok: true };
        this.bridge.log("ai_tool", `${npc.officialName}: ${call.function.name}(${JSON.stringify(args).slice(0, 260)})`);
        switch (call.function.name) {
          case "send_chat_message": {
            if (spoke) {
              result = { ok: false, error: "Реплика уже отправлена" };
              break;
            }
            const reply = String(args.text);
            if (isRepetitive(reply, recentReplies)) {
              result = { ok: false, error: "Ответ повторяет недавние реплики. Сформулируй иначе и ответь на текущее намерение." };
              break;
            }
            this.bridge.sendMessage(npcId, reply, validVolume(args.volume), event.kind !== "silence" && Boolean(args.expects_response), event.turnId);
            spoke = true;
            break;
          }
          case "search_memory":
            result = { memories: this.db.memories(npcId, String(args.query ?? "")) };
            break;
          case "add_memory":
            this.db.addMemory(npcId, String(args.content).slice(0, 600));
            break;
          case "update_relation":
            this.db.updateRelation(npcId, clamp(Number(args.delta), -20, 20), String(args.reason).slice(0, 300));
            break;
          case "update_relationship":
            this.db.updateRelationship(npcId, clamp(Number(args.trust_delta), -20, 20), clamp(Number(args.romance_delta), -20, 20), String(args.reason).slice(0, 300));
            break;
          case "give_item":
            result = this.bridge.giveItem(npcId, String(args.item_id), Number(args.quantity));
            break;
          case "take_item":
            result = this.bridge.takeItem(npcId, String(args.item_id), Number(args.quantity));
            break;
          case "gather_together":
            result = this.bridge.gatherTogether(npcId);
            break;
          case "accept_partnership":
            result = this.db.acceptPartnership(npcId);
            break;
          case "update_dialogue":
            this.db.setDialogueContext(String(args.topic).slice(0, 120), String(args.player_goal).slice(0, 240), args.pending_action ? String(args.pending_action).slice(0, 300) : null, event.turnId);
            break;
          case "set_pawn_plan":
            this.bridge.setPlan(npcId, String(args.activity).slice(0, 160));
            break;
          case "move_pawn":
            result = { ok: this.bridge.movePawn(npcId, { x: Number(args.x), y: Number(args.y) }) };
            break;
          case "follow_player":
            this.bridge.followPlayer(npcId);
            break;
          case "stop_following":
            this.bridge.stopFollowing(npcId);
            break;
          case "reveal_identity":
            this.db.reveal(npcId);
            break;
          case "manage_quest":
            this.db.manageQuest(npcId, String(args.title).slice(0, 120), String(args.status), String(args.details).slice(0, 600));
            break;
          default:
            result = { ok: false, error: "Неизвестный tool" };
        }
        this.bridge.log("ai_tool", `${npc.officialName}: ${call.function.name} -> ${JSON.stringify(result).slice(0, 260)}`);
        this.bridge.changed();
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
      }
      if (spoke) break;
    }
    if (!spoke) throw new Error("Модель не отправила реплику за 6 шагов");
  }

  private offlineRoute(text: string, candidates: PawnRecord[], dialogue: DialogueContext | null): RouteDecision {
    const normalized = text.toLocaleLowerCase("ru");
    const members = dialogue?.members.length ? candidates.filter((npc) => dialogue.members.includes(npc.id)) : [];
    if (/(?:^|\s)(всем|все|господа|ребята|здравствуйте)(?=\s|$|[.,!?])/i.test(normalized)) {
      return { selected: members.length ? members : candidates.slice(0, 3), mode: "group" };
    }
    const addressed = findAddressed(text, candidates);
    if (addressed.length) return { selected: addressed, mode: "specific" };
    if (/^(интересно|хм|эх)|что[- ]то тут тихо|сам с собой/i.test(normalized)) {
      const bard = members.find((npc) => npc.id === "sel") ?? (members.length ? undefined : candidates.find((npc) => npc.id === "sel"));
      return { selected: bard && normalized.includes("тихо") ? [bard] : [], mode: "ambient" };
    }
    if (members.length) {
      const lastSpeaker = members.find((npc) => npc.id === dialogue?.lastSpeakerId);
      return { selected: [lastSpeaker ?? members[0]], mode: "ambient" };
    }
    const player = this.db.pawn("player");
    const nearest = [...candidates].sort((a, b) => distance(player, a) - distance(player, b))[0];
    return { selected: [nearest], mode: "ambient" };
  }

  private offlineRespond(npcId: string, event: DialogueEvent): void {
    const npc = this.db.pawn(npcId);
    if (event.kind === "silence") {
      const topic = this.db.dialogue()?.topic;
      const lines: Record<string, string> = {
        mira: "Не торопись. Я останусь рядом и продолжу наш разговор, когда будешь готов.",
        torvin: "Молчишь? Ладно. Я пока останусь здесь.",
        sel: "Пауза тоже часть мелодии. Продолжим нашу тему, когда будешь готов.",
      };
      const reply = topic === "Отношения"
        ? "Я помню наш разговор об отношениях. Для близости мне нужны время и настоящие поступки, а не только громкие слова."
        : topic === "Травы и совместный сбор"
          ? "Я сохраню наше намерение собрать травы. Продолжим с того же места, когда будешь готов."
          : lines[npcId] ?? "Что ж, продолжим наш разговор позже.";
      this.bridge.sendMessage(npcId, reply, "normal", false, event.turnId);
      this.bridge.setPlan(npcId, npc.activity);
      return;
    }
    if (event.kind === "action") {
      this.db.updateRelationship(npcId, 1, 0, "Игрок собрал траву рядом с NPC");
      this.bridge.sendMessage(npcId, "Вижу результат своими глазами: трава у тебя. Складывай её аккуратно, чтобы листья не помялись.", "normal", false, event.turnId);
      this.bridge.changed();
      return;
    }

    const text = event.text.toLocaleLowerCase("ru");
    const greeting = /привет|здравств|добрый|доброе/.test(text);
    const asksName = /как.*зовут|кто ты|тво[её] имя|представься/.test(text);
    const rude = /дурак|идиот|заткнись|ублюдок/.test(text);
    const feminine = npcId === "mira";
    const pendingAction = this.db.dialogue()?.pendingAction ?? "";
    const marriage = /выходи за меня|стань.*женой|станешь.*(?:женой|ей)|будешь моей женой|замуж за меня/.test(text);
    const confirmation = /серь[её]зен|^да[, !]/.test(text) && this.db.dialogue()?.playerGoal?.includes("брака");
    let reply: string;
    let expects = false;

    if (/вот|держи|как ты и просила/.test(text) && /трав/.test(text)) {
      const amount = Number(text.match(/трава\w*\s*[x×]\s*(\d+)/i)?.[1] ?? 1);
      const result = this.bridge.takeItem(npcId, "herb", amount);
      reply = result.ok ? `Спасибо. ${feminine ? "Я приняла" : "Я принял"} Трава ×${result.quantity ?? amount}; теперь она в моей сумке.` : `Не могу принять: ${result.message}`;
    } else if (/собер\w*.*вместе|вместе.*собер|пойд[её]м.*трав/.test(text) || (/^давай[.!]?$/.test(text) && pendingAction.includes("совместный сбор"))) {
      const result = this.bridge.gatherTogether(npcId);
      reply = result.ok ? "Вот и общее дело. Мы оба собрали по одной траве — теперь результат виден в наших сумках." : result.message;
    } else if ((/дай|передай|поделись/.test(text) && /трав|чая|чай/.test(text)) || (/^давай[.!]?$/.test(text) && pendingAction.includes("передать траву"))) {
      const result = this.bridge.giveItem(npcId, "herb", 1);
      reply = result.ok ? `Держи одну траву для чая. ${feminine ? "Я передала" : "Я передал"} её в твою сумку.` : `Пока не могу дать: ${result.message}`;
    } else if (marriage || confirmation) {
      this.db.updateRelationship(npcId, 1, 3, "Игрок серьёзно предложил отношения");
      const partnership = this.db.acceptPartnership(npcId);
      reply = partnership.ok
        ? "Да. Мы уже достаточно знаем друг друга и проверили чувства делами — я принимаю твоё предложение."
        : `${feminine ? "Я не готова" : "Я не готов"} принять предложение сейчас. Сначала нам нужно лучше узнать друг друга и проверить симпатию совместными поступками; мой ответ не изменится от одного повторения.`;
    } else if (/люблю|ради тебя|жену|жена/.test(text)) {
      this.db.updateRelationship(npcId, 1, 2, "Игрок проявил романтический интерес");
      reply = npc.relationshipStage === "romantic" || npc.relationshipStage === "partner"
        ? "Твои чувства мне дороги. Давай продолжать сближаться через поступки, а не только признания."
        : "Я поняла, что речь обо мне и о твоих чувствах. Пока это лишь начало знакомства — дай нам время узнать друг друга.";
    } else if (/(веди|проведи|покажи.*куда|отведи)/.test(text) && /трав|луг|мест|сбор/.test(text)) {
      const moved = this.bridge.movePawn(npcId, { x: 4, y: 12 });
      reply = moved
        ? npcId === "mira" ? "Пойдём к тихому лугу. Там трава растёт гуще, я покажу место." : "Покажу ближайшее подходящее место. Держись рядом."
        : "Сейчас не могу проложить путь туда. Подойди ближе к открытой дороге, и попробуем ещё раз.";
    } else if (/^(хорошо|ладно|понял|поняла|согласен|согласна|ясно)[.!]?$/.test(text)) {
      this.db.setDialogueContext(this.db.dialogue()?.topic ?? null, this.db.dialogue()?.playerGoal ?? null, null, event.turnId);
      reply = npcId === "mira" ? "Хорошо. Тогда продолжим спокойно, без спешки." : npcId === "torvin" ? "Принято. Тогда действуем по порядку." : "Отлично. Значит, держим эту ноту и идём дальше.";
    } else if (/оставайся|останься|не следуй|прекрати следовать|стой здесь|стой на месте|жди здесь/.test(text)) {
      this.bridge.stopFollowing(npcId);
      reply = npcId === "torvin" ? "Понял. Остаюсь здесь и наблюдаю за дорогой." : npcId === "mira" ? "Хорошо, я подожду здесь. Возвращайся, когда будешь готов." : "Остановлюсь на этой ноте. Найдёшь меня здесь, когда захочешь продолжить путь.";
    } else if (/следуй|следовать|пойд[её]м|пошли|за мной|не отставай|ходи со мной|сопровожд/.test(text)) {
      this.bridge.followPlayer(npcId);
      reply = npcId === "torvin" ? "Принято. Иду следом и прикрываю твою спину." : npcId === "mira" ? "Хорошо, я пойду с тобой. Только не слишком торопись." : "Иду следом! Возможно, наша дорога сама сложится в балладу.";
    } else if (rude) {
      this.db.updateRelation(npcId, -10, "Грубо разговаривал при знакомстве");
      this.db.addMemory(npcId, `Путник был груб: «${event.text.slice(0, 160)}».`);
      reply = npcId === "torvin" ? "Попридержи язык, путник. На этой дороге грубость быстро кончается плохо." : npcId === "mira" ? "Такой разговор мне не нужен. Вернёшься к вежливости — поговорим." : "О, резкая нота. Попробуй ещё раз, уже без шипения.";
    } else if (greeting || asksName) {
      this.db.reveal(npcId);
      this.db.addMemory(npcId, "Познакомился с путником на старом перекрёстке.");
      this.db.updateRelation(npcId, 2, "Вежливое знакомство");
      if (npcId === "mira") reply = "Добрый день. Я Мира, собираю здесь травы. А что привело тебя на перекрёсток?";
      else if (npcId === "torvin") reply = "Приветствую. Торвин, страж этой дороги. Тебе пройти или нужна помощь?";
      else reply = "Приветствую, живая душа! Я Сэль, бард без сцены, зато с лирой. О чём споём первым?";
      expects = true;
    } else if (/что.*дела|чем.*занят|занимаешься/.test(text)) {
      reply = npcId === "mira" ? `Сейчас: ${npc.activity.toLocaleLowerCase("ru")}. После дождя здесь находятся отличные листья.` : npcId === "torvin" ? `${npc.activity}. Смотрю, чтобы дорога оставалась спокойной.` : `${npc.activity}. Вдруг этот перекрёсток сам подскажет мне припев?`;
    } else if (/пока|прощай|до встречи/.test(text)) {
      reply = npcId === "torvin" ? "Счастливого пути. Держись дороги." : npcId === "mira" ? "Береги себя. И не рви растения с корнем без нужды." : "До встречи! Принеси мне как-нибудь историю из дороги.";
    } else if (/помощь|поручен|работа|задани|квест/.test(text)) {
      reply = npcId === "mira" ? "Мне пригодилась бы пара глаз, знающих травы. Пока просто скажи, если увидишь серебристый папоротник." : npcId === "torvin" ? "Помощь? Начни с простого: если заметишь что-то странное на дороге, скажи мне." : "Составь мне компанию и расскажи необычную историю — лучшая работа для путника!";
      this.db.manageQuest(npcId, npcId === "mira" ? "Серебристый папоротник" : npcId === "torvin" ? "Спокойная дорога" : "История для барда", "offered", reply);
    } else {
      const openings: Record<string, string> = {
        mira: "Слушаю тебя внимательно.",
        torvin: "Говори прямее, путник.",
        sel: "Любопытное начало для баллады.",
      };
      const endings: Record<string, string> = {
        mira: "Что ты имел в виду?",
        torvin: "Что мне с этим делать?",
        sel: "И что случилось дальше?",
      };
      reply = `${openings[npcId]} «${event.text.slice(0, 100)}» — ${endings[npcId]}`;
      expects = true;
    }
    this.bridge.sendMessage(npcId, reply, "normal", expects, event.turnId);
    this.bridge.changed();
  }
}

function findAddressed(text: string, pawns: PawnRecord[]): PawnRecord[] {
  const normalized = text.toLocaleLowerCase("ru");
  const aliases: Record<string, string[]> = {
    mira: ["мира", "женщин", "медн", "травниц", "коса"],
    torvin: ["торвин", "носат", "страж", "лат", "доспех", "главн"],
    sel: ["сэль", "сэл", "бард", "капюшон", "лир", "зелен", "зелён"],
  };
  return pawns.filter((npc) => {
    const names = [npc.officialName, npc.note, npc.descriptor, ...aliases[npc.id] || []].join(" ").toLocaleLowerCase("ru");
    return aliases[npc.id]?.some((alias) => normalized.includes(alias)) || [...names.matchAll(/[а-яёa-z]{4,}/gi)].some((match) => normalized.includes(match[0]));
  });
}

function isRepetitive(text: string, recentReplies: string[]): boolean {
  const normalized = text.toLocaleLowerCase("ru").replace(/[^а-яёa-z0-9]+/gi, " ").trim();
  if (recentReplies.some((reply) => reply.toLocaleLowerCase("ru").replace(/[^а-яёa-z0-9]+/gi, " ").trim() === normalized)) return true;
  return ["после дождя", "что ты ищешь", "что привело тебя"].some((phrase) =>
    normalized.includes(phrase) && recentReplies.slice(0, 2).some((reply) => reply.toLocaleLowerCase("ru").includes(phrase)));
}

function validVolume(value: unknown): Volume {
  return value === "whisper" || value === "shout" ? value : "normal";
}

function extractJson(text: string | null): string {
  const value = text?.trim() ?? "{}";
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");
  return start >= 0 && end >= start ? value.slice(start, end + 1) : "{}";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? Math.round(value) : 0));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
