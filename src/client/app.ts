import type { PawnView, Volume, WorldState } from "../shared/types.js";

const canvas = element<HTMLCanvasElement>("world");
const context = canvas.getContext("2d")!;
const messagesElement = element<HTMLDivElement>("messages");
const input = element<HTMLTextAreaElement>("chatInput");
const inspectCard = element<HTMLElement>("inspectCard");
const thinkingElement = element<HTMLDivElement>("thinking");
const adminInput = element<HTMLTextAreaElement>("adminInput");
const sessionLogs = element<HTMLDivElement>("sessionLogs");
const copyLogsButton = element<HTMLButtonElement>("copyLogs");
const questsList = element<HTMLDivElement>("questsList");
const adminConfirmation = element<HTMLDivElement>("adminConfirmation");
const adminHistory = element<HTMLDivElement>("adminHistory");
const adminThinking = element<HTMLDivElement>("adminThinking");
const adminFeedback = element<HTMLTextAreaElement>("adminFeedback");
let pendingConfirmationId: string | null = null;
let pendingAdminRequest = "";
const adminTranscript: Array<{ role: "user" | "ai" | "system"; text: string }> = [];
const tileSize = canvas.width / 16;
const volumeRadius: Record<Volume, number> = { whisper: 2, normal: 6, shout: 12 };
const volumeNames: Record<Volume, string> = { whisper: "шёпот", normal: "обычная речь", shout: "крик" };
let state: WorldState | null = null;
let selectedPawnId: string | null = null;
let volume: Volume = "normal";
let hovered: { x: number; y: number } | null = null;
let chatSignature = "";
let inspectSignature = "";
let logsSignature = "";
let typingTimer: ReturnType<typeof setTimeout> | undefined;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const pawnButtons = new Map<string, HTMLButtonElement>();
const visualPawns = new Map<string, { fromX: number; fromY: number; toX: number; toY: number; startedAt: number; duration: number }>();
const speechBubbles = new Map<string, { text: string; expiresAt: number }>();
let lastObservedMessageId = 0;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found as T;
}

function connect(): void {
  const events = new EventSource("/api/events");
  events.addEventListener("state", (event) => {
    update(JSON.parse((event as MessageEvent).data) as WorldState);
    setConnection(true);
  });
  events.onerror = () => setConnection(false);
}

async function initialState(): Promise<void> {
  try {
    update(await api<WorldState>("/api/state"));
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  }
}

function update(next: WorldState): void {
  const now = performance.now();
  syncVisualPawns(next, now);
  captureSpeechBubbles(next, now);
  state = next;
  element("worldTime").textContent = next.worldTime;
  const aiStatus = element("aiStatus");
  aiStatus.classList.toggle("error", Boolean(next.ai.lastError));
  aiStatus.title = next.ai.lastError ?? next.ai.model;
  aiStatus.innerHTML = `<span class="status-dot"></span><span>${escapeHtml(next.ai.lastError ? "AI: резервный режим" : next.ai.enabled ? `AI · ${next.ai.model}` : "Локальный демо-режим")}</span>`;
  element("timeoutStatus").textContent = next.typingPaused ? "Таймер на паузе" : next.pawns.some((pawn) => pawn.waiting) ? "NPC ждёт ответа" : "";
  if (selectedPawnId && !next.pawns.some((pawn) => pawn.id === selectedPawnId && !pawn.isPlayer)) selectedPawnId = null;
  renderInspect();
  renderMessages();
  renderThinking();
  renderDialogueGroup();
  renderInventory();
  renderLogs();
  renderQuests();
  renderPawnLayer();
  draw();
}

function syncVisualPawns(next: WorldState, now: number): void {
  for (const pawn of next.pawns) {
    const existing = visualPawns.get(pawn.id);
    if (!existing) {
      visualPawns.set(pawn.id, { fromX: pawn.x, fromY: pawn.y, toX: pawn.x, toY: pawn.y, startedAt: now, duration: 0 });
      continue;
    }
    if (existing.toX === pawn.x && existing.toY === pawn.y) continue;
    visualPawns.set(pawn.id, {
      fromX: pawn.x,
      fromY: pawn.y,
      toX: pawn.x,
      toY: pawn.y,
      startedAt: now,
      duration: 0,
    });
  }
}

