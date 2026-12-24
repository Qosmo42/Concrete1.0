const val = (s, re) => s.match(re)?.[1]?.trim() || '';
const parts = (...xs) => xs.filter(Boolean).join(' · ');
function profile(c, idx) {
  const l = c.lines[idx],
    series = {},
    f = {},
    steps = [];
  const e = c.add(l, 'profile', ['加载性能', '统计信息'], '性能快照', '关卡统计', f, { steps, series });
  let buckets = [];
  for (const row of c.lines.slice(idx + 1, idx + 20)) {
    const pair =
      /^\s*(Frames|Entities|Component Updates|Component Events|Memory \(\w+\)|Buckets|CPU \(\w+\)|GPU)\s*:\s*(.*)/.exec(
        row.s,
      );
    if (!pair) break;
    const [, name, stats] = pair;
    const labels = {
      Frames: '总帧数',
      Entities: '实体数',
      'Component Updates': '组件更新',
      'Component Events': '组件事件',
      'Memory (Committed)': '提交内存',
      'Memory (WorkingSet)': '工作集',
      'CPU (MainThread)': '主线程',
      'CPU (WholeFrame)': '整帧',
      GPU: 'GPU',
    };
    const key = labels[name] || name;
    c.link(e, row);
    const [avg, ...cells] = stats.split('|').map((x) => x.trim());
    if (name === 'Buckets') {
      buckets = cells.map((x) => (x === 'slower' ? '≥50ms' : x));
      continue;
    }
    f[key] = avg;
    if (cells.length) {
      series[key] = cells.map((v, i) => [buckets[i] || String(i), parseFloat(v)]);
      f[key + '帧时'] = series[key].map(([k, v]) => `${k} ${v}%`).join(' / ');
      f[key + ' FPS'] = val(avg, /([\d.]+) FPS/);
      f[key + '耗时'] = val(avg, /\(\s*([\d.]+ ms)\)/);
    }
    steps.push({ title: key, text: avg, n: row.n });
  }
  e.text =
    parts(
      f['整帧 FPS'] && `整帧 ${f['整帧 FPS']} FPS`,
      f.GPU耗时 && `GPU ${f.GPU耗时}`,
      f.总帧数 && f.总帧数 + ' 帧',
    ) || '统计中';
}

