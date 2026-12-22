/**
 * Natural Inter-Agent Communication & Studio Social Choreography (v0.3)
 * Brings real Agent delegations, Orchestrator handoffs, Swarm @mentions,
 * and idle lounge banter to life with face-to-face turns, 2-beat dialogue
 * ping-pong, role-tailored replies, and subtle emote particles.
 */
import { deltaToDirRow, gridToScreen } from './iso.mjs';

const ROLE_ACK_LINES = {
  pair_executor: ['收到，立刻评估！', 'OK，我来把控全局调度 👍', '明白，马上排期！'],
  tech_lead: ['收到，2倍速落地 ⚡', '秒懂，马上推演搞定！', '交给我，包稳！🫡'],
  researcher: ['收到，马上翻源码 🔍', 'OK，我去摸清依赖！', '交给我，查完立刻回！'],
  qa_tester: ['收到，马上开测 🚩', '交给我，Bug 跑不掉！', 'OK，这就去点一遍！'],
  designer: ['懂了，这就出概念图 🎨', '收到，保证够高级 ✨', 'OK，安排极致美学！'],
  dev_worker: ['收到，马上撸代码 💻', '交给我，这就改完！', 'OK，马上提 PR！⚡'],
  pm_monitor: ['收到，看板已更新 📋', '明白，我来盯进度！', 'OK，全员同步完毕~'],
};

const LOUNGE_BANTER = [
  ['今天代码居然一把过？', '别奶！快去摸下胖橘猫 🐱'],
  ['产品说这需求『很简单』', '懂了，先续杯双份浓缩 ☕'],
  ['缓存命中率居然飙到 90%+', '全靠架构拆得够干净 👍'],
  ['新换的家具质感太顶了！', '这暖橙沙发坐着真舒服 🛋️'],
  ['设计师在黑胶角放的啥歌？', '别问，问就是极简美学 🎵'],
  ['这波多 Agent 配合真丝滑', '齐活！今晚准点下班 🎉'],
  ['刚把那只藏很深的 Bug 抓了', '牛啊，必须加个鸡腿 🍗'],
  ['要不要一起去接杯冰美式？', '走起！正好活动下脖子 ☕'],
];