function visualPosition(id: string, now: number): { x: number; y: number } {
  const visual = visualPawns.get(id);
  const pawn = state?.pawns.find((entry) => entry.id === id);
  if (!visual) return pawn ? { x: pawn.x, y: pawn.y } : { x: 0, y: 0 };
  if (visual.duration === 0) return { x: visual.toX, y: visual.toY };
  const linear = Math.min(1, Math.max(0, (now - visual.startedAt) / visual.duration));
  // Keep a constant velocity through intermediate cells.
  const progress = linear;
  return {
    x: visual.fromX + (visual.toX - visual.fromX) * progress,
    y: visual.fromY + (visual.toY - visual.fromY) * progress,
  };
}

function captureSpeechBubbles(next: WorldState, now: number): void {
  for (const message of next.messages) {
    if (message.id <= lastObservedMessageId) continue;
    if (lastObservedMessageId > 0 && message.kind === "npc" && message.pawnId) {
      speechBubbles.set(message.pawnId, { text: message.text, expiresAt: now + 9000 });
    }
    lastObservedMessageId = Math.max(lastObservedMessageId, message.id);
  }
}

function renderMessages(): void {
  if (!state) return;
  const signature = state.messages.map((message) => `${message.id}:${message.speaker}:${message.text}`).join("|");
  if (signature === chatSignature) return;
  const nearBottom = messagesElement.scrollHeight - messagesElement.scrollTop - messagesElement.clientHeight < 90;
  chatSignature = signature;
  messagesElement.innerHTML = state.messages.map((message) => {
    if (message.kind === "system") return `<div class="message system">${escapeHtml(message.text)}</div>`;
    const time = new Date(message.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    return `<article class="message ${message.kind}">
      <div class="message-meta"><span class="message-speaker">${escapeHtml(message.speaker)}</span><span class="message-volume">${volumeNames[message.volume]}</span><span class="message-time">${time}</span></div>
      <div class="message-bubble">${escapeHtml(message.text)}</div>
    </article>`;
  }).join("");
  if (nearBottom || state.messages.at(-1)?.kind === "player") messagesElement.scrollTop = messagesElement.scrollHeight;
}

function renderThinking(): void {
  if (!state || !state.thinking.length) {
    thinkingElement.hidden = true;
    return;
  }
  const names = state.thinking.map((id) => state!.pawns.find((pawn) => pawn.id === id)?.label ?? "NPC");
  thinkingElement.hidden = false;
  thinkingElement.lastElementChild!.textContent = `${names.join(", ")} ${names.length === 1 ? "обдумывает" : "обдумывают"} ответ…`;
}

function renderInventory(): void {
  if (!state) return;
  element("inventory").innerHTML = state.inventory.length
    ? state.inventory.map((item) => `<span class="inventory-item">${escapeHtml(item.label)} ×${item.quantity}</span>`).join("")
    : '<span class="inventory-empty">Пусто</span>';
}

function renderLogs(): void {
  if (!state) return;
  const signature = state.logs.map((entry) => `${entry.id}:${entry.text}`).join("|");
  if (signature === logsSignature) return;
  logsSignature = signature;
  element("logCount").textContent = String(state.logs.length);
  sessionLogs.innerHTML = state.logs.slice(-80).map((entry) => {
    const time = new Date(entry.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    return `<div class="log-entry"><span class="log-time">${time}</span><span class="log-kind">${escapeHtml(entry.kind)}</span><span class="log-text">${escapeHtml(entry.text)}</span></div>`;
  }).join("");
  sessionLogs.scrollTop = sessionLogs.scrollHeight;
}

function renderQuests(): void {
  if (!state) return;
  questsList.innerHTML = state.quests.length ? state.quests.map((quest) => `<article class="quest-card"><span class="quest-status">${quest.status === "active" ? "АКТИВЕН" : "ЗАВЕРШЁН"}</span><strong>${escapeHtml(quest.title)}</strong><p>${escapeHtml(quest.description)}</p></article>`).join("") : `<div class="empty-tab">Активных квестов пока нет.</div>`;
}

function renderDialogueGroup(): void {
  const group = element("dialogueGroup");
  if (!state?.dialogue.members.length) {
    group.hidden = true;
    return;
  }
  group.hidden = false;
  const members = group.querySelector<HTMLDivElement>(".dialogue-members")!;
  members.innerHTML = ["Вы", ...state.dialogue.members.map((id) => {
    const pawn = state!.pawns.find((entry) => entry.id === id);
    const active = state!.dialogue.lastSpeakerId === id ? " active" : "";
    return `<span class="dialogue-member${active}">${escapeHtml(pawn?.label ?? id)}</span>`;
  })].join("");
  const context = group.querySelector<HTMLDivElement>(".dialogue-context")!;
  context.innerHTML = state.dialogue.topic
    ? `<strong>${escapeHtml(state.dialogue.topic)}</strong>${state.dialogue.playerGoal ? ` · ${escapeHtml(state.dialogue.playerGoal)}` : ""}${state.dialogue.pendingAction ? `<span class="dialogue-pending">${escapeHtml(state.dialogue.pendingAction)}</span>` : ""}`
    : "";
}

function renderInspect(): void {
  const pawn = state?.pawns.find((entry) => entry.id === selectedPawnId && !entry.isPlayer);
  const signature = pawn ? [pawn.id, pawn.label, pawn.note, pawn.activity, pawn.relation, pawn.romance, pawn.relationshipStage, pawn.waiting].join(":") : "empty";
  if (signature === inspectSignature) {
    const activity = inspectCard.querySelector(".inspect-activity strong");
    if (pawn && activity) activity.textContent = pawn.activity;
    return;
  }
  if (pawn && selectedPawnId === pawn.id && document.activeElement === inspectCard.querySelector("input")) return;
  inspectSignature = signature;
  if (!pawn) {
    inspectCard.innerHTML = `<div class="inspect-empty"><span class="inspect-icon">⌖</span><div><strong>Взгляд на мир</strong><p>Нажмите на NPC, чтобы узнать о нём больше или оставить заметку.</p></div></div>`;
    return;
  }
  const relation = relationLabel(pawn.relation ?? 0);
  const relationWidth = ((pawn.relation ?? 0) + 100) / 2;
  const activeInput = inspectCard.querySelector("input");
  const focusedNote = document.activeElement === activeInput ? (activeInput as HTMLInputElement).value : null;
  inspectCard.innerHTML = `
    <div class="npc-tabs"><button class="npc-tab active" type="button" data-npc-tab="public">Профиль</button><button class="npc-tab" type="button" data-npc-tab="admin">Админский</button></div>
    <div class="npc-public" data-npc-pane="public">
    <div class="inspect-header">
      <span class="inspect-avatar" style="background:${pawn.color}">${pawn.introduced || pawn.note ? escapeHtml(pawn.label.slice(0, 1).toUpperCase()) : "?"}</span>
      <div class="inspect-title"><strong>${escapeHtml(pawn.label)}${pawn.waiting ? '<span class="waiting-label">ждёт ответа</span>' : ""}</strong><small>${escapeHtml(pawn.descriptor)}</small></div>
      <button class="close-inspect" type="button" aria-label="Закрыть">×</button>
    </div>
    <p class="inspect-description">${escapeHtml(pawn.appearance)}</p>
    <div class="inspect-activity"><span>Сейчас</span><strong>${escapeHtml(pawn.activity)}</strong></div>
    <div class="relationship-stage"><span>${stageLabel(pawn.relationshipStage)}</span><small>Романтическая симпатия: ${pawn.romance ?? 0}</small></div>
    <div class="relation-row"><span>${relation}</span><div class="relation-track"><div class="relation-fill" style="width:${relationWidth}%"></div></div><span>${pawn.relation}</span></div>
    <div class="note-row"><input id="npcNote" maxlength="32" value="${escapeHtml(focusedNote ?? pawn.note)}" placeholder="Ваша заметка или имя…" aria-label="Заметка об NPC"><button id="saveNote" type="button">Сохранить</button></div></div>
    <div class="npc-admin" data-npc-pane="admin" hidden><label class="admin-field">Характер<input id="npcPersonality" value="${escapeHtml(pawn.personality)}"></label><label class="admin-field">Стиль речи<input id="npcSpeechStyle" value="${escapeHtml(pawn.speechStyle)}"></label><label class="admin-field">Описание<input id="npcDescriptor" value="${escapeHtml(pawn.descriptor)}"></label><label class="admin-field">Внешность<input id="npcAppearance" value="${escapeHtml(pawn.appearance)}"></label><label class="admin-field">Занятие<input id="npcActivity" value="${escapeHtml(pawn.activity)}"></label><div class="admin-field"><span>Внутренний ID</span><strong>${escapeHtml(pawn.id)}</strong></div><div class="admin-field"><span>Маршрут</span><strong>${pawn.routine.length ? pawn.routine.map(escapeHtml).join(" · ") : "Нет заданного маршрута"}</strong></div><button id="saveNpcAdmin" type="button">Сохранить параметры</button></div>`;
  for (const tab of inspectCard.querySelectorAll<HTMLButtonElement>("[data-npc-tab]")) tab.addEventListener("click", () => {
    for (const other of inspectCard.querySelectorAll<HTMLButtonElement>("[data-npc-tab]")) other.classList.toggle("active", other === tab);
    for (const pane of inspectCard.querySelectorAll<HTMLElement>("[data-npc-pane]")) pane.hidden = pane.dataset.npcPane !== tab.dataset.npcTab;
  });
  inspectCard.querySelector(".close-inspect")?.addEventListener("click", () => {
    selectedPawnId = null;
    renderInspect();
    draw();
  });
  element<HTMLButtonElement>("saveNote").addEventListener("click", async () => {
    const note = element<HTMLInputElement>("npcNote").value;
    try {
      await api("/api/note", { npcId: pawn.id, note });
      showToast("Заметка сохранена");
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error));
    }
  });
  element<HTMLButtonElement>("saveNpcAdmin").addEventListener("click", async () => {
    try {
      await api("/api/npc/update", { npcId: pawn.id, personality: element<HTMLInputElement>("npcPersonality").value, speechStyle: element<HTMLInputElement>("npcSpeechStyle").value, descriptor: element<HTMLInputElement>("npcDescriptor").value, appearance: element<HTMLInputElement>("npcAppearance").value, activity: element<HTMLInputElement>("npcActivity").value });
      showToast("Параметры NPC сохранены");
    } catch (error) { showToast(error instanceof Error ? error.message : String(error)); }
  });
}

