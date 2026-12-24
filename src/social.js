// 只在本次会话中关联；行号和 ID 均来自原日志，不对 ID 做数值转换。
export function social(c) {
  const notices = notifications(c);
  classifyNotices(c, notices);
  partyEvents(c, notices);
  transactions(c);
  missions(c, notices);
}

const field = (s, key) => s.match(new RegExp(`\\b${key}\\s*:?\\s*\\[([^\\]]*)\\]`, 'i'))?.[1]?.trim() || '';
const realId = (id) => (/^(?:[0{}-]+|null|none|invalid)$/i.test(id) ? '' : id);
const compact = (parts) => parts.filter(Boolean).join(' · ');
function put(f, values) {
  for (const [k, v] of Object.entries(values)) if (v != null && v !== '') f[k] = String(v);
  return f;
}
function categorize(e, kind, cats, title, text, f = {}, mine = true) {
  e.kind = kind;
  e.cats = [...new Set([...e.cats, ...cats])];
  e.title = title;
  e.text = text;
  e.mine = mine;
  put(e.f, f);
}
function elapsed(a, b) {
  if (!Number.isFinite(a.t) || !Number.isFinite(b.t) || b.t < a.t) return '';
  const ms = b.t - a.t;
  if (ms < 60000) return `${+(ms / 1000).toFixed(3)} 秒`;
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)} 分 ${sec % 60} 秒`;
}

// HUD 的队列快照没有标签，更新行有；三种都可能重新带时间戳、分多行打印。
const headers = {
  SHUDEvent_OnNotification: /\bAdded notification\s+["“]/i,
  UpdateNotificationItem: /\bNotification\s+["“]/i,
  '': /^\s*["“]/,
};
function notifications(c) {
  const notices = new Map(),
    byContent = new Map();
  const { lines } = c;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (c.used.has(l.n) || !Object.hasOwn(headers, l.tag)) continue;
    const start = headers[l.tag].exec(l.s);
    if (!start) continue;
    const added = l.tag === 'SHUDEvent_OnNotification';
    const update = l.tag === 'UpdateNotificationItem';
    const parts = [l.s.slice(start.index + start[0].length)];
    let j = i,
      end;
    while (!(end = /["”]\s*\[(\d+)\]\s*(.*)$/.exec(parts.at(-1)))) {
      const next = lines[j + 1];
      if (
        !next ||
        next.tag ||
        c.used.has(next.n) ||
        next.level ||
        /^\s*(?:["“](?!\s*\[\d+\])|\[(?:Notice|Warning|Error|Fatal|Info|Trace|Debug|Always)\]|ScreenShot:|Loading screen for |\[CIG\] CCIGBroker|Cloud Imperium Games public crash handler|SystemQuit\b|BackupNameAttachment=)/i.test(
          next.s,
        )
      )
        break;
      parts.push(next.s);
      j++;
    }
    if (!end || (added && !/^to queue\b/i.test(end[2]))) {
      // 未闭合的记录不算入队；不借用下一条消息的结束标记。
      // 没有闭合证据就只认领起始行，避免把无标签的截图、退出等误认作续行。
      if (added) c.add(l, 'hudfragment', '未识别', '通知残段', parts[0], { 状态: '未完整入队' });
      continue;
    }
    parts[parts.length - 1] = parts.at(-1).slice(0, end.index);
    const raw = parts.join('\n'),
      id = end[1],
      tail = end[2];
    const key = `${id}\n${raw}`;
    let e = byContent.get(key);
    if (added) {
      const text = raw
        .trim()
        .replace(/[:：]$/, '')
        .trim();
      const f = put(
        { 通知编号: id, 通知原文: raw, 界面更新: '0', 队列回显: '0' },
        {
          任务ID: realId(field(tail, 'MissionId')),
          目标ID: realId(field(tail, 'ObjectiveId')),
          队列长度: tail.match(/queue size:\s*(\d+)/i)?.[1],
        },
      );
      e = c.add(l, 'hud', 'HUD 通知', '通知', text, f, { mine: true });
      notices.set(l.n, e);
      // 重用或跳过编号都合法；同编号不同正文的迟到回显仍指回旧事件。
      byContent.set(key, e);
    } else {
      const action = tail.match(/^,?\s*Action:\s*(\w+)/i)?.[1];
      if (!e || (update ? !action : tail.trim())) continue;
      const what = update ? '界面更新' : '队列回显';
      e.f[what] = String(+e.f[what] + 1);
      (e.steps ??= []).push({ title: what, text: action || `通知 ${id}`, n: l.n });
      c.link(e, l);
    }
    while (i < j) c.link(e, lines[++i]);
  }
  return notices;
}

function classifyNotices(c, notices) {
  const joined = new Map();
  let previous;
  for (const e of notices.values()) {
    const text = e.text;
    if (memberNotice(c, e, text, joined) || areaNotice(e, text) || contractNotice(e, text)) continue;
    const member = text.match(
      /^([\w-]+)\s*(?:已(开始|完成)量子航行校准|开始量子航行到|(?:has )?(started|completed|finished) (?:quantum (?:travel )?)?calibration)/i,
    );
    if (member) {
      const status = /到您的位置/.test(text)
        ? '开始航行'
        : /完成|completed|finished/i.test(text)
          ? '完成校准'
          : '开始校准';
      categorize(
        e,
        'calibration',
        ['量子航行', '玩家关联'],
        '量子航行',
        text,
        { 玩家: member[1], 量子状态: status },
        member[1] === c.me,
      );
    } else if (
      /医疗|治疗|药物|血药|失去行动能力|丧失行动能力|重生|\b(?:medical|medbed|medgun|healing|medication|drugs?|blood drug level|incapacitated|incapacitation|regeneration|respawn)\b/i.test(
        text,
      )
    ) {
      categorize(e, 'medical', ['医疗提示'], '医疗提示', text, { 类型: text.split(/[:：\n]/)[0] });
    } else if (/机库出入|hangar access/i.test(text)) {
      categorize(e, 'hangarhud', ['机库与货梯'], '机库通行', text);
    } else if (/量子航行|quantum travel/i.test(text)) {
      categorize(e, 'quantumhud', ['量子航行'], '航行提示', text);
    }
    if (e.kind === 'medical' || e.kind === 'hud') {
      const topic = text.split(/[:：\n]/)[0];
      if (previous && previous.topic === topic && e.t >= previous.e.t && e.t - previous.e.t <= 30000) {
        const options = {
          group: previous.e.group || `tips:${previous.e.n}`,
          label: e.title,
          summary: topic,
          unit: '条',
        };
        Object.assign(previous.e, options);
        Object.assign(e, options);
      }
      previous = { topic, e };
    }
  }
}

function memberNotice(c, e, text, joined) {
  const party = ['小队', '玩家关联'];
  if (
    /组队邀请|小队邀请|(?:party|group) invite|(?:party|group) invitation|invited you to (?:join )?.*?(?:group|party)/i.test(
      text,
    )
  ) {
    const player =
      text.match(/(?:from|来自)\s*[:：]?\s*([\w-]+)/i)?.[1] ||
      text.match(/^([\w-]+)(?:\n| (?:has )?invited)/i)?.[1];
    categorize(e, 'invite', party, '收到组队邀请', player || text, {
      邀请人: player,
      玩家: player,
      动作: '收到邀请',
    });
    return true;
  }
  if (
    /小队登录|队长.*发起|party (?:launch|login)|(?:launched|initiated) by (?:the )?(?:party )?leader/i.test(
      text,
    )
  ) {
    const leader = text.match(/(?:队长|leader)\s*[:：]?\s*([\w-]+)/i)?.[1];
    categorize(e, 'partylaunch', party, '小队启动', compact(['跟随队长启动', leader]), {
      队长: leader,
      动作: '跟随启动',
    });
    return true;
  }
  if (/小队.*解散|(?:group|party).*disbanded/i.test(text)) {
    categorize(e, 'party', ['小队'], '小队解散', text, { 动作: '解散' });
    joined.delete('party');
    return true;
  }
  // 部分版本在跨行处丢掉第一个 UTF-8 字节，允许匹配损坏的「小」但保留原文。
  const movement = text.match(
    /(?:^|\n)\s*([\w-]+|你|您)\s*(?:已(?:经)?|has\s+|have\s+)?(加入|退出|离开|joined|left|exited)了?\s*(?:the\s+|a\s+)?(频道|小队|�+队|channel|party|group)\s*[:：]?\s*([^\n]*)/i,
  );
  if (!movement) return false;
  const [, subject, verb, target, rest] = movement;
  const isChannel = /^(?:频道|channel)$/i.test(target);
  const channel = isChannel
    ? rest
        .replace(/[。.:：\s]+$/, '')
        .replace(/^['"“‘]|['"”’]$/g, '')
        .trim()
    : '';
  const vehicle = channel.split(/\s+[:：]\s+/)[0];
  const action = /加入|joined/i.test(verb) ? '加入' : '离开';
  const self = /^(?:你|您|you)$/i.test(subject) || subject === c.me;
  const player = self ? c.me || '本人' : subject;
  const identity = self ? '本人' : '他人';
  const label = isChannel ? '频道' : '小队';
  const scope = isChannel ? `channel:${channel}` : 'party';
  const f = { 玩家: player, 身份: identity, 动作: action, 频道: channel, 载具: vehicle };
  categorize(
    e,
    isChannel ? 'channel' : 'party',
    isChannel ? ['载具频道', '玩家关联'] : party,
    `${self ? '本人' : '成员'}${action}${label}`,
    compact([player, channel]),
    f,
    self,
  );
  if (isChannel && !channel) return true;
  if (!joined.has(scope)) joined.set(scope, new Map());
  const members = joined.get(scope);
  if (action === '加入') members.set(player, e);
  else {
    const start = members.get(player);
    if (start) {
      const duration = elapsed(start, e);
      put(e.f, { 加入行号: start.n, 间隔: duration });
      put(start.f, { 离开行号: e.n, 间隔: duration });
      members.delete(player);
    }
    if (self) joined.delete(scope);
  }
  return true;
}

function areaNotice(e, text) {
  const area = ['区域与管辖'];
  const left = /离开|远离|退出|\b(?:leaving|left|exiting|exited)\b/i.test(text);
  const direction = left ? '离开' : '进入';
  const journal = /日志条目已添加|journal (?:entry )?(?:added|updated)|new journal entry/i.test(text);
  if (journal || /管辖区|jurisdiction/i.test(text)) {
    const jurisdiction =
      text.match(/(?:管辖区|jurisdiction)(?:\s*[:：]\s*| of )(.+?)[。.]?$/i)?.[1] ||
      text.match(
        /(?:进入|离开|entered|entering|left|leaving|now in)\s*(?:the )?(.+?)\s*(?:管辖区|jurisdiction)/i,
      )?.[1];
    const action = journal ? '日志解锁' : direction + '管辖区';
    categorize(e, journal ? 'journal' : 'jurisdiction', area, action, jurisdiction || text, {
      管辖方: jurisdiction,
      动作: action,
    });
  } else if (/监管区|\b(?:un)?monitored (?:space|area|zone)\b/i.test(text)) {
    const status = /unmonitored/i.test(text) !== left ? '未监管' : '受监管';
    categorize(e, 'monitor', area, '监管覆盖', text, { 监管状态: status, 动作: direction });
  } else if (
    /禁火区|限制区域|管制区域|私人领地|armistice|restricted (?:area|zone|space)|private property/i.test(text)
  ) {
    const zone = /禁火区|armistice/i.test(text)
      ? '禁火区'
      : /私人领地|private property/i.test(text)
        ? '私人领地'
        : '限制区域';
    const action = /转移|relocated/i.test(text) ? '位置转移' : direction;
    categorize(e, 'restriction', area, zone, text, { 区域: zone, 动作: action });
  } else return false;
  return true;
}

function contractNotice(e, text) {
  const mission = ['合约任务'];
  const accept = text.match(
    /^(?:已接受合约|合约已接受|(?:contract|mission) accepted|accepted (?:contract|mission))\s*[:：]\s*(.+)/i,
  );
  const shared = text.match(
    /^(?:合约共享|共享合约|(?:contract|mission) shared|shared (?:contract|mission))\s*[:：]\s*(.+)/i,
  );
  const goal = text.match(
    /^(新的任务|新目标|任务完成|目标完成|任务撤销|目标撤销|new objective|objective (?:complete[d]?|withdrawn|cancelled|canceled|revoked|updated|failed))\s*[:：]\s*([\s\S]+)/i,
  );
  if (accept) {
    categorize(e, 'acceptmission', mission, '接受合约', accept[1], { 合约名: accept[1], 阶段: '接受' });
  } else if (shared) {
    categorize(e, 'sharehud', mission, '收到合约分享', text.replace(/<[^>]*>/g, ''), {
      合约名: shared[1],
      阶段: '收到分享',
    });
  } else if (goal) {
    const phase = /完成|complete/i.test(goal[1])
      ? '目标完成'
      : /撤销|withdrawn|cancel|revoked/i.test(goal[1])
        ? '目标撤销'
        : /failed/i.test(goal[1])
          ? '目标失败'
          : /更新|updated/i.test(goal[1])
            ? '目标更新'
            : '新增目标';
    categorize(e, 'goalhud', mission, phase, goal[2], { 阶段: phase, 目标: goal[2] });
  } else if (/奖励|\brewards?\b/i.test(text)) {
    const amount = text.match(
      /(?:获得|earned|received|reward(?:s)?(?: received)?)\s*[:：]?\s*([\d,]+(?:\.\d+)?)/i,
    )?.[1];
    categorize(e, 'reward', e.f.任务ID ? ['奖励提示', ...mission] : ['奖励提示'], '奖励提示', text, {
      数量: amount,
    });
  } else if (e.f.任务ID || e.f.目标ID || /合约|\b(?:contract|mission|objective)\b/i.test(text)) {
    categorize(e, 'contracthud', mission, '合约提示', text);
  } else return false;
  return true;
}

// 同名、同价的每次请求仍是独立交易；报价已经是日志的整笔字段，不能再乘数量。
function transactions(c) {
  const pending = [];
  let previous;
  for (const l of c.lines) {
    if (c.used.has(l.n)) continue;
    const request = /(?:^|::)Send(?:Shop|StandardItem)BuyRequest$/.test(l.tag);
    if (!request && !/(?:^|::)RmShopFlowResponse$/.test(l.tag)) continue;
    const get = (name) => field(l.s, name);
    const info = put(
      {},
      { 玩家ID: get('playerId'), 店铺ID: get('shopId'), 店铺: get('shopName'), 终端: get('kioskId') },
    );
    if (request) {
      const quote = get('client_price')
        .replace(/(\.\d*?)0+$/, '$1')
        .replace(/\.$/, '');
      const f = put(info, {
        商品: get('itemName'),
        商品ID: get('itemClassGUID'),
        数量: get('quantity'),
        报价: quote,
        币种: get('currencyType'),
        结果: '待回执',
      });
      const shop =
        f.店铺 === 'SCShop_NewDeal_Interior_Lorville' ? '洛威尔 New Deal' : f.店铺?.replace(/^SCShop_/, '');
      const price = quote.replace(/^\d+/, (integer) => integer.replace(/\B(?=(\d{3})+$)/g, ','));
      const e = c.add(
        l,
        'shop',
        '购物交易',
        '购买 · 待回执',
        compact([
          shop,
          [f.商品, f.数量 && `×${f.数量}`].filter(Boolean).join(' '),
          price && `报价 ${price}${f.币种 ? ' ' + f.币种 : ''}`,
        ]),
        f,
        { mine: !c.pid || !f.玩家ID || f.玩家ID === c.pid },
      );
      if (
        previous &&
        (f.店铺ID || f.店铺) &&
        ['玩家ID', '店铺ID', '店铺', '终端'].every((k) => previous.f[k] === f[k]) &&
        e.t >= previous.t &&
        e.t - previous.t <= 120000
      ) {
        const group = {
          group: previous.group || `shop:${previous.n}`,
          label: '购物交易',
          summary: shop || f.店铺ID,
          unit: '笔',
        };
        Object.assign(previous, group);
        Object.assign(e, group);
      }
      previous = e;
      pending.push(e);
      continue;
    }
    const type = get('type');
    if (type && !/buy|purchase/i.test(type)) continue;
    const matches = pending.filter((e) => Object.entries(info).every(([k, v]) => !e.f[k] || e.f[k] === v));
    const exact = matches.every(
      ({ f }) =>
        f.玩家ID &&
        f.玩家ID === info.玩家ID &&
        f.终端 &&
        f.终端 === info.终端 &&
        ((f.店铺ID && f.店铺ID === info.店铺ID) || (f.店铺 && f.店铺 === info.店铺)),
    );
    const result = get('result');
    if (!matches.length || (!exact && matches.length !== 1)) {
      c.add(
        l,
        'shopresponse',
        '系统与调试',
        '未配对的商店回执',
        result,
        put(info, { 返回值: result, 类型: type }),
      );
      continue;
    }
    const e = matches[0];
    pending.splice(pending.indexOf(e), 1);
    const status = !result ? '结果未知' : /^(success|ok|succeeded)$/i.test(result) ? '成功' : '失败';
    e.title = `购买 · ${status}`;
    e.bad = status === '失败';
    put(e.f, { ...info, 结果: status, 返回值: result, 终端状态: get('kioskState'), 耗时: elapsed(e, l) });
    c.link(e, l);
  }
}

// 服务器事件与紧邻且语义相同的 HUD 合并，仍保留通知全部原始行和时间。
function withHud(c, l, hud, kind, cats, title, text, fields) {
  if (!hud) return c.add(l, kind, cats, title, text, fields, { mine: true });
  categorize(hud, kind, cats, title, text, fields);
  c.link(hud, l);
  hud.f.通知入队行号 = String(hud.n);
  hud.n = l.n;
  hud.t = l.t;
  return hud;
}

function partyEvents(c, notices) {
  const cats = ['小队', '玩家关联'];
  for (const [i, l] of c.lines.entries()) {
    if (c.used.has(l.n)) continue;
    const { tag, s } = l;
    if (tag === 'party-launch') {
      const leader = field(s, 'leader');
      const next = notices.get(l.n + 1);
      const hud =
        next?.kind === 'partylaunch' && (!leader || !next.f.队长 || next.f.队长 === leader) ? next : null;
      const e = withHud(
        c,
        l,
        hud,
        'partylaunch',
        cats,
        '小队启动',
        compact(['跟随队长启动', leader || hud?.f.队长]),
        put({ 动作: '跟随启动' }, { 队长: leader }),
      );
      const prev = c.lines[i - 1];
      if (
        prev &&
        !c.used.has(prev.n) &&
        /party-launch\s*:/.test(prev.s) &&
        field(prev.s, 'leader') === leader
      )
        c.link(e, prev);
    } else if (tag === 'Accept invitation') {
      const id = s.match(/\bClient\s+(\d+)/i)?.[1];
      const invitation = s.match(/\bClient\s+\d+\s+accept invitation\s+(\S+)/i)?.[1];
      c.add(
        l,
        'acceptinvite',
        cats,
        '接受组队邀请',
        '等待小队确认',
        put({ 动作: '接受邀请' }, { 玩家ID: id, 邀请ID: invitation }),
        { mine: true },
      );
    } else if (tag === 'OnJoinedGroup Failed') {
      const player = s.match(/geid:(\d+)/i)?.[1];
      const code = s.match(/with error:\s*([^:]+)/i)?.[1];
      c.add(
        l,
        'partyerror',
        [...cats, '错误与警告'],
        '加入小队失败',
        compact(['未能获取小队成员', code]),
        put(
          { 动作: '入队', 结果: '失败' },
          { 小队ID: s.match(/members of group\s+(\S+)/i)?.[1], 玩家ID: player, 错误码: code },
        ),
        { mine: !c.pid || !player || player === c.pid, bad: true },
      );
    } else if (tag === 'Set Member Ready Status' || tag === 'Leave group') {
      const ready = s.match(/set ready status:\s*(\d+)/i)?.[1];
      const action = tag === 'Leave group' ? '请求离队' : ready === '1' ? '已准备' : '取消准备';
      c.add(
        l,
        'party',
        cats,
        '小队',
        action,
        put(
          { 动作: action },
          {
            玩家ID: s.match(/Client\s+(\d+)/)?.[1],
            小队ID: s.match(/\bgroup\s+(\S+)/i)?.[1],
            准备状态: ready,
          },
        ),
        { mine: true },
      );
    } else if (tag === 'Create Squad') {
      c.add(l, 'party', '小队', '创建小队', '已发起请求', { 动作: '创建', 结果: '已请求' }, { mine: true });
    }
  }
}

// 推送用 mission_id xxx，标记和结束回执用 MissionId[xxx]。
function missionValue(s, key) {
  const camel = key.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
  return (
    field(s, camel) ||
    field(s, key) ||
    s.match(new RegExp(`\\b${key}(?:\\s*[:=]\\s*|\\s+)([^ ,]+)`, 'i'))?.[1] ||
    ''
  );
}
function sharedMission(c, i, notices, mid) {
  const l = c.lines[i],
    prev = c.lines[i - 1],
    next = c.lines[i + 1];
  const owner = field(l.s, 'ownerId');
  const echo =
    next &&
    !next.tag &&
    !c.used.has(next.n) &&
    mid &&
    field(next.s, 'missionId') === mid &&
    field(next.s, 'ownerId') === owner;
  const candidate = notices.get(l.n + (echo ? 2 : 1));
  // 分享通知通常为零 GUID；仅把同一推送序列中相邻的「合约共享」作为补充，不推断为接受。
  const hud =
    candidate?.kind === 'sharehud' &&
    (candidate.f.任务ID ? candidate.f.任务ID === mid : candidate.t >= l.t && candidate.t - l.t <= 2000)
      ? candidate
      : null;
  const e = withHud(
    c,
    l,
    hud,
    'share',
    ['合约任务', '玩家关联'],
    '收到合约分享',
    hud?.text || (owner ? `分享人 ${owner}` : '分享推送'),
    put(
      { 阶段: '收到分享' },
      {
        任务ID: mid,
        分享人: owner,
        玩家ID: owner,
        通知关联: hud && (hud.f.任务ID ? '任务 ID' : '相邻分享提示'),
      },
    ),
  );
  if (prev?.tag === 'MissionSharedOnMessaged' && !c.used.has(prev.n)) c.link(e, prev);
  if (echo) c.link(e, next);
  return e;
}

function phaseName(state) {
  switch (state.toUpperCase().replace(/^MISSION_(?:OBJECTIVE_)?STATE_/, '')) {
    case 'COMPLETE':
    case 'COMPLETED':
    case 'SUCCESS':
      return '完成';
    case 'FAILED':
    case 'FAILURE':
      return '失败';
    case 'ABANDONED':
      return '放弃';
    case 'IN_PROGRESS':
    case 'INPROGRESS':
    case 'ACTIVE':
      return '进行中';
    case 'CANCELED':
    case 'CANCELLED':
    case 'REVOKED':
    case 'WITHDRAWN':
      return '撤销';
    default:
      return state;
  }
}

function objective(c, l, notices, mid, oid) {
  const state = missionValue(l.s, 'state');
  const created = l.s.match(/\bcreated\s+([01])\b/i)?.[1];
  const phase = phaseName(state) || '更新';
  const f = put(
    { 阶段: '目标' + phase },
    {
      任务ID: mid,
      目标ID: oid,
      目标状态: state,
      变更: created === '1' ? '新增' : created === '0' ? '更新' : '',
      标记: l.s.match(/\bflags=(\S+)/)?.[1],
    },
  );
  const next = notices.get(l.n + 1);
  const hud =
    mid &&
    oid &&
    next?.kind === 'goalhud' &&
    next.f.任务ID === mid &&
    next.f.目标ID === oid &&
    (next.f.阶段 === f.阶段 || (next.f.阶段 === '新增目标' && phase === '进行中'))
      ? next
      : null;
  if (hud) f.阶段 = hud.f.阶段;
  return withHud(
    c,
    l,
    hud,
    'objective',
    ['合约任务'],
    hud?.title || (created === '1' ? '新增目标' : '目标更新'),
    hud?.text || phase,
    f,
  );
}

function finishMission(c, l, notices, group, mid) {
  const state =
    missionValue(l.s, 'mission_state') || field(l.s, 'CompletionType') || missionValue(l.s, 'state');
  const fields = put(
    { 阶段: '结束' },
    {
      任务ID: mid,
      结果: phaseName(state),
      玩家: field(l.s, 'Player'),
      玩家ID: field(l.s, 'PlayerId'),
      原因: field(l.s, 'Reason'),
      [l.tag === 'EndMission' ? '结束类型' : '合约状态']: state,
    },
  );
  if (group.end) {
    c.link(group.end, l);
    put(group.end.f, fields);
    return group.end;
  }
  const next = notices.get(l.n + 1) || notices.get(l.n + 2);
  const hud =
    mid &&
    next?.kind === 'contracthud' &&
    next.f.任务ID === mid &&
    !next.f.目标ID &&
    group.name &&
    next.text === group.name
      ? next
      : null;
  group.end = withHud(c, l, hud, 'endmission', ['合约任务'], '合约结束', '', fields);
  return group.end;
}

function missions(c, notices) {
  const groups = new Map(),
    updates = new Map();
  function groupFor(mid, n) {
    const key = mid ? `mission:${mid}` : `unbound:${n}`;
    if (!groups.has(key)) groups.set(key, { events: new Set(), goals: new Map(), markers: [] });
    return groups.get(key);
  }
  for (const e of notices.values()) {
    if (!e.f.任务ID) continue;
    const group = groupFor(e.f.任务ID, e.n);
    group.events.add(e);
    if (e.kind === 'acceptmission') group.start = e;
    if (e.f.合约名) group.name = e.f.合约名;
    if (e.f.目标ID && e.f.目标) group.goals.set(e.f.目标ID, e.f.目标);
  }
  for (const [i, l] of c.lines.entries()) {
    if (c.used.has(l.n)) continue;
    if (l.tag === 'CMissionLogEntry::UpdateActiveObjective') {
      const id = l.s.match(/\bid=([^,\s]+)/)?.[1];
      if (id) updates.set(id, l);
      continue;
    }
    if (
      ![
        'MissionShared',
        'ObjectiveUpserted',
        'CLocalMissionPhaseMarker::CreateMarker',
        'MissionEnded',
        'EndMission',
      ].includes(l.tag)
    )
      continue;
    const mid = realId(missionValue(l.s, 'mission_id'));
    const oid = realId(missionValue(l.s, 'objective_id'));
    const group = groupFor(mid, l.n);
    if (l.tag === 'CLocalMissionPhaseMarker::CreateMarker') {
      group.code = field(l.s, 'contract');
      group.markers.push({ l, mid, oid });
    } else if (l.tag === 'MissionShared') {
      const shared = sharedMission(c, i, notices, mid);
      group.name ||= shared.f.合约名;
      group.events.add(shared);
    } else if (l.tag === 'ObjectiveUpserted') {
      const e = objective(c, l, notices, mid, oid);
      group.events.add(e);
      const update = updates.get(oid);
      if (update && l.n - update.n <= 4 && !c.used.has(update.n)) c.link(e, update);
    } else {
      group.events.add(finishMission(c, l, notices, group, mid));
    }
  }
  for (const [key, g] of groups) {
    for (const { l, mid, oid } of g.markers) {
      const target =
        oid && [...g.events].find((e) => e.f.目标ID === oid && e.n >= l.n && e.f.阶段 === '新增目标');
      const f = put(
        {},
        {
          任务ID: mid,
          目标ID: oid,
          标记实体ID: field(l.s, 'markerEntityId'),
          生成器: field(l.s, 'generator name'),
          合约定义ID: field(l.s, 'contractDefinitionId'),
        },
      );
      if (target) {
        put(target.f, f);
        c.link(target, l);
      } else {
        g.events.add(
          c.add(
            l,
            'missionmarker',
            '合约任务',
            '目标标记',
            g.goals.get(oid) || g.code || '创建标记',
            { ...f, 阶段: '创建标记' },
            { mine: true },
          ),
        );
      }
    }
    const duration = g.start && g.end ? elapsed(g.start, g.end) : '';
    const result = g.end?.f.结果 || (g.end ? '已结束' : '');
    const summary = compact([g.name || g.code || '合约进度', result, duration]);
    if (g.end) {
      put(g.end.f, { 耗时: duration });
      g.end.text = summary;
      g.end.bad = result === '失败';
    }
    for (const e of g.events) {
      put(e.f, { 合约名: g.name, 内部代号: g.code, 目标: g.goals.get(e.f.目标ID) });
      if (e.kind === 'objective' && !e.cats.includes('HUD 通知')) {
        const target =
          e.f.目标 || (e.f.标记?.includes('OverallPhase') ? '整体阶段' : e.f.目标ID?.slice(0, 8));
        e.text = compact([target, e.text]);
      }
      if (e.f.任务ID) Object.assign(e, { group: key, label: '合约任务', unit: '项', summary });
    }
  }
  // 部分目标只有客户端标记和 HUD（如「前往」与「返回」），没有独立推送。
  for (const l of c.lines) {
    if (l.tag !== 'CMissionLogEntry::UpdateActiveObjective' || c.used.has(l.n)) continue;
    const id = l.s.match(/\bid=([^,\s]+)/)?.[1];
    if (!id) continue;
    for (let n = l.n + 1; n <= l.n + 6; n++) {
      const hud = notices.get(n);
      if (hud?.f.目标ID === id) {
        c.link(hud, l);
        break;
      }
    }
  }
}