const LOUNGE_BANTER_NIGHT = [
  ['肝完这版就去睡觉', '老板你也注意护发啊 🌙'],
  ['凌晨的代码思路最丝滑', '来杯双倍浓缩续个命 ☕×2'],
  ['窗外刚才划过流星了!', '许愿明天线上零 Bug 🌠'],
  ['怎么还没下班呀…', '陪老板把最后细节打磨完 💪'],
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const LOCKED_FACING_SPOTS = new Set(['cat_watch', 'sofa_left', 'sofa_right', 'bookshelf_browse']);
const canTurn = (av) => Boolean(av && av.path.length === 0 && !LOCKED_FACING_SPOTS.has(av.slackSpotId));

export class SocialDirector {
  constructor() {
    // Scheduled delayed replies: [{ delay, targetId, text, bg, fg, particle, turnTowardId, hop }]
    this.pendingReplies = [];
    // Active speech overrides: Map<actorId, { text, timer, bg, fg }>
    this.speechMap = new Map();
    // Glowing chat-link arcs between communicating pairs: [{ fromId, toId, timer, maxTimer, color }]
    this.chatLinks = [];
    // Cooldown before next idle coworker banter
    this.banterCooldown = 5.5;
    this.lastBanterIdx = -1;
  }

  say(actorId, text, { duration = 3.0, bg = '#ffffff', fg = '#1e293b' } = {}) {
    if (!actorId || !text) return;
    this.speechMap.set(actorId, { text, timer: duration, bg, fg });
  }

  getSpeech(actorId) {
    return this.speechMap.get(actorId) || null;
  }

  /**
   * Triggered immediately when a real or demo agent interaction arrives:
   * - type: 'handoff' | 'message' | 'mention'
   */
  triggerInteraction(ev, fromAv, toAv, particles) {
    if (!fromAv || !toAv) return;

    // Face each other if not actively walking or locked to a directional prop (cat/sofa/bookshelf)
    if (canTurn(fromAv)) {
      fromAv.facing = deltaToDirRow(toAv.gx - fromAv.gx, toAv.gy - fromAv.gy, fromAv.facing);
    }

    const isHandoff = ev.type === 'handoff';
    const isMention = ev.type === 'mention';
    const isEscalate = ev.type === 'escalate';

    const senderText = ev.label
      ? (isMention && !ev.label.startsWith('@') ? `@${toAv.actor?.name || toAv.role} ${ev.label}` : ev.label)
      : (isHandoff ? '方案定好，速通落地！⚡' : isEscalate ? '老大这边卡住了求助！🆘' : '交给你处理下这步~');

    this.say(fromAv.id, senderText, {
      duration: 2.9,
      bg: isEscalate ? '#fee2e2' : isHandoff ? '#fef3c7' : isMention ? '#ede9fe' : '#e0f2fe',
      fg: isEscalate ? '#991b1b' : isHandoff ? '#92400e' : isMention ? '#5b21b6' : '#075985',
    });

    // Add gentle glowing conversation arc connecting sender & receiver
    this.chatLinks.push({
      fromId: fromAv.id,
      toId: toAv.id,
      timer: 2.8,
      maxTimer: 2.8,
      color: isEscalate ? '#ef4444' : isHandoff ? '#f59e0b' : isMention ? '#a78bfa' : '#38bdf8',
    });

    // Queue natural 2nd-beat acknowledgement (prefers receiver's REAL live task label when active!)
    const ackPool = isEscalate
      ? ['别慌，我马上看根因 🧠', '收到，马上出热修方案！', '稳住，咱们一起排查！']
      : (ROLE_ACK_LINES[toAv.role] || ROLE_ACK_LINES.dev_worker);
    this.pendingReplies.push({
      delay: isHandoff ? 1.0 : 1.35,
      targetId: toAv.id,
      turnTowardId: fromAv.id,
      preferRealActivity: !isEscalate,
      text: pick(ackPool),
      bg: isEscalate ? '#fef3c7' : '#ecfdf5',
      fg: isEscalate ? '#92400e' : '#065f46',
      particle: isEscalate ? '🧠' : isHandoff ? '⚡' : '👌',
      hop: true,
    });

    if (particles) {
      const p = gridToScreen(fromAv.gx, fromAv.gy);
      particles.push({
        kind: 'note',
        glyph: isHandoff ? '💡' : isMention ? '📢' : '💬',
        x: p.x + 8,
        y: p.y - 42,
        vx: 4,
        vy: -14,
        life: 1.2,
        maxLife: 1.2,
      });
    }
  }

  /**
   * Triggered when the user clicks "请喝咖啡 / 拍肩" on an employee
   */
  triggerBossPoke(target, avatars, particles) {
    // Nearby idle coworker glances over curiously!
    for (const av of avatars.values()) {
      if (av.id === target.id || av.path.length > 0) continue;
      if (Math.hypot(av.gx - target.gx, av.gy - target.gy) < 3.4) {
        av.facing = deltaToDirRow(target.gx - av.gx, target.gy - av.gy, av.facing);
        if (!this.speechMap.has(av.id) && Math.random() < 0.6) {
          this.pendingReplies.push({
            delay: 0.45,
            targetId: av.id,
            text: '老板也请我一杯嘛 👀',
            bg: '#fffbeb',
            fg: '#92400e',
            particle: null,
            hop: false,
          });
          break;
        }
      }
    }
    if (particles) {
      const p = gridToScreen(target.gx, target.gy);
      particles.push({ kind: 'note', glyph: '☕', x: p.x, y: p.y - 44, vx: 0, vy: -15, life: 1.3, maxLife: 1.3 });
    }
  }

  /**
   * Triggered when Mascot Bear meets Designer near the Vinyl Corner
   */
  triggerBearDesignerFistBump(bear, designer, particles) {
    bear.facing = deltaToDirRow(designer.gx - bear.gx, designer.gy - bear.gy, bear.facing);
    if (designer.path.length === 0) {
      designer.facing = deltaToDirRow(bear.gx - designer.gx, bear.gy - designer.gy, designer.facing);
    }
    this.say(bear.id, 'Yo 设计师这首 Beat 太炸了 🎵', { duration: 2.6, bg: '#fef3c7', fg: '#78350f' });
    this.pendingReplies.push({
      delay: 1.1,
      targetId: designer.id,
      turnTowardId: bear.id,
      text: '低调，极简氛围感 🔥',
      bg: '#18181b',
      fg: '#fbbf24',
      particle: '🔥',
      hop: true,
    });
    if (particles) {
      const p = gridToScreen((bear.gx + designer.gx) / 2, (bear.gy + designer.gy) / 2);
      particles.push({ kind: 'note', glyph: '🎵', x: p.x - 6, y: p.y - 40, vx: -5, vy: -18, life: 1.8, maxLife: 1.8 });
      particles.push({ kind: 'note', glyph: '🔥', x: p.x + 6, y: p.y - 40, vx: 6, vy: -20, life: 1.8, maxLife: 1.8 });
    }
  }

  update(dt, avatars, bear, particles) {
    // 1. Decay active speech bubbles
    for (const [id, entry] of this.speechMap.entries()) {
      entry.timer -= dt;
      if (entry.timer <= 0) this.speechMap.delete(id);
    }

    // 2. Decay glowing chat links
    for (let i = this.chatLinks.length - 1; i >= 0; i--) {
      this.chatLinks[i].timer -= dt;
      if (this.chatLinks[i].timer <= 0) this.chatLinks.splice(i, 1);
    }

    // 3. Fire scheduled 2nd-beat replies
    for (let i = this.pendingReplies.length - 1; i >= 0; i--) {
      const r = this.pendingReplies[i];
      r.delay -= dt;
      if (r.delay <= 0) {
        this.pendingReplies.splice(i, 1);
        const target = r.targetId === 'mascot_bear' ? bear : avatars.get(r.targetId);
        if (!target) continue;
        if (r.turnTowardId && canTurn(target)) {
          const other = r.turnTowardId === 'mascot_bear' ? bear : avatars.get(r.turnTowardId);
          if (other) {
            target.facing = deltaToDirRow(other.gx - target.gx, other.gy - target.gy, target.facing);
          }
        }
        if (r.hop) target.jumpTimer = 0.35;
        let replyText = r.text;
        if (r.preferRealActivity && target.actor?.workState === 'working') {
          const actLabel = target.actor?.activity?.label;
          if (actLabel && !/待命|摸鱼|休息/.test(actLabel)) {
            replyText = `收到，${actLabel}`.slice(0, 18);
          }
        }
        this.say(target.id, replyText, { duration: 3.0, bg: r.bg, fg: r.fg });
        if (r.particle && particles) {
          const p = gridToScreen(target.gx, target.gy);
          particles.push({ kind: 'note', glyph: r.particle, x: p.x + 6, y: p.y - 42, vx: 3, vy: -14, life: 1.3, maxLife: 1.3 });
        }
      }
    }

    // 4. Organic idle coworker banter when two slacking staff stand/sit near each other!
    this.banterCooldown -= dt;
    if (this.banterCooldown <= 0 && this.speechMap.size === 0) {
      const idleList = [...avatars.values()].filter(
        (a) => a.path.length === 0 && (a.actor?.workState === 'idle_roam' || a.actor?.workState === 'idle_short') && a.role !== 'designer'
      );
      let pair = null;
      for (let i = 0; i < idleList.length && !pair; i++) {
        for (let j = i + 1; j < idleList.length; j++) {
          const d = Math.hypot(idleList[i].gx - idleList[j].gx, idleList[i].gy - idleList[j].gy);
          if (d >= 0.4 && d <= 2.9) {
            pair = [idleList[i], idleList[j]];
            break;
          }
        }
      }
      if (pair) {
        const [a, b] = pair;
        const hr = new Date().getHours();
        const isLateNight = hr >= 0 && hr < 6;
        const pool = (isLateNight && Math.random() < 0.55) ? LOUNGE_BANTER_NIGHT : LOUNGE_BANTER;
        let idx = Math.floor(Math.random() * pool.length);
        if (pool === LOUNGE_BANTER && idx === this.lastBanterIdx) idx = (idx + 1) % pool.length;
        if (pool === LOUNGE_BANTER) this.lastBanterIdx = idx;
        const [lineA, lineB] = pool[idx];

        if (canTurn(a)) a.facing = deltaToDirRow(b.gx - a.gx, b.gy - a.gy, a.facing);
        if (canTurn(b)) b.facing = deltaToDirRow(a.gx - b.gx, a.gy - b.gy, b.facing);
        this.say(a.id, lineA, { duration: 2.9, bg: '#ffffff', fg: '#1e293b' });
        this.chatLinks.push({ fromId: a.id, toId: b.id, timer: 4.5, maxTimer: 4.5, color: '#94a3b8' });
        this.pendingReplies.push({
          delay: 1.9,
          targetId: b.id,
          turnTowardId: a.id,
          text: lineB,
          bg: '#fffbeb',
          fg: '#78350f',
          particle: '💬',
          hop: true,
        });
        this.banterCooldown = 14 + Math.random() * 8;
      } else {
        this.banterCooldown = 4.0;
      }
    }
  }

  /**
   * Draws soft pulsing communication arcs connecting actively conversing agents
   */
  drawChatLinks(ctx, avatars, bear, timeSec) {
    for (const link of this.chatLinks) {
      const a = link.fromId === 'mascot_bear' ? bear : avatars.get(link.fromId);
      const b = link.toId === 'mascot_bear' ? bear : avatars.get(link.toId);
      if (!a || !b) continue;
      const pa = gridToScreen(a.gx, a.gy);
      const pb = gridToScreen(b.gx, b.gy);
      const alpha = Math.min(1, link.timer / 0.6) * 0.55;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = link.color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -timeSec * 18;
      ctx.beginPath();
      ctx.moveTo(Math.round(pa.x), Math.round(pa.y - 24));
      ctx.quadraticCurveTo(
        Math.round((pa.x + pb.x) / 2),
        Math.round((pa.y + pb.y) / 2 - 42),
        Math.round(pb.x),
        Math.round(pb.y - 24)
      );
      ctx.stroke();
      ctx.restore();
    }
  }
}
