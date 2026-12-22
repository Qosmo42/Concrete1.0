/**
 * Unified 3-Mode Antigravity Read-Only Telemetry Collector
 * Supports:
 *   1. Orchestrator (Planner <-> Executor dual-model detection in transcript.jsonl)
 *   2. Subagents (invoke_subagent / send_message + child transcript tailing)
 *   3. Swarm (.system_generated/swarm/members.json + board.jsonl + member transcripts)
 *   4. Multi-Session aggregation (optional floor combining top active conversations)
 */
import fs from 'node:fs';
import path from 'node:path';
import { discoverAppDataDirs, listRecentConversations, swarmDirFor, transcriptPathFor } from './discovery.mjs';
import { JsonlTailer } from './tailer.mjs';

const EXECUTOR_MODEL_RE = /\b(hydrogen|flash|haiku|o4-mini|gpt-4o-mini)\b|flash[-_]/i;
const PLANNER_MODEL_RE = /\b(neon|carbon|pro|ultra|opus)\b/i;
const QUOTA_RE = /RESOURCE_EXHAUSTED|quota|\b429\b|exhausted your capacity|rate.?limit/i;
const UUID_FIND_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const ACTIVE_WINDOW_MS = 10_000;
const FINAL_REPLY_SETTLE_MS = 2_500;
const RELAY_DWELL_MS = 4_000;
const RELAY_THINKING_HOLD_MS = 7_500;
const RELAY_HANDOFF_VISIBLE_MS = 6_000;

function pickRelayRoleForActivity(activityKind = '', workState = 'working') {
  if (workState === 'error' || workState === 'asking_boss') return 'pair_executor';
  switch (activityKind) {
    case 'researching': return 'researcher';
    case 'designing': return 'designer';
    case 'coding':
    case 'ops': return 'dev_worker';
    case 'testing':
    case 'qa': return 'qa_tester';
    case 'planning': return 'pm_monitor';
    default: return 'pair_executor';
  }
}

const RELAY_HANDOFF_META = {
  pair_executor: { icon: '📋', label: '阶段收口，交经理统筹' },
  researcher:    { icon: '🔍', label: '请资料员查证源码' },
  designer:      { icon: '🎨', label: '请设计师打磨视觉' },
  dev_worker:    { icon: '💻', label: '交给全栈开发落地' },
  qa_tester:     { icon: '🚩', label: '交给测试员验收把关' },
  pm_monitor:    { icon: '📋', label: '请进度管家更新看板' },
};

export function classifyRole(typeName = '', roleText = '', name = '') {
  const tn = String(typeName || '').toLowerCase().trim();
  // Always honor explicit Antigravity subagent typeName FIRST so roles like "Tech Lead Sprite Artist" stay designer!
  if (tn === 'image-generator') return 'designer';
  if (tn === 'browser') return 'qa_tester';
  if (tn === 'research') return 'researcher';

  const hay = `${tn} ${roleText} ${name}`.toLowerCase();
  if (/narrator|monitor|scrum/.test(hay)) return 'pm_monitor';
  if (/image-generator|design|artist|sprite|pixel|ui|ux|visual|figma/.test(hay)) return 'designer';
  if (/browser|qa|test|verify|playwright|ego/.test(hay)) return 'qa_tester';
  if (/research|explore|search|audit|doc|architect|analy/.test(hay)) return 'researcher';
  if (/executor|pair/.test(hay)) return 'tech_lead';
  if (/coordinator|manager|lead|orchestrator/.test(hay)) return 'pair_executor';
  return 'dev_worker';
}