export function session(c) {
  const { lines, me, pid } = c;
  let start,
    hw,
    login,
    queue,
    shotRequest,
    lastShot,
    pu,
    quit,
    stages = [],
    pastMenu = false,
    lastShard = '',
    lastPopup,
    crash;
  const popups = new Map(),
    disconnects = new Map();
  const properties = [
    [/^Host CPU: (.+)/, 'CPU'],
    [/^Logical CPU Count: (\d+)/, '逻辑核心'],
    [/^(Windows .+)/, '系统'],
    [/^(\d+MB) physical memory installed/, '物理内存'],
    [/physical memory installed, (\d+MB) available/, '可用内存'],
    [/^Current display mode is (.+)/, '桌面分辨率'],
    [/Chosen Vulkan GPU Device \((.+?)\) Driver/, 'GPU'],
    [/Driver Version \(([^)]+)\)/, '驱动'],
    [/Vulkan API \(([^)]+)\)/, 'Vulkan'],
    [/^GPU: DedicatedVidMemMB = (\d+)/, '专用显存 MB'],
    [/^GPU: DLSS Support = (.+)/, 'DLSS 支持'],
    [/^(DLSS initialized successfully)/, 'DLSS 初始化'],
    [/^System language: (.+)/, '系统语言'],
  ];
  const startFields = [
    [/^Executable: .*?[\\/]([^\\/]+)[\\/]Bin64[\\/]/i, '分支'],
    [/^Branch: (.+)/, '版本分支'],
    [/^FileVersion: (.+)/, '文件版本'],
    [/^Changelist: (\d+)/, '构建'],
    [/^BuildDateStamp: (.+)/, '构建日期'],
    [/^Config: (.+)/, '配置'],
  ];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i],
      { s, tag, t, n } = l;
    if (c.used.has(n)) continue;
    if (
      !start &&
      /^(BackupNameAttachment=|Log started on |Built on |Executable: |Branch: |FileVersion: )/.test(s)
    ) {
      start = c.add(
        l,
        'start',
        '基础信息',
        '游戏启动',
        'Star Citizen',
        { 构建: val(s, /Build\((\d+)\)/), 启动标记: val(s, /Build\(\d+\) ([^"]+)/) },
        { mine: true },
      );
    }
    if (start && i < 500) {
      const found = startFields.find(([re]) => re.test(s));
      if (found) {
        start.f[found[1]] = val(s, found[0]);
        c.link(start, l);
        continue;
      }
      if (/^(Log started on|Built on|Running \d+ bit)/.test(s)) {
        c.link(start, l);
        continue;
      }
    }
    if (i < 1200 || /GPU: |DLSS initialized/.test(s)) {
      let found = false;
      for (const [re, key] of properties) {
        const value = val(s, re);
        if (!value) continue;
        hw ??= c.add(l, 'hardware', '硬件与渲染', '运行环境', '本机配置', {}, { steps: [], mine: true });
        hw.f[key] = key === 'DLSS 初始化' ? '成功（不代表已开启）' : value;
        hw.steps.push({ n, title: key, text: hw.f[key] });
        c.link(hw, l);
        found = true;
      }
      if (found) continue;
    }
    if (tag === 'ProcessingQueueJoined' || tag === 'ProcessingQueueHeartbeat') {
      if (!queue || tag === 'ProcessingQueueJoined')
        queue = c.add(l, 'queue', '账户相关', '登录排队', '等待登录服务', { 心跳: '0' }, { mine: true });
      if (tag === 'ProcessingQueueHeartbeat') {
        queue.f.心跳 = String(+queue.f.心跳 + 1);
        c.link(queue, l);
        queue.text = `收到 ${queue.f.心跳} 次心跳`;
      }
    } else if (tag === 'AccountLoginCharacterStatus_Character') {
      const name = val(s, /name\s+(\S+)/),
        state = val(s, /state (\w+)/);
      if (state && state !== 'STATE_CURRENT') {
        c.add(l, 'character', '账户相关', '角色记录', name, { 角色: name, 状态: state });
        continue;
      }
      if (login?.f.角色 === name && t - login.t < 2000) {
        c.link(login, l);
        continue;
      }
      login = c.add(
        l,
        'login',
        '账户相关',
        '角色登录',
        name || '当前角色',
        {
          角色: name || me,
          玩家ID: val(s, /geid (\d+)/) || pid,
          状态: state,
          账户ID: val(s, /accountId (\d+)/),
        },
        { mine: true },
      );
    } else if (tag === 'LoginCompleted' || tag === 'LoginFailed') {
      const bad = tag === 'LoginFailed';
      if (!login || bad)
        login = c.add(
          l,
          'login',
          '账户相关',
          bad ? '登录失败' : '登录完成',
          me || tag,
          {},
          { bad, mine: true },
        );
      login.f.登录结果 = bad ? '失败' : '成功';
      c.link(login, l);
      if (queue) {
        queue.f.等候 = `${((t - queue.t) / 1000).toFixed(2)} 秒`;
        queue = null;
      }
    } else if (tag === 'Join PU') {
      const shard = val(s, /shard\[(.*?)\]/i);
      const relation = shard && lastShard ? (lastShard === shard ? '与上次同一分片' : '分片已变更') : '';
      pu = c.add(
        l,
        'pu',
        ['服务器与网络', '基础信息'],
        '加入 PU',
        parts(shard, relation),
        {
          模式: 'PU',
          Shard: shard,
          分片关系: relation,
          端口: val(s, /port\[(\d+)\]/),
          地址: val(s, /address\[(.*?)\]/),
          地点ID: val(s, /locationId\[(.*?)\]/),
        },
        { mine: true },
      );
      if (shard) lastShard = shard;
      if (lastPopup) lastPopup.f.后续动作 = '再次加入 PU';
      lastPopup = null;
    } else if (tag === 'ContextEstablisherTaskFinished' || tag === 'CContextEstablisherStepStart') {
      stages.push(l);
    } else if (/Loading screen for .+? closed after [\d.]+ seconds/i.test(s)) {
      const map = val(s, /Loading screen for (.+?)\s*:/i),
        mode = val(s, /:\s*([^:]+?) closed after/i),
        time = val(s, /closed after ([\d.]+) seconds/i);
      const universe = /^pu$/i.test(map),
        menu = /frontend/i.test(map);
      const title = universe ? '进入宇宙' : menu ? (pastMenu ? '返回主菜单' : '加载主菜单') : '场景加载';
      if (menu) {
        pastMenu = true;
        if (lastPopup) lastPopup.f.后续动作 = '返回主菜单';
        lastPopup = null;
      }
      const steps = stages
        .filter((r) => r.tag === 'ContextEstablisherTaskFinished')
        .map((r) => ({
          n: r.n,
          title: val(r.s, /taskname="([^"]+)"/) || '阶段',
          ms: Number(val(r.s, /runningTime=([\d.]+)/)),
          runs: val(r.s, /numRuns=(\d+)/),
        }))
        .sort((a, b) => b.ms - a.ms);
      for (const step of steps) step.text = `${step.ms.toFixed(2)} 秒 · ${step.runs || '—'} 次运行`;
      const e = c.add(
        l,
        'load',
        ['基础信息', '加载性能'],
        title,
        parts(universe ? 'PU' : menu ? '前端' : map, `${time} 秒`, universe && pu?.f.分片关系),
        {
          模式: universe ? 'PU' : menu ? '主菜单' : map,
          地图: map,
          规则: mode,
          耗时: time + ' 秒',
          阶段数: steps.length,
          Shard: universe ? pu?.f.Shard : '',
        },
        { steps, mine: true },
      );
      for (const stage of stages) c.link(e, stage);
      stages = [];
    } else if (tag.includes('EALobbyStartMatchOffline')) {
      const mode = val(s, /Mode\[(?:GameMode\.)?([^\]]+)\]/),
        map = val(s, /Map\[([^\]]+)\]/),
        players = val(s, /Players\[(\d+)\]/);
      c.add(
        l,
        'arena',
        ['竞技场', '基础信息'],
        '离线开局',
        parts(mode === 'EA_FreeFlight' ? '自由飞行' : mode, map, players + ' 人'),
        { 模式: mode, 地图: map, 人数: players },
        { mine: true },
      );
    } else if (/r_GetScreenShot\s*=\s*1/i.test(s)) shotRequest = l;
    else if (/^ScreenShot:\s*/i.test(s)) {
      const path = s.replace(/^ScreenShot:\s*/i, '').trim(),
        name = path.split(/[\\/]/).pop();
      if (lastShot && path === lastShot.f.路径 && t - lastShot.t < 1000) {
        c.link(lastShot, l);
        continue;
      }
      const e = c.add(
        l,
        'shot',
        '截图',
        '截图保存',
        name,
        { 文件名: name, 路径: path },
        { mine: true, label: '截图连拍', unit: '张' },
      );
      if (shotRequest && t - shotRequest.t < 8000) c.link(e, shotRequest);
      shotRequest = null;
      if (lastShot && t - lastShot.t < 1500) e.group = lastShot.group ??= `shots:${lastShot.n}`;
      lastShot = e;
    } else if (s.includes('Level Profile Statistics')) profile(c, i);
    else if (tag.startsWith('Error Popup ')) {
      const code = val(s, /errorCode\s*=\s*([\w-]+)/i);
      if (tag.endsWith('Opened')) {
        const prior = disconnects.get(code);
        const e =
          prior && t - prior.t >= 0 && t - prior.t <= 8000
            ? prior
            : c.add(l, 'popup', '服务器与网络', '断线弹窗', '', { 错误码: code }, { bad: true, mine: true });
        if (e === prior) {
          e.kind = 'popup';
          e.title = '断线弹窗';
          e.f.断开行号 = String(e.n);
          e.t = t;
          e.n = n;
          c.link(e, l);
          disconnects.delete(code);
        }
        e.cats = ['服务器与网络', '错误与警告'];
        e.bad = true;
        e.f.状态 = '已打开';
        e.text = parts(`错误码 ${code}`, e.f.原因?.includes('player inactive') ? '长时间未操作' : e.f.原因);
        popups.set(code, e);
        lastPopup = e;
      } else if (popups.has(code)) {
        const e = popups.get(code);
        c.link(e, l);
        e.f.持续时间 = `${((t - e.t) / 1000).toFixed(2)} 秒`;
        e.f.状态 = '已关闭';
        e.text += ` · ${e.f.持续时间}`;
        popups.delete(code);
      }
    } else if (tag === 'Channel Disconnected' && /isRemote=1/.test(s)) {
      const reason = val(s, /reason="(.*?)"/),
        code = val(s, /cause=(\d+)/);
      const requested = /player requested disconnect/i.test(reason);
      const e = c.add(
        l,
        'disconnect',
        '服务器与网络',
        requested ? '主动断开' : '远端断开',
        requested ? parts('玩家请求断开连接', code) : parts(code, reason),
        { 原因: reason, 错误码: code, 模式: val(s, /gamerules="(.*?)"/) },
        { bad: !requested && reason !== 'DisconnectLight', mine: true },
      );
      disconnects.set(code, e);
    } else if (tag === 'Channel Process Disconnection') {
      const prev = disconnects.get(val(s, /cause=(\d+)/));
      if (prev && t - prev.t < 8000) c.link(prev, l);
    } else if (
      tag === 'SystemQuit' ||
      s.includes('CCIGBroker::FastShutdown') ||
      s.startsWith('System Fast Shutdown')
    ) {
      const code = val(s, /exitCode=(-?\d+)/);
      if (quit) {
        c.link(quit, l);
        if (/Fast\s*Shutdown/.test(s)) quit.f.快速关闭 = '是';
        continue;
      }
      const bad = !!code && code !== '0';
      quit = c.add(
        l,
        'quit',
        '基础信息',
        bad ? '异常退出' : code === '0' ? '正常退出' : '游戏关闭',
        code ? `退出码 ${code}` : '快速关闭',
        { 退出码: code, 原因: val(s, /reason=([^,]+)/), 原因码: val(s, /cause=(\d+)/) },
        { mine: true, bad },
      );
    } else if (/Cloud Imperium Games public crash handler|^Exception (?:code|error):/i.test(s)) {
      if (crash) {
        c.link(crash, l);
        continue;
      }
      const tail = lines.slice(Math.max(0, i - 55), i + 100);
      const f = { 时间来源: l.stamped ? '崩溃标记' : '最近时间戳' };
      const clues = tail.filter((x) =>
        /^(?:Process Memory Status|System Memory Status|Exception |Fatal error|Is .+:[ ]*(?:Yes|true)|GPU crash|Out of memory)|\[Fatal\]/i.test(
          x.s,
        ),
      );
      for (const x of clues) {
        const [key, ...v] = x.s.split(':');
        f[key.replace('Process Memory Status', '进程内存').replace('System Memory Status', '系统内存')] =
          v.join(':').trim() || x.s;
      }
      f.错误摘要 = clues.find((x) => !x.s.includes('Memory Status'))?.s || '未记录明确原因';
      crash = c.add(l, 'crash', ['游戏崩溃', '错误与警告'], '游戏崩溃', f.错误摘要, f, {
        mine: true,
        bad: true,
      });
      for (const x of clues) c.link(crash, x);
      for (const x of lines.slice(i + 1)) {
        if (x.stamped) break;
        c.link(crash, x);
      }
    }
  }
  if (start) {
    start.f.版本 = val(start.f.版本分支 || '', /(\d+\.\d+\.\d+.*)/) || start.f.文件版本;
    start.text =
      parts(
        [start.f.分支, start.f.版本].filter(Boolean).join(' '),
        start.f.构建 && 'Build ' + start.f.构建,
      ) || 'Star Citizen';
  }
  if (hw)
    hw.text = parts(
      hw.f.GPU,
      hw.f.CPU?.replace(/\([RTM]+\)/g, ''),
      hw.f.物理内存 && Math.round(parseInt(hw.f.物理内存) / 1024) + ' GB',
    );
}