function renderPawnLayer(): void {
  if (!state) return;
  const layer = element("pawnLayer");
  for (const pawn of state.pawns.filter((entry) => !entry.isPlayer)) {
    let button = pawnButtons.get(pawn.id);
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "pawn-hit";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        selectedPawnId = pawn.id;
        renderInspect();
        draw();
      });
      pawnButtons.set(pawn.id, button);
      layer.append(button);
    }
    button.setAttribute("aria-label", `Осмотреть: ${pawn.label}`);
    button.title = pawn.label;
  }
}

function updatePawnLayerPositions(now: number): void {
  if (!state) return;
  for (const [id, button] of pawnButtons) {
    const position = visualPosition(id, now);
    button.style.left = `${(position.x + .5) / state.size * 100}%`;
    button.style.top = `${(position.y + .5) / state.size * 100}%`;
  }
}

function draw(now = performance.now()): void {
  if (!state) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const tile of state.tiles) {
    const variation = ((tile.x * 17 + tile.y * 31) % 5) * 1.5;
    context.fillStyle = tile.surface === "road" ? `rgb(${197 + variation}, ${171 + variation}, ${126 + variation})` : `rgb(${214 + variation}, ${198 + variation}, ${157 + variation})`;
    context.fillRect(tile.x * tileSize, tile.y * tileSize, tileSize, tileSize);
    if (tile.surface === "road") {
      context.fillStyle = "rgba(91, 67, 37, .08)";
      const seed = (tile.x * 7 + tile.y * 11) % 4;
      context.fillRect(tile.x * tileSize + 8 + seed * 5, tile.y * tileSize + 13 + seed * 4, 2, 2);
    }
  }
  context.strokeStyle = "rgba(91, 73, 47, .18)";
  context.lineWidth = 1;
  for (let line = 0; line <= state.size; line += 1) {
    context.beginPath();
    context.moveTo(line * tileSize + .5, 0);
    context.lineTo(line * tileSize + .5, canvas.height);
    context.stroke();
    context.beginPath();
    context.moveTo(0, line * tileSize + .5);
    context.lineTo(canvas.width, line * tileSize + .5);
    context.stroke();
  }

  const player = state.pawns.find((pawn) => pawn.isPlayer)!;
  const playerPosition = visualPosition(player.id, now);
  context.save();
  context.strokeStyle = "rgba(112, 77, 45, .24)";
  context.setLineDash([5, 7]);
  context.lineWidth = 1.5;
  context.beginPath();
  context.arc((playerPosition.x + .5) * tileSize, (playerPosition.y + .5) * tileSize, (volumeRadius[volume] + .5) * tileSize, 0, Math.PI * 2);
  context.stroke();
  context.restore();

  if (hovered && inside(hovered.x, hovered.y)) {
    context.fillStyle = "rgba(250, 238, 207, .2)";
    context.fillRect(hovered.x * tileSize + 1, hovered.y * tileSize + 1, tileSize - 2, tileSize - 2);
    context.strokeStyle = "rgba(86, 64, 37, .45)";
    context.strokeRect(hovered.x * tileSize + 2.5, hovered.y * tileSize + 2.5, tileSize - 5, tileSize - 5);
  }
  for (const pawn of state.pawns) drawPawn(pawn, now);
  for (const building of state.buildings) {
    const x = (building.x + .5) * tileSize;
    const y = (building.y + .5) * tileSize;
    context.fillStyle = "#76563f";
    context.fillRect(x - 14, y - 12, 28, 24);
    context.fillStyle = "#b57b52";
    context.beginPath();
    context.moveTo(x - 17, y - 12); context.lineTo(x, y - 25); context.lineTo(x + 17, y - 12); context.closePath(); context.fill();
    context.fillStyle = "#f4e3c2"; context.font = "9px 'Segoe UI'"; context.textAlign = "center"; context.fillText(building.name.slice(0, 16), x, y + 34);
  }
}