function cleanTaskSnippet(raw, maxLen = 18) {
  if (!raw) return '';
  let s = String(raw)
    .replace(/^["']|["']$/g, '')
    .replace(/[A-Za-z]:\\[^\s"'`]+/g, (m) => path.basename(m))
    .replace(/\/[\w./-]+\/([\w.-]+)/g, '$1')
    .replace(/[#*`>\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(s);
  if (chars.length > maxLen) s = `${chars.slice(0, maxLen - 1).join('')}…`;
  return s;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|ico|bmp|psd|fig|avif)$/i;
const DESIGN_FILE_RE = /\.(css|scss|sass|less|styl|html|svg|jsx|tsx|vue|svelte)$|(^|[\\/._-])(style|styles|theme|themes|ui|ux|design|layout|canvas|render|renderer|sprite|sprites|prop|props|furniture|mannequin|window|icon|icons|logo|palette|animation|visual)([\\/._-]|$)/i;
const PLAN_FILE_RE = /\.(md|mdx|txt)$|(^|[\\/._-])(plan|todo|roadmap|spec|readme|changelog|prd|checklist|milestone|kanban)([\\/._-]|$)/i;
const DESIGN_CMD_RE = /\b(generate_image|extract-sprites|build-window-moods|build-[a-z0-9_-]*mannequin|figma|canva|nano.?banana|nb3|storybook|tailwindcss|remotion|ffmpeg)\b/i;
const QA_CMD_RE = /\b(test|tests|jest|vitest|pytest|mocha|cypress|playwright|verify|verification|lint|eslint|tsc|typecheck|check|audit|coverage|benchmark|e2e)\b|ego-browser/i;
const PM_TOOL_RE = /(update_steps|update_focus|schedule|run_workflow|notion|linear|jira|gmail|calendar|gdocs|gsheets|gdrive|slack|feishu|lark|zapier|n8n)/i;
const DEV_TOOL_RE = /(manage_task|github|gitlab|supabase|postgres|mysql|sqlite|prisma|vercel|cloudflare|stripe|docker|k8s|kubectl|aws|gcp|terraform|sql)/i;
const RESEARCH_TOOL_RE = /(context7|literature|arxiv|scholar|pubmed|wiki|search_web|web_search)/i;
const QA_TOOL_RE = /(chrome.?devtools|puppeteer|playwright|browser|click|navigate|screenshot|lighthouse)/i;

export function classifyToolActivity(toolName = '', args = {}, privacy = false) {
  const n = toolName.toLowerCase();
  const targetPath = String(args.Path || args.path || '').replace(/^"|"$/g, '');
  const safeFile = (p) => {
    if (!p || privacy) return '';
    const cleaned = String(p).replace(/^"|"$/g, '');
    const base = path.basename(cleaned);
    return base ? ` ${base.slice(0, 18)}` : '';
  };

  if (/edit_file|write_file|replace|patch/.test(n)) {
    if (targetPath && DESIGN_FILE_RE.test(targetPath)) {
      return {
        activityKind: 'designing',
        icon: '🎨',
        label: privacy ? '界面/视觉设计中' : `设计${safeFile(targetPath) || '界面'}`,
        targetFile: privacy ? null : targetPath,
      };
    }
    if (targetPath && PLAN_FILE_RE.test(targetPath)) {
      return {
        activityKind: 'planning',
        icon: '📋',
        label: privacy ? '撰写方案文档' : `写文档${safeFile(targetPath)}`,
        targetFile: privacy ? null : targetPath,
      };
    }
    return {
      activityKind: 'coding',
      icon: '</>',
      label: privacy ? '编写代码中' : `改${safeFile(targetPath) || '代码'}`,
      targetFile: privacy ? null : (targetPath || null),
    };
  }
  if (RESEARCH_TOOL_RE.test(n)) {
    const q = !privacy && (args.query || args.Query) ? cleanTaskSnippet(args.query || args.Query, 14) : '';
    return {
      activityKind: 'researching',
      icon: '🔍',
      label: q ? `搜 ${q}` : '检索资料中',
      targetFile: null,
    };
  }
  if (/read_file|view_file|grep|find|list/.test(n)) {
    if (targetPath && IMAGE_EXT_RE.test(targetPath)) {
      return {
        activityKind: 'designing',
        icon: '🎨',
        label: privacy ? '审阅视觉稿' : `审图${safeFile(targetPath)}`,
        targetFile: privacy ? null : targetPath,
      };
    }
    return {
      activityKind: 'researching',
      icon: '🔍',
      label: privacy ? '翻阅资料中' : `查${safeFile(targetPath) || '资料'}`,
      targetFile: privacy ? null : (targetPath || null),
    };
  }
  if (/run_command|terminal|bash|exec/.test(n)) {
    const sum = !privacy && args.toolSummary ? cleanTaskSnippet(args.toolSummary, 20) : '';
    const cmdText = `${args.toolSummary || ''} ${args.CommandLine || args.command || ''}`;
    if (QA_CMD_RE.test(cmdText)) {
      return {
        activityKind: 'testing',
        icon: '🚩',
        label: sum || '执行自动化测试',
        targetFile: null,
      };
    }
    if (DESIGN_CMD_RE.test(cmdText)) {
      return {
        activityKind: 'designing',
        icon: '🎨',
        label: sum || '处理视觉资产',
        targetFile: null,
      };
    }
    return {
      activityKind: 'ops',
      icon: '⚙️',
      label: sum || '执行构建/命令',
      targetFile: null,
    };
  }
  if (QA_TOOL_RE.test(n)) {
    return { activityKind: 'qa', icon: '🚩', label: '浏览器验收中', targetFile: null };
  }
  if (/generate_image|image|figma|canva|dribbble|sketch|blender/.test(n)) {
    return { activityKind: 'designing', icon: '🎨', label: '绘制视觉稿', targetFile: null };
  }
  if (/invoke_subagent|swarm/.test(n)) {
    return { activityKind: 'delegating', icon: '📋', label: '派发任务单', targetFile: null };
  }
  if (/send_message/.test(n)) {
    return { activityKind: 'messaging', icon: '✈️', label: '沟通同步中', targetFile: null };
  }
  if (/ask_question/.test(n)) {
    return { activityKind: 'asking_boss', icon: '🙋', label: '请老板拍板!', targetFile: null };
  }
  if (PM_TOOL_RE.test(n)) {
    const pmLabel = /update_steps/.test(n)
      ? '更新任务清单'
      : /update_focus/.test(n)
        ? (privacy ? '同步进度焦点' : cleanTaskSnippet(args.focus || '同步进度焦点', 18))
        : /schedule/.test(n)
          ? '配置定时排程'
          : /run_workflow/.test(n)
            ? (privacy ? '编排自动化流' : cleanTaskSnippet(args.Description || '编排自动化流', 18))
            : `协同 ${(toolName || 'PM').slice(0, 14)}`;
    return { activityKind: 'planning', icon: '📋', label: pmLabel, targetFile: null };
  }
  if (DEV_TOOL_RE.test(n)) {
    const devLabel = /manage_task/.test(n)
      ? '调度后台进程'
      : `开发 ${(toolName || 'Tool').slice(0, 14)}`;
    return { activityKind: 'ops', icon: '⚙️', label: devLabel, targetFile: null };
  }
  return { activityKind: 'working', icon: '💻', label: privacy ? '处理任务中' : (toolName || '处理中').slice(0, 16), targetFile: null };
}

function parseTranscriptCore(records, mtimeMs, privacy, fullTotals = null) {
  let model = '';
  const distinctModels = new Set();
  const modelTimeline = [];
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let lastThinking = '';
  let lastTool = null;
  let lastTurnTools = [];
  let lastStep = null;
  let hasError = false;
  let isQuota = false;
  let lastActivityTs = mtimeMs || 0;
  let lastUserSummary = '';

  const subagentSpawns = [];
  const pendingSpawns = [];
  const messagesSent = [];

  for (const rec of records) {
    lastStep = rec;
    const ts = rec.created_at ? Date.parse(rec.created_at) : mtimeMs;
    if (ts && ts > lastActivityTs) lastActivityTs = ts;

    if (rec.type === 'USER_INPUT' && typeof rec.content === 'string') {
      const m = rec.content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
      const raw = (m ? m[1] : rec.content).trim().replace(/\s+/g, ' ');
      if (raw && !raw.startsWith('[Message]')) {
        lastUserSummary = raw.slice(0, 48);
      }
    }

    if (rec.type === 'PLANNER_RESPONSE') {
      if (rec.model) {
        model = rec.model;
        distinctModels.add(rec.model);
        modelTimeline.push({ model: rec.model, ts, step: rec.step_index });
      }
      inputTokens += Number(rec.input_tokens || 0);
      cacheReadTokens += Number(rec.cache_read_tokens || 0);
      outputTokens += Number(rec.output_tokens || 0);
      if (rec.thinking && !privacy) {
        const firstLine = String(rec.thinking).trim().split('\n')[0].slice(0, 80);
        if (firstLine) lastThinking = firstLine;
      }
      if (Array.isArray(rec.tool_calls) && rec.tool_calls.length > 0) {
        lastTurnTools = [];
        for (const tc of rec.tool_calls) {
          const tEntry = { name: tc.name, args: tc.args || {}, ts, step: rec.step_index };
          lastTool = tEntry;
          lastTurnTools.push(tEntry);
          if (tc.name === 'invoke_subagent') {
            pendingSpawns.push({
              typeName: String(tc.args?.TypeName || '').replace(/^"|"$/g, ''),
              role: String(tc.args?.Role || '').replace(/^"|"$/g, ''),
              promptSummary: privacy ? '派发新任务!' : cleanTaskSnippet(tc.args?.Prompt || tc.args?.Role || '', 18),
              model: String(tc.args?.Model || '').replace(/^"|"$/g, ''),
              ts,
              step: rec.step_index,
            });
          } else if (tc.name === 'send_message') {
            messagesSent.push({
              recipient: String(tc.args?.Recipient || '').replace(/^"|"$/g, ''),
              summary: privacy ? '沟通任务细节' : cleanTaskSnippet(tc.args?.Message || '', 18),
              ts,
            });
          }
        }
      } else {
        // Turn without tool calls clears previous turn's pending tools
        lastTurnTools = [];
      }
    }

    if (rec.type === 'GENERIC' && typeof rec.content === 'string') {
      // Strictly match Antigravity's real invoke_subagent creation payload so reading source/docs with "conversationId" never fabricates fake subagents!
      if (rec.content.includes('Created the following subagent')) {
        const idMatch = rec.content.match(/"conversationId"\s*:\s*"([^"]+)"/) || rec.content.match(UUID_FIND_RE);
        if (idMatch) {
          const cid = idMatch[1] || idMatch[0];
          const sp = pendingSpawns.shift() || { typeName: 'subagent', role: 'Subagent', model: '', ts };
          subagentSpawns.push({ ...sp, conversationId: cid });
        }
      }
      if (QUOTA_RE.test(rec.content)) isQuota = true;
    }

    if (rec.type === 'ERROR_MESSAGE') {
      hasError = true;
      if (QUOTA_RE.test(String(rec.content || ''))) isQuota = true;
    }
  }

  // Pre-classify tools from the latest active turn once per file revision!
  const turnActivitiesByKind = {};
  let primaryTurnActivity = null;
  let pendingAskQuestion = false;
  if (lastTurnTools.length > 0 && lastStep?.type !== 'USER_INPUT') {
    for (const tc of lastTurnTools) {
      if (tc.name === 'ask_question' && lastStep?.type === 'PLANNER_RESPONSE') {
        pendingAskQuestion = true;
      }
      const act = classifyToolActivity(tc.name, tc.args, privacy);
      turnActivitiesByKind[act.activityKind] = act;
      if (!primaryTurnActivity || !/update_focus|update_steps/i.test(tc.name)) {
        primaryTurnActivity = act;
      }
    }
  }
  const lastToolActivity = (lastTool && lastStep?.type !== 'USER_INPUT')
    ? classifyToolActivity(lastTool.name, lastTool.args, privacy)
    : null;

  const modelsArr = [...distinctModels];
  const hasPlanner = modelsArr.some((m) => PLANNER_MODEL_RE.test(m));
  const hasExecutor = modelsArr.some((m) => EXECUTOR_MODEL_RE.test(m));
  const isOrchestrator = hasPlanner && hasExecutor;
  const activeIsExecutor = isOrchestrator && EXECUTOR_MODEL_RE.test(model);

  return {
    model,
    distinctModels: modelsArr,
    isOrchestrator,
    activeIsExecutor,
    modelTimeline: modelTimeline.slice(-8),
    tokens: fullTotals
      ? { input: fullTotals.input, cacheRead: fullTotals.cacheRead, output: fullTotals.output }
      : { input: inputTokens, cacheRead: cacheReadTokens, output: outputTokens },
    lastThinking: privacy ? '' : lastThinking,
    lastUserSummary: privacy ? '活跃研发会话' : lastUserSummary,
    lastTool,
    pendingAskQuestion,
    lastStepType: lastStep?.type || null,
    lastStepStatus: lastStep?.status || null,
    lastStepHasTools: Boolean(Array.isArray(lastStep?.tool_calls) && lastStep.tool_calls.length > 0),
    lastActivityTs,
    hasError,
    isQuota,
    subagentSpawns,
    messagesSent: messagesSent.slice(-8),
    stepsCount: fullTotals && fullTotals.stepsCount > 0 ? fullTotals.stepsCount : records.length,
    turnActivitiesByKind,
    primaryTurnActivity,
    lastToolActivity,
  };
}

function finalizeTranscriptSummary(core, nowMs) {
  const ageMs = Math.max(0, nowMs - core.lastActivityTs);
  let workState = 'idle_roam';
  let activity = { activityKind: 'idle', icon: '☕', label: '茶水间摸鱼中', targetFile: null };

  const lastIsFinalReply =
    core.lastStepType === 'PLANNER_RESPONSE' &&
    core.lastStepStatus === 'DONE' &&
    !core.lastStepHasTools;

  const lastIsRunning =
    (core.lastStepStatus === 'RUNNING' && ageMs < 180_000) ||
    (core.lastStepType === 'USER_INPUT' && ageMs < 90_000) ||
    (core.lastStepType === 'GENERIC' && ageMs < 60_000) ||
    (core.lastStepType === 'PLANNER_RESPONSE' && core.lastStepHasTools && ageMs < 120_000);

  let activeActivitiesByKind = {};
  if (core.lastStepType === 'ERROR_MESSAGE' && ageMs < 60_000) {
    workState = 'error';
    activity = { activityKind: 'error', icon: core.isQuota ? '⚡' : '💥', label: core.isQuota ? '额度充能中' : '遇到报错冒烟!', targetFile: null };
  } else if (core.pendingAskQuestion && ageMs < 300_000) {
    workState = 'asking_boss';
    activity = { activityKind: 'asking_boss', icon: '🙋', label: '等老板拍板!', targetFile: null };
    activeActivitiesByKind = { asking_boss: activity };
  } else if (lastIsFinalReply && ageMs >= FINAL_REPLY_SETTLE_MS) {
    // Turn finished: release workstation promptly so 0 active agents = 0 employees sitting at desks!
    workState = 'idle_roam';
    activity = { activityKind: 'idle', icon: '☕', label: '茶水间摸鱼中', targetFile: null };
  } else if (lastIsRunning || ageMs < ACTIVE_WINDOW_MS) {
    workState = 'working';
    if (core.primaryTurnActivity) {
      activity = core.primaryTurnActivity;
      activeActivitiesByKind = core.turnActivitiesByKind;
    } else if (core.lastToolActivity) {
      activity = core.lastToolActivity;
      activeActivitiesByKind = { [activity.activityKind]: activity };
    } else {
      activity = { activityKind: 'thinking', icon: '⚙️', label: '思考方案中', targetFile: null };
    }
  }

  return {
    model: core.model,
    distinctModels: core.distinctModels,
    isOrchestrator: core.isOrchestrator,
    activeIsExecutor: core.activeIsExecutor,
    modelTimeline: core.modelTimeline,
    tokens: core.tokens,
    lastThinking: core.lastThinking,
    lastUserSummary: core.lastUserSummary,
    lastTool: core.lastTool,
    workState,
    activity,
    activeActivitiesByKind,
    ageMs,
    lastActivityTs: core.lastActivityTs,
    hasError: core.hasError,
    isQuota: core.isQuota,
    subagentSpawns: core.subagentSpawns,
    messagesSent: core.messagesSent,
    stepsCount: core.stepsCount,
  };
}

export class OfficeCollector {
  constructor(options = {}) {
    this.tailer = new JsonlTailer();
    this.explicitAppData = options.appDataDir || null;
    this.summaryCache = new Map(); // `${filePath}|${privacy?1:0}` -> { offset, mtimeMs, core }
    this.relayState = new Map(); // convId -> { role, sinceTs, lastToolTs, lastHandoff }
  }

  readSummary(filePath, nowMs, privacy) {
    if (!filePath) {
      return finalizeTranscriptSummary(parseTranscriptCore([], 0, privacy), nowMs);
    }
    const read = this.tailer.read(filePath);
    const key = `${filePath}|${privacy ? 1 : 0}`;
    const cached = this.summaryCache.get(key);
    let core;
    if (cached && cached.offset === read.offset && cached.mtimeMs === read.mtimeMs) {
      core = cached.core;
    } else {
      core = parseTranscriptCore(read.records, read.mtimeMs, privacy, read.totals);
      this.summaryCache.set(key, { offset: read.offset, mtimeMs: read.mtimeMs, core });
      if (this.summaryCache.size > 64) {
        this.summaryCache.delete(this.summaryCache.keys().next().value);
      }
    }
    return finalizeTranscriptSummary(core, nowMs);
  }

  getAppDataDirs() {
    return discoverAppDataDirs(this.explicitAppData);
  }

  listSessions(limit = 20) {
    const dirs = this.getAppDataDirs();
    const convs = listRecentConversations(dirs, limit);
    const now = Date.now();
    return convs.map((c) => {
      const sum = this.readSummary(c.transcriptPath, now, false);
      return {
        id: c.convId,
        product: c.product,
        title: sum.lastUserSummary || c.convId.slice(0, 8),
        hasSwarm: c.hasSwarm,
        isOrchestrator: sum.isOrchestrator,
        subagentCount: sum.subagentSpawns.length,
        workState: sum.workState,
        mtimeMs: c.mtimeMs,
      };
    });
  }

  collect({
    conversationId = null,
    preferredConvId = null,
    preferredConvAt = 0,
    strictConv = false,
    mode = 'resident',
    privacy = false,
    multiSession = false,
  } = {}) {
    const now = Date.now();
    const dirs = this.getAppDataDirs();
    const recent = listRecentConversations(dirs, 24);

    const resolveConvById = (cid) => {
      if (!cid) return null;
      const inRecent = recent.find((c) => c.convId === cid);
      if (inRecent) return inRecent;
      for (const d of dirs) {
        const tp = transcriptPathFor(d, cid);
        if (fs.existsSync(tp)) {
          let mtimeMs = now;
          try { mtimeMs = fs.statSync(tp).mtimeMs; } catch {}
          return {
            convId: cid,
            appData: d,
            product: path.basename(d),
            transcriptPath: tp,
            mtimeMs,
            hasSwarm: fs.existsSync(path.join(swarmDirFor(d, cid), 'members.json')),
          };
        }
      }
      return null;
    };

    let primary = null;
    if (conversationId) {
      primary = resolveConvById(conversationId);
    } else if (preferredConvId) {
      const latest = recent[0] || null;
      const latestIsNewerThanSwitch = Boolean(
        latest &&
        latest.convId !== preferredConvId &&
        latest.mtimeMs > (preferredConvAt || 0)
      );
      if (!latestIsNewerThanSwitch) {
        primary = resolveConvById(preferredConvId);
      }
    }
    if (!primary && !strictConv && recent.length > 0) {
      primary = recent[0];
    }

    const actors = [];
    const interactions = [];
    const activeModes = { orchestrator: false, subagents: false, swarm: false, multiSession: false };
    let totalTokens = { input: 0, cacheRead: 0, output: 0 };
    let headline = '新会话待命中...';

    if (!primary) {
      // Fresh / empty conversation (e.g. "+ New Conversation" before first message):
      // Keep Token & Cache cleanly at 0 while rendering an idle standby studio!
      actors.push({
        id: 'pair_executor',
        conversationId: conversationId || null,
        role: 'pair_executor',
        name: '研发经理',
        badge: '待命中',
        model: 'Standby',
        workState: 'idle_roam',
        activity: { activityKind: 'sofa', icon: '🛋️', label: '等待老板下达新任务', targetFile: null },
        thinking: '',
        tokens: { input: 0, cacheRead: 0, output: 0 },
        stepsCount: 0,
        isRealAgent: true,
      });
      const standbyStaff = [
        { role: 'tech_lead',  name: '执行助手', activity: { activityKind: 'espresso', icon: '☕', label: '吧台冲意式手冲', targetFile: null } },
        { role: 'researcher', name: '资料员',   activity: { activityKind: 'bookshelf', icon: '📖', label: '书架捧书翻页', targetFile: null } },
        { role: 'qa_tester',  name: '测试员',   activity: { activityKind: 'cat_watch', icon: '🐱', label: '机房伸手撸胖橘猫', targetFile: null } },
        { role: 'designer',   name: '设计师',   activity: { activityKind: 'listen_music', icon: '🎵', label: '黑胶角戴耳机听歌', targetFile: null } },
        { role: 'dev_worker', name: '全栈开发', activity: { activityKind: 'espresso', icon: '☕', label: '吧台端咖啡啜饮', targetFile: null } },
        { role: 'pm_monitor', name: '进度管家', activity: { activityKind: 'sofa', icon: '🧋', label: '沙发靠抱枕摸鱼', targetFile: null } },
      ];
      for (const s of standbyStaff) {
        actors.push({
          id: `resident_${s.role}`,
          conversationId: conversationId || null,
          role: s.role,
          name: s.name,
          badge: '常驻待命',
          model: 'Standby',
          workState: 'idle_roam',
          activity: s.activity,
          thinking: '',
          tokens: { input: 0, cacheRead: 0, output: 0 },
          stepsCount: 0,
          isRealAgent: false,
        });
      }
      return {
        ts: now,
        source: 'live',
        conversationId: conversationId || null,
        headline,
        activeModes,
        tokens: totalTokens,
        actors,
        interactions,
      };
    }

    const mainSum = this.readSummary(primary.transcriptPath, now, privacy);
    totalTokens.input += mainSum.tokens.input;
    totalTokens.cacheRead += mainSum.tokens.cacheRead;
    totalTokens.output += mainSum.tokens.output;
    headline = mainSum.lastUserSummary || `会话 ${primary.convId.slice(0, 8)}`;

    // 1. Main Agent / Orchestrator Planner (Black Suit sitting at glass-room executive desk, slacks on sofa!)
    // Strict 1:1 active worker count: in Orchestrator dual-model mode, only the currently executing model stays at its workstation!
    const mainIsActive = mainSum.workState === 'working' || mainSum.workState === 'error' || mainSum.workState === 'asking_boss';
    const plannerWorking = mainIsActive && !(mainSum.isOrchestrator && mainSum.activeIsExecutor);
    const executorWorking = mainIsActive && mainSum.isOrchestrator && mainSum.activeIsExecutor;

    actors.push({
      id: 'pair_executor',
      conversationId: primary.convId,
      role: 'pair_executor',
      name: '研发经理',
      badge: mainSum.isOrchestrator ? 'Orchestrator' : '主控大脑',
      model: mainSum.model || 'Gemini',
      workState: plannerWorking ? mainSum.workState : 'idle_roam',
      activity: plannerWorking
        ? mainSum.activity
        : { activityKind: 'sofa', icon: '🛋️', label: '暖橙沙发放松中', targetFile: null },
      thinking: plannerWorking ? mainSum.lastThinking : '',
      tokens: mainSum.tokens,
      stepsCount: mainSum.stepsCount,
      isRealAgent: true,
    });

    // 2. Orchestrator Fast Executor (Mustard Vest at glass-room whiteboard, brews coffee at espresso bar!)
    if (mainSum.isOrchestrator) {
      activeModes.orchestrator = true;
      actors.push({
        id: 'tech_lead',
        conversationId: primary.convId,
        role: 'tech_lead',
        name: '执行助手',
        badge: '双模型加速',
        model: mainSum.distinctModels.find((m) => EXECUTOR_MODEL_RE.test(m)) || 'Executor',
        workState: executorWorking ? mainSum.workState : 'idle_roam',
        activity: executorWorking
          ? { ...mainSum.activity, icon: '⚡', label: `2x ${mainSum.activity.label}` }
          : { activityKind: 'espresso', icon: '☕', label: '吧台冲意式手冲', targetFile: null },
        thinking: executorWorking ? mainSum.lastThinking : '',
        tokens: mainSum.tokens,
        stepsCount: mainSum.stepsCount,
        isRealAgent: true,
      });

      // Check recent handoff in modelTimeline
      const tl = mainSum.modelTimeline;
      if (tl.length >= 2) {
        const prev = tl[tl.length - 2];
        const curr = tl[tl.length - 1];
        if (now - curr.ts < 20_000 && EXECUTOR_MODEL_RE.test(prev.model) !== EXECUTOR_MODEL_RE.test(curr.model)) {
          const toExec = EXECUTOR_MODEL_RE.test(curr.model);
          interactions.push({
            id: `handoff-${curr.step}`,
            type: toExec ? 'handoff' : 'escalate',
            from: toExec ? 'pair_executor' : 'tech_lead',
            to: toExec ? 'tech_lead' : 'pair_executor',
            icon: toExec ? '📋' : '❗',
            label: toExec ? '移交执行蓝图' : '遇阻请经理拍板',
            ts: curr.ts,
          });
        }
      }
    }

    // 3. Regular Subagents spawned from primary conversation (keep all active + newest idle per role, max 6)
    const seenConvIds = new Set([primary.convId]);
    const subagentByConv = new Map();
    const rawSubagents = [];
    const candidateSpawns = [...mainSum.subagentSpawns];
    const knownSpawnIds = new Set(candidateSpawns.map((s) => s.conversationId).filter(Boolean));
    // Also recover older subagents (>160 steps ago) if Main just woke them via send_message!
    for (const msg of mainSum.messagesSent) {
      const mId = msg.recipient && UUID_FIND_RE.test(msg.recipient) ? msg.recipient.match(UUID_FIND_RE)[0] : '';
      if (!mId || mId === primary.convId || knownSpawnIds.has(mId)) continue;
      if (fs.existsSync(transcriptPathFor(primary.appData, mId))) {
        knownSpawnIds.add(mId);
        candidateSpawns.push({ typeName: 'subagent', role: 'Subagent', promptSummary: msg.summary || '', model: '', ts: msg.ts, conversationId: mId });
      }
    }
    for (const sp of candidateSpawns) {
      if (!sp.conversationId || seenConvIds.has(sp.conversationId)) continue;
      seenConvIds.add(sp.conversationId);
      activeModes.subagents = true;
      const childPath = transcriptPathFor(primary.appData, sp.conversationId);
      const childSum = this.readSummary(childPath, now, privacy);
      totalTokens.input += childSum.tokens.input;
      totalTokens.cacheRead += childSum.tokens.cacheRead;
      totalTokens.output += childSum.tokens.output;

      const justSpawned = childSum.stepsCount === 0 && sp.ts && (now - sp.ts < 12_000);
      const effectiveWorkState = justSpawned ? 'working' : childSum.workState;
      const effectiveActivity = justSpawned
        ? { activityKind: 'working', icon: '🚀', label: '启动子任务中', targetFile: null }
        : childSum.activity;

      const role = classifyRole(sp.typeName, sp.role, sp.typeName);
      const actorId = `sub_${sp.conversationId.slice(0, 8)}`;
      const roleDefaults = {
        pair_executor: '研发经理',
        tech_lead: '执行助手',
        researcher: '资料员',
        qa_tester: '测试员',
        designer: '设计师',
        pm_monitor: '进度管家',
        dev_worker: '全栈开发',
      };
      const cleanName = () => roleDefaults[role] || role;
      rawSubagents.push({
        sp,
        lastActivityTs: childSum.lastActivityTs || sp.ts || 0,
        actor: {
          id: actorId,
          conversationId: sp.conversationId,
          role,
          name: cleanName(sp.role || sp.typeName),
          badge: sp.typeName || 'subagent',
          model: childSum.model || sp.model || 'inherit',
          workState: effectiveWorkState,
          activity: effectiveActivity,
          thinking: childSum.lastThinking,
          tokens: childSum.tokens,
          stepsCount: childSum.stepsCount,
          isRealAgent: true,
        },
      });
    }
    rawSubagents.sort((a, b) => {
      const aAct = (a.actor.workState === 'working' || a.actor.workState === 'error' || a.actor.workState === 'asking_boss') ? 1 : 0;
      const bAct = (b.actor.workState === 'working' || b.actor.workState === 'error' || b.actor.workState === 'asking_boss') ? 1 : 0;
      if (aAct !== bAct) return bAct - aAct;
      return b.lastActivityTs - a.lastActivityTs;
    });
    const rolesOccupied = new Set(actors.map((a) => a.role));
    let keptSubs = 0;
    for (const item of rawSubagents) {
      const isBusy = item.actor.workState === 'working' || item.actor.workState === 'error' || item.actor.workState === 'asking_boss';
      if (!isBusy) {
        if (rolesOccupied.has(item.actor.role) || keptSubs >= 5) continue;
      }
      if (keptSubs >= 6) break;
      rolesOccupied.add(item.actor.role);
      keptSubs++;
      actors.push(item.actor);
      subagentByConv.set(item.sp.conversationId, item.actor.id);
    }

    // Map invoke_subagent spawns -> real task prompt delegation bubble!
    for (const sp of mainSum.subagentSpawns) {
      const targetId = subagentByConv.get(sp.conversationId);
      if (targetId && sp.ts && now - sp.ts < 30_000) {
        interactions.push({
          id: `spawn-${sp.ts}-${targetId}`,
          type: 'message',
          from: 'pair_executor',
          to: targetId,
          icon: '📋',
          label: privacy ? '派发新任务!' : (sp.promptSummary || cleanTaskSnippet(sp.role || sp.typeName, 16) || '派发子任务'),
          ts: sp.ts,
        });
      }
    }

    // Map send_message -> paper airplane
    for (const msg of mainSum.messagesSent) {
      const targetId = subagentByConv.get(msg.recipient);
      if (targetId && now - msg.ts < 25_000) {
        interactions.push({
          id: `msg-${msg.ts}-${targetId}`,
          type: 'message',
          from: 'pair_executor',
          to: targetId,
          icon: '✈️',
          label: msg.summary || '派发补充需求',
          ts: msg.ts,
        });
      }
    }

    // 4. Native Swarm (.system_generated/swarm/members.json + board.jsonl)
    const sDir = swarmDirFor(primary.appData, primary.convId);
    const membersPath = path.join(sDir, 'members.json');
    if (fs.existsSync(membersPath)) {
      try {
        const roster = JSON.parse(fs.readFileSync(membersPath, 'utf8'));
        const members = roster?.members || {};
        const nameToActorId = new Map([['coordinator', 'pair_executor']]);

        for (const [mName, m] of Object.entries(members)) {
          if (!m || m.killed) continue;
          if (m.conversation_id === primary.convId || m.role === 'coordinator') {
            nameToActorId.set(mName.toLowerCase(), 'pair_executor');
            continue;
          }
          activeModes.swarm = true;
          const mConv = m.conversation_id || '';
          const mPath = mConv ? transcriptPathFor(primary.appData, mConv) : '';
          const mSum = this.readSummary(mPath, now, privacy);
          totalTokens.input += mSum.tokens.input;
          totalTokens.cacheRead += mSum.tokens.cacheRead;
          totalTokens.output += mSum.tokens.output;

          const rosterState = String(m.state || m.status || '').toLowerCase();
          let mWorkState = mSum.workState;
          let mActivity = mSum.activity;
          if (mSum.stepsCount === 0 && rosterState === 'working') {
            mWorkState = 'working';
            mActivity = { activityKind: 'working', icon: '🚀', label: '启动协作任务', targetFile: null };
          } else if ((rosterState === 'waiting' || rosterState === 'stopped') && mSum.ageMs > FINAL_REPLY_SETTLE_MS) {
            mWorkState = 'idle_roam';
          }

          const role = classifyRole(m.role, mName, mName);
          const actorId = `swarm_${mName}`;
          nameToActorId.set(mName.toLowerCase(), actorId);
          actors.push({
            id: actorId,
            conversationId: mConv,
            role,
            name: mName.slice(0, 14),
            badge: m.role || 'swarm',
            model: mSum.model || m.model || '',
            workState: mWorkState,
            activity: mActivity,
            thinking: mSum.lastThinking,
            tokens: mSum.tokens,
            stepsCount: mSum.stepsCount,
            isRealAgent: true,
          });
        }

        const boardPath = path.join(sDir, 'board.jsonl');
        const boardRead = this.tailer.read(boardPath);
        for (const post of boardRead.records.slice(-10)) {
          const postTs = post.time ? Date.parse(post.time) : 0;
          if (now - postTs > 30_000) continue;
          const fromId = nameToActorId.get(String(post.agent || '').toLowerCase());
          if (!fromId) continue;
          const mentions = String(post.text || '').match(/@([a-z0-9_-]+)/gi) || [];
          for (const rawM of mentions.slice(0, 3)) {
            const targetKey = rawM.slice(1).toLowerCase();
            if (targetKey === 'all') {
              interactions.push({
                id: `swarm-${post.seq}-all`,
                type: 'broadcast',
                from: fromId,
                to: 'all',
                icon: '📢',
                label: privacy ? '@all 团队广播' : `@all ${String(post.text || '').slice(0, 22)}`,
                ts: postTs,
              });
            } else {
              const toId = nameToActorId.get(targetKey);
              if (toId && toId !== fromId) {
                interactions.push({
                  id: `swarm-${post.seq}-${toId}`,
                  type: 'mention',
                  from: fromId,
                  to: toId,
                  icon: '✈️',
                  label: privacy ? `@${targetKey} 协作消息` : String(post.text || '').slice(0, 26),
                  ts: postTs,
                });
              }
            }
          }
        }
      } catch {
        // tolerate partial rewrite of members.json
      }
    }

    // 5. Optional Multi-Session Floor (aggregate other actively running parallel chats onto the same floor)
    if (multiSession) {
      activeModes.multiSession = true;
      const multiCandidates = [];
      for (const c of recent) {
        if (seenConvIds.has(c.convId)) continue;
        if (now - c.mtimeMs > 15 * 60_000) continue; // touched within 15 min
        const s = this.readSummary(c.transcriptPath, now, privacy);
        const busy = s.workState === 'working' || s.workState === 'error' || s.workState === 'asking_boss';
        if (!busy) continue;
        multiCandidates.push({ c, s });
      }
      multiCandidates.sort((a, b) => b.c.mtimeMs - a.c.mtimeMs);
      for (const { c, s } of multiCandidates) {
        if (actors.length >= 8) break;
        seenConvIds.add(c.convId);
        totalTokens.input += s.tokens.input;
        totalTokens.cacheRead += s.tokens.cacheRead;
        totalTokens.output += s.tokens.output;
        const role = s.activity.activityKind === 'researching'
          ? 'researcher'
          : s.activity.activityKind === 'qa'
            ? 'qa_tester'
            : s.activity.activityKind === 'designing'
              ? 'designer'
              : 'dev_worker';
        actors.push({
          id: `sess_${c.convId.slice(0, 8)}`,
          conversationId: c.convId,
          role,
          name: privacy ? `并行会话 ${actors.length}` : (s.lastUserSummary || c.convId.slice(0, 8)).slice(0, 12),
          badge: c.product,
          model: s.model,
          workState: s.workState,
          activity: s.activity,
          thinking: s.lastThinking,
          tokens: s.tokens,
          stepsCount: s.stepsCount,
          isRealAgent: true,
        });
      }
    }

    // 6. Always-Staffed Resident Studio + Smooth Single-Agent Specialist Relay:
    // Keep all 7 staff on screen (idle ones visibly slacking!), while the number of employees
    // sitting/working at workstations STRICTLY equals the real running Antigravity agent count (ZERO fake co-acting!).
    // When running in single-agent mode (no active orchestrator dual-model / subagents / swarm workers),
    // smoothly hand off the 1 active workstation shift to the matching specialist with anti-thrash dwell & handoff cue!
    const hasOtherActiveRealAgent = actors.some(
      (a) => a.id !== 'pair_executor' && (a.workState === 'working' || a.workState === 'error' || a.workState === 'asking_boss')
    );
    let relayTargetRole = 'pair_executor';
    let relayHandoffEvent = null;

    const existingByRole = new Map(actors.map((a) => [a.role, a]));
    const actorIdForRelayRole = (role) => {
      if (role === 'pair_executor') return 'pair_executor';
      const existing = existingByRole.get(role);
      return existing ? existing.id : `resident_${role}`;
    };

    if (mainIsActive && !mainSum.isOrchestrator && !hasOtherActiveRealAgent) {
      const desiredRole = pickRelayRoleForActivity(mainSum.activity?.activityKind, mainSum.workState);
      const prevState = this.relayState.get(primary.convId);
      const isUrgentManager = mainSum.workState === 'error' || mainSum.workState === 'asking_boss';
      const isTransientThinking = mainSum.activity?.activityKind === 'thinking';

      if (!prevState) {
        this.relayState.set(primary.convId, {
          role: desiredRole,
          sinceTs: now,
          lastToolTs: isTransientThinking ? 0 : now,
          lastHandoff: null,
        });
        if (this.relayState.size > 32) {
          this.relayState.delete(this.relayState.keys().next().value);
        }
        relayTargetRole = desiredRole;
      } else {
        let nextRole = prevState.role;
        if (!isTransientThinking) prevState.lastToolTs = now;

        if (desiredRole !== prevState.role) {
          const dwellElapsed = now - prevState.sinceTs;
          const holdForThinking = isTransientThinking && prevState.role !== 'pair_executor' && (now - (prevState.lastToolTs || prevState.sinceTs) < RELAY_THINKING_HOLD_MS);
          if (isUrgentManager || (!holdForThinking && dwellElapsed >= RELAY_DWELL_MS)) {
            const fromRole = prevState.role;
            nextRole = desiredRole;
            const fromId = actorIdForRelayRole(fromRole);
            const toId = actorIdForRelayRole(nextRole);
            const meta = RELAY_HANDOFF_META[nextRole] || { icon: '📋', label: '接力处理下一步' };
            prevState.role = nextRole;
            prevState.sinceTs = now;
            prevState.lastHandoff = {
              id: `relay-${now}-${fromRole}-${nextRole}`,
              type: 'handoff',
              from: fromId,
              to: toId,
              icon: meta.icon,
              label: meta.label,
              ts: now,
            };
          }
        }
        relayTargetRole = nextRole;
        if (prevState.lastHandoff && (now - prevState.lastHandoff.ts < RELAY_HANDOFF_VISIBLE_MS)) {
          relayHandoffEvent = prevState.lastHandoff;
        }
      }
    } else {
      this.relayState.delete(primary.convId);
    }

    // If a specialist is currently holding the single-agent relay shift, let Manager relax while keeping strict 1:1 count!
    const existingRoles = new Set(actors.map((a) => a.role));
    const relayActive = relayTargetRole !== 'pair_executor';
    if (relayActive) {
      const mgr = actors.find((a) => a.id === 'pair_executor');
      if (mgr) {
        mgr.workState = 'idle_roam';
        mgr.activity = { activityKind: 'sofa', icon: '🛋️', label: '暖橙沙发等汇报', targetFile: null };
        mgr.thinking = '';
      }
      const existingTarget = existingByRole.get(relayTargetRole);
      if (existingTarget && existingTarget.id !== 'pair_executor') {
        existingTarget.workState = mainSum.workState;
        existingTarget.activity = mainSum.activity;
        existingTarget.thinking = mainSum.lastThinking;
        existingTarget.badge = '接力执行中';
        existingTarget.model = mainSum.model || existingTarget.model || 'Gemini';
      }
    }

    const canRelayToResident = relayActive && !existingRoles.has(relayTargetRole);

    const residentTemplates = [
      { role: 'tech_lead',  name: '执行助手', slackAct: { activityKind: 'espresso',     icon: '☕', label: '吧台冲意式手冲', targetFile: null } },
      { role: 'researcher', name: '资料员',   slackAct: { activityKind: 'bookshelf',    icon: '📖', label: '书架捧书翻页',   targetFile: null } },
      { role: 'qa_tester',  name: '测试员',   slackAct: { activityKind: 'cat_watch',    icon: '🐱', label: '机房伸手撸胖橘猫', targetFile: null } },
      { role: 'designer',   name: '设计师',   slackAct: { activityKind: 'listen_music', icon: '🎵', label: '黑胶角戴耳机听歌', targetFile: null } },
      { role: 'dev_worker', name: '全栈开发', slackAct: { activityKind: 'espresso',     icon: '☕', label: '吧台端咖啡啜饮', targetFile: null } },
      { role: 'pm_monitor', name: '进度管家', slackAct: { activityKind: 'sofa',         icon: '🧋', label: '沙发靠抱枕摸鱼', targetFile: null } },
    ];
    for (const tpl of residentTemplates) {
      if (existingRoles.has(tpl.role)) continue;
      const isRelayActive = canRelayToResident && tpl.role === relayTargetRole;
      actors.push({
        id: `resident_${tpl.role}`,
        conversationId: primary.convId,
        role: tpl.role,
        name: tpl.name,
        badge: isRelayActive ? '接力执行中' : '常驻待命',
        model: isRelayActive ? (mainSum.model || 'Gemini') : 'Standby',
        workState: isRelayActive ? mainSum.workState : 'idle_roam',
        activity: isRelayActive ? mainSum.activity : tpl.slackAct,
        thinking: isRelayActive ? mainSum.lastThinking : '',
        tokens: isRelayActive ? mainSum.tokens : { input: 0, cacheRead: 0, output: 0 },
        stepsCount: isRelayActive ? mainSum.stepsCount : 0,
        isRealAgent: isRelayActive,
      });
    }

    if (relayHandoffEvent) {
      const actorIds = new Set(actors.map((a) => a.id));
      if (actorIds.has(relayHandoffEvent.from) && actorIds.has(relayHandoffEvent.to)) {
        interactions.push(relayHandoffEvent);
      }
    }

    return {
      ts: now,
      source: 'live',
      conversationId: primary.convId,
      product: primary.product,
      headline,
      activeModes,
      tokens: totalTokens,
      actors,
      interactions,
    };
  }
}