function drawPawn(pawn: PawnView, now: number): void {
  const position = visualPosition(pawn.id, now);
  const x = (position.x + .5) * tileSize;
  const y = (position.y + .5) * tileSize;
  const selected = pawn.id === selectedPawnId;
  context.save();
  context.shadowColor = "rgba(47, 33, 19, .35)";
  context.shadowBlur = 7;
  context.shadowOffsetY = 3;
  context.beginPath();
  context.arc(x, y, 16, 0, Math.PI * 2);
  context.fillStyle = pawn.color;
  context.fill();
  context.shadowColor = "transparent";
  context.lineWidth = pawn.isPlayer ? 3 : 2;
  context.strokeStyle = pawn.isPlayer ? "#d2a75c" : "#eadab9";
  context.stroke();
  if (selected) {
    context.setLineDash([3, 3]);
    context.lineWidth = 1.5;
    context.strokeStyle = "#6f422d";
    context.beginPath();
    context.arc(x, y, 21, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
  }
  context.fillStyle = "#f7ecd7";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "600 14px Georgia";
  context.fillText(pawn.isPlayer ? "Я" : pawn.introduced || pawn.note ? pawn.label.slice(0, 1).toUpperCase() : "?", x, y + 1);
  const label = pawn.isPlayer ? "Вы" : shortLabel(pawn);
  context.font = "10px 'Segoe UI'";
  const width = Math.min(context.measureText(label).width + 10, tileSize * 2.25);
  context.fillStyle = "rgba(238, 223, 190, .9)";
  context.fillRect(x - width / 2, y + 20, width, 16);
  context.fillStyle = "#483b2d";
  context.textBaseline = "middle";
  context.fillText(label, x, y + 28, width - 7);
  const bubble = speechBubbles.get(pawn.id);
  if (state!.thinking.includes(pawn.id)) drawThoughtCloud(x, y, now);
  else if (bubble && bubble.expiresAt > now) drawSpeechCloud(x, y, bubble.text, bubble.expiresAt - now);
  else if (pawn.waiting) drawWaitingIndicator(x, y);
  if (bubble && bubble.expiresAt <= now) speechBubbles.delete(pawn.id);
  context.restore();
}

function drawThoughtCloud(x: number, y: number, now: number): void {
  const width = 54;
  const height = 30;
  const left = Math.max(4, Math.min(canvas.width - width - 4, x - width / 2));
  const top = Math.max(4, y - 62 + Math.sin(now / 300) * 1.5);
  context.save();
  drawCloud(left, top, width, height, x, y);
  for (let index = 0; index < 3; index += 1) {
    context.beginPath();
    context.arc(left + 16 + index * 11, top + 15 - Math.sin(now / 180 + index) * 2, 2.2, 0, Math.PI * 2);
    context.fillStyle = "rgba(121, 80, 57, .45)";
    context.fill();
  }
  context.restore();
}

function drawSpeechCloud(x: number, y: number, text: string, remaining: number): void {
  context.save();
  context.globalAlpha = Math.min(1, remaining / 600);
  context.font = "11px 'Segoe UI'";
  const lines = wrapSpeech(text, 150).slice(0, 4);
  if (lines.length === 4 && wrapSpeech(text, 150).length > 4) lines[3] = `${lines[3].replace(/[.,!?]?$/, "")}…`;
  const textWidth = Math.max(...lines.map((line) => context.measureText(line).width));
  const width = Math.max(72, Math.min(180, textWidth + 24));
  const height = lines.length * 14 + 18;
  const left = Math.max(4, Math.min(canvas.width - width - 4, x - width / 2));
  const top = Math.max(4, y - 43 - height);
  drawCloud(left, top, width, height, x, y);
  context.fillStyle = "#45372a";
  context.textAlign = "center";
  context.textBaseline = "middle";
  lines.forEach((line, index) => context.fillText(line, left + width / 2, top + 15 + index * 14, width - 16));
  context.restore();
}

function drawCloud(left: number, top: number, width: number, height: number, pawnX: number, pawnY: number): void {
  context.fillStyle = "rgba(248, 239, 217, .97)";
  context.strokeStyle = "rgba(111, 74, 47, .5)";
  context.lineWidth = 1;
  const tailX = Math.max(left + 15, Math.min(left + width - 15, pawnX));
  for (const [offset, radius] of [[0, 4], [7, 2.5]] as const) {
    context.beginPath();
    context.arc(tailX - offset * .4, top + height + 4 + offset, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
  for (const [circleX, circleY, radius] of [[left + 17, top + 5, 12], [left + width * .48, top + 2, 15], [left + width - 17, top + 7, 11]] as const) {
    context.beginPath();
    context.arc(circleX, circleY, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.beginPath();
  context.roundRect(left, top, width, height, 12);
  context.fill();
  context.stroke();
}

function wrapSpeech(text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

function drawWaitingIndicator(x: number, y: number): void {
  context.beginPath();
  context.arc(x + 15, y - 16, 8, 0, Math.PI * 2);
  context.fillStyle = "#f2e5c9";
  context.fill();
  context.strokeStyle = "rgba(82, 57, 31, .45)";
  context.lineWidth = 1;
  context.stroke();
  context.fillStyle = "#795039";
  context.font = "bold 11px Georgia";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("?", x + 15, y - 15);
}

function shortLabel(pawn: PawnView): string {
  if (pawn.introduced || pawn.note) return pawn.label;
  return pawn.descriptor.replace("Женщина в ", "").replace("Носатый стражник в ", "Стражник в ").replace("Бард в ", "");
}

function canvasPoint(event: MouseEvent): { x: number; y: number } {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: Math.floor((event.clientX - bounds.left) / bounds.width * state!.size),
    y: Math.floor((event.clientY - bounds.top) / bounds.height * state!.size),
  };
}

canvas.addEventListener("mousemove", (event) => {
  if (!state) return;
  hovered = canvasPoint(event);
  element("coordinate").textContent = `x ${String(hovered.x).padStart(2, "0")} · y ${String(hovered.y).padStart(2, "0")}`;
  canvas.style.cursor = state.pawns.some((pawn) => !pawn.isPlayer && pawn.x === hovered!.x && pawn.y === hovered!.y) ? "pointer" : "crosshair";
  draw();
});
canvas.addEventListener("mouseleave", () => {
  hovered = null;
  draw();
});
canvas.addEventListener("click", async (event) => {
  if (!state) return;
  const point = canvasPoint(event);
  if (!inside(point.x, point.y)) return;
  const npc = state.pawns.find((pawn) => !pawn.isPlayer && pawn.x === point.x && pawn.y === point.y);
  if (npc) {
    selectedPawnId = npc.id;
    renderInspect();
    draw();
    return;
  }
  try {
    await api("/api/move", { x: point.x, y: point.y, target: true });
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  }
});

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-volume]")) {
  button.addEventListener("click", () => {
    volume = button.dataset.volume as Volume;
    for (const other of document.querySelectorAll("[data-volume]")) other.classList.toggle("active", other === button);
    element("hearingBadge").textContent = `${volumeRadius[volume]} клетки`;
    draw();
  });
}

async function sendMessage(): Promise<void> {
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  input.style.height = "auto";
  element("charCount").textContent = "0 / 500";
  setTyping(false);
  try {
    await api("/api/chat", { text, volume });
  } catch (error) {
    input.value = text;
    showToast(error instanceof Error ? error.message : String(error));
  }
  input.focus();
}

element("sendButton").addEventListener("click", () => void sendMessage());
element("adminSend").addEventListener("click", () => void sendAdminCommand());
element("adminConfirmNo").addEventListener("click", () => void answerAdminConfirmation(false));
element("adminConfirmYes").addEventListener("click", () => void answerAdminConfirmation(true));
element("adminRegenerate").addEventListener("click", () => void regenerateAdminProposal());
copyLogsButton.addEventListener("click", () => void copyLogs());
for (const tab of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
  tab.addEventListener("click", () => {
    const targetId = tab.dataset.tab;
    if (!targetId) return;
    for (const other of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
      const active = other === tab;
      other.classList.toggle("active", active);
      other.setAttribute("aria-selected", String(active));
    }
    for (const pane of document.querySelectorAll<HTMLElement>(".tab-pane")) pane.hidden = pane.id !== targetId;
  });
}
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    void sendMessage();
  }
});
input.addEventListener("input", () => {
  element("charCount").textContent = `${input.value.length} / 500`;
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 110)}px`;
  if (!input.value) {
    setTyping(false);
    return;
  }
  setTyping(true);
  if (typingTimer) clearTimeout(typingTimer);
  typingTimer = setTimeout(() => setTyping(false), 2500);
});

adminInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    void sendAdminCommand();
  }
});

async function sendAdminCommand(): Promise<void> {
  const text = adminInput.value.trim();
  if (!text) return;
  pendingAdminRequest = text;
  adminInput.value = "";
  addAdminMessage("user", text);
  addAdminMessage("system", "Анализирую запрос и подбираю инструменты…");
  adminThinking.hidden = false;
  try {
    const result = await api<{ ok: boolean; message: string; requiresConfirmation?: boolean; confirmationId?: string; steps?: string[] }>("/api/admin", { text });
    for (const step of result.steps ?? []) addAdminMessage("system", `ИИ: ${step}`);
    addAdminMessage("system", result.requiresConfirmation ? "План готов. Ожидаю подтверждение операции." : "Проверяю результат операции…");
    addAdminMessage("ai", result.message);
    if (result.requiresConfirmation && result.confirmationId) {
      pendingConfirmationId = result.confirmationId;
      element("adminConfirmationText").textContent = result.message;
      adminConfirmation.hidden = false;
    } else showToast(result.message);
  } catch (error) {
    addAdminMessage("system", error instanceof Error ? error.message : String(error));
    showToast(error instanceof Error ? error.message : String(error));
  } finally {
    adminThinking.hidden = true;
  }
}

async function answerAdminConfirmation(accepted: boolean): Promise<void> {
  if (!pendingConfirmationId) return;
  const confirmationId = pendingConfirmationId;
  pendingConfirmationId = null;
  adminConfirmation.hidden = true;
  addAdminMessage("system", accepted ? "Выполняю подтверждённую операцию…" : "Отменяю операцию…");
  try {
    const result = await api<{ ok: boolean; message: string }>("/api/admin/confirm", { confirmationId, accepted });
    addAdminMessage("ai", result.message);
    showToast(result.message);
  } catch (error) { const message = error instanceof Error ? error.message : String(error); addAdminMessage("system", message); showToast(message); }
}

async function regenerateAdminProposal(): Promise<void> {
  const feedback = adminFeedback.value.trim();
  if (!feedback || !pendingAdminRequest) return;
  adminConfirmation.hidden = true;
  adminFeedback.value = "";
  adminInput.value = `Перегенерируй предыдущую операцию с учётом замечания: ${feedback}`;
  addAdminMessage("user", `Замечание к предложению: ${feedback}`);
  await sendAdminCommand();
}

function addAdminMessage(role: "user" | "ai" | "system", text: string): void {
  adminTranscript.push({ role, text });
  const labels = { user: "Вы", ai: "AI-администратор", system: "Система" };
  adminHistory.innerHTML = adminTranscript.map((entry) => `<article class="admin-message ${entry.role}"><span>${labels[entry.role]}</span><p>${escapeHtml(entry.text)}</p></article>`).join("");
  adminHistory.scrollTop = adminHistory.scrollHeight;
}

async function copyLogs(): Promise<void> {
  if (!state) return;
  const text = state.logs.map((entry) => {
    const time = new Date(entry.createdAt).toLocaleString("ru-RU");
    return `[${time}] ${entry.kind}: ${entry.text}`;
  }).join("\n");
  try {
    await navigator.clipboard.writeText(text || "Логи текущей сессии пусты.");
    showToast("Логи скопированы");
  } catch {
    showToast("Не удалось скопировать логи");
  }
}

document.addEventListener("keydown", (event) => {
  if (!state || event.ctrlKey || event.metaKey || event.altKey || document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) return;
  const directions: Record<string, [number, number]> = {
    ArrowUp: [0, -1], w: [0, -1], ц: [0, -1],
    ArrowDown: [0, 1], s: [0, 1], ы: [0, 1],
    ArrowLeft: [-1, 0], a: [-1, 0], ф: [-1, 0],
    ArrowRight: [1, 0], d: [1, 0], в: [1, 0],
  };
  const direction = directions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (!direction) return;
  event.preventDefault();
  void api("/api/move", { dx: direction[0], dy: direction[1] }).catch((error: unknown) => showToast(error instanceof Error ? error.message : String(error)));
});

function setTyping(typing: boolean): void {
  if (typingTimer) clearTimeout(typingTimer);
  void api("/api/typing", { typing }).catch(() => undefined);
}

function setConnection(connected: boolean): void {
  element("connectionText").textContent = connected ? "Мир на связи" : "Переподключение к миру…";
  element("connectionDot").classList.toggle("offline", !connected);
}

async function api<T = { ok: boolean }>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Ошибка ${response.status}`);
  return data;
}

function stageLabel(stage: PawnView["relationshipStage"]): string {
  const labels: Record<string, string> = {
    stranger: "Незнакомец",
    acquaintance: "Знакомый",
    friend: "Друг",
    romantic: "Романтический интерес",
    partner: "Партнёр",
  };
  return stage ? labels[stage] : "Незнакомец";
}

function relationLabel(value: number): string {
  if (value >= 30) return "Доверяет";
  if (value >= 8) return "Симпатизирует";
  if (value <= -30) return "Враждебен";
  if (value <= -8) return "Недоволен";
  return "Нейтрален";
}

function showToast(text: string): void {
  const toast = element("toast");
  toast.textContent = text;
  toast.classList.add("visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

function inside(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < 16 && y < 16;
}

function animate(now: number): void {
  updatePawnLayerPositions(now);
  draw(now);
  requestAnimationFrame(animate);
}

void initialState();
connect();
requestAnimationFrame(animate);
