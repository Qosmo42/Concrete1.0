/**
 * actions.js —— 动作执行层（对标星露谷 GameActions.cs）
 *
 * 核心教训（来自星露谷插件为什么「动作连贯」）：
 *  1. **动作是语义化的复合体**：不是「向前走一格」，而是 `goto(x,z)` 一直走到为止；
 *     不是「砍一下」，而是 `fell()` 把整棵树砍倒并捡起。
 *  2. **每个动作自己管时序**：内部 await 到完成或超时，外部不需要 sleep。
 *  3. **返回一句话结果**：成功以「成功：」开头，失败以「失败：」开头并说明原因和补救建议。
 *     上层（模型）只看这一句话决定下一步，思考链就短。
 */

// mineflayer-pathfinder 是 CommonJS：具名导出只有 Movements/pathfinder，
// goals 在默认导出上。直接 `import { goals }` 会在 ESM 下抛 SyntaxError（踩过）。
import pf from 'mineflayer-pathfinder'
import { shortName, mobThreat } from './world.js'
import { chooseTool, describeDig, digSafety, kindName, parseTool, requiredTool, TIER } from './tools.js'
import { diagnoseSmelt, fuelNeeded, FUEL_MAP, smeltableInInventory, smeltableNames, smeltResultOf } from './smelt.js'

const { goals, Movements } = pf

/**
 * 方向 → yaw。
 * ⚠ 这张表是**实测**出来的（2026-11-29：逐个方向 look 之后走 1 秒，看坐标变化）：
 *
 *     yaw = 0      → z 减小 → 往北（-z）
 *     yaw = π      → z 增大 → 往南（+z）
 *     yaw = -π/2   → x 增大 → 往东（+x）
 *     yaw = +π/2   → x 减小 → 往西（-x）
 *
 * 实测记录（起点 z=330.5）：
 *     look north(yaw=3.142) 之后走 1 秒 → z=334.09（变大）
 *     look south(yaw=0)     之后走 1 秒 → z=326.44（变小）
 *     look east(yaw=-1.571) 之后走 1 秒 → x=324.56（变大）
 *     look west(yaw=1.571)  之后走 1 秒 → x=316.32（变小）
 *
 * 结论：yaw=0 朝北，yaw 增大朝南。**和「yaw 越大越朝北」的直觉相反**，
 * 我按直觉写反过一次（look north 之后 bot 往南走），所以把实测值钉在这里。
 */
const DIR_YAW = { north: 0, south: Math.PI, east: -Math.PI / 2, west: Math.PI / 2 }

export const ok = (msg) => '成功：' + msg
export const fail = (msg) => '失败：' + msg

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function createActions(bot, hooks = {}) {
  /**
   * 「有没有玩家刚说话」的检查函数，由 bot.js 注入（messaging.js 的 messenger）。
   * 长动作（mine/chop/goto/tunnel…）在每个循环迭代里调它 ——
   * 一有消息就中止，这就是规则 ② 的实现点：
   *   正在跑类型 2 → **做完当前这一步**（当前那个方块挖完）→ 中止 →
   *   输出「进行到哪 + 消息」。
   * 没注入时永远返回 false（等于关闭这个功能），方便单测。
   */
  const hasIncomingMessage = typeof hooks.hasIncomingMessage === 'function'
    ? hooks.hasIncomingMessage
    : () => false

  /**
   * 把待投递的玩家发言取出来（消费掉）。没注入时返回空数组。
   * wait 用它把「有人说话了」和「说了什么」一次给全，省掉一轮往返。
   */
  const takeMessages = typeof hooks.takeMessages === 'function'
    ? hooks.takeMessages
    : () => []

  /** 格式化消息列表（💬 玩家 / ·【游戏内】系统事件） */
  const formatMessages = typeof hooks.formatMessages === 'function'
    ? hooks.formatMessages
    : (list) => list.map((m) => `💬 ${m.who}：${m.text}`).join('\n')

  /**
   * 把「挖到什么」的统计格式化成一行：`铁矿×3 + 圆石×5`
   * 空的时候给一句人话，别留空白让调用方猜。
   */
  const formatKinds = (kinds) => {
    const parts = Object.entries(kinds ?? {})
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1]) // 多的排前面
      .map(([n, c]) => `${shortName(n)}×${c}`)
    return parts.length ? parts.join(' + ') : '什么都没挖到'
  }

  /**
   * 「我死了」的信号。
   *
   * 🔴 2026-12-02 使用者指出的场景：
   *    在远处挖矿被怪打死 → 复活回出生点 → **但 mine 还在跑** →
   *    它老老实实跑回那个矿洞继续挖（路上可能又死一次）,
   *    而且挖到的东西也带不回去了（死的时候已经掉在原地）。
   *
   * 根因：死亡时 bot.js 只 `pushEvent` + `/respawn`，从没通知动作层。
   * 动作层只看 `token.cancelled`（只有 stop 才置位），所以死完继续干。
   *
   * 做法：死一次就 +1，长动作记住「我开始时的计数」，一旦变了就中止。
   * 用计数而不是布尔值，是为了只中断**在自己执行期间**发生的死亡，
   * 不会误伤后续的新动作。
   */
  let deathSeq = 0
  const noteDeath = () => { deathSeq++ }
  const deathMark = () => deathSeq

  /**
   * 长动作循环里用：该不该停下来？
   *   · stop() 置位取消令牌 → 停
   *   · 玩家说话了 → 也停（规则 ②：做完当前这一步就中止）
   *   · **我死了** → 立刻停（token.deathAt 记录动作开始时的死亡计数）
   *
   * 注意粒度：调用方应当在**一个最小单位动作完成后**调它
   * （比如 mine 挖完一个方块、chop 砍完一段木头），而不是挖一半就砍断，
   * 否则会留下 "Digging aborted" 那种半截状态。
   * 但「死亡」例外 —— 那是硬中断，没必要把当前这一步做完。
   */
  const shouldStop = (token) => !!(
    token?.cancelled
    || hasIncomingMessage()
    || (token?.deathAt !== undefined && token.deathAt !== deathSeq)
  )

  /** 这个动作是不是因为「死了」而中断的（用于给调用方一句准确的话） */
  const diedDuring = (token) => token?.deathAt !== undefined && token.deathAt !== deathSeq
  // blockAt / lookAt 需要 Vec3 实例（内部会调 pos.floored()），传普通对象会抛
  // "pos.floored is not a function"（踩过）。
  const vec = (x, y, z) => new bot.entity.position.constructor(x, y, z)

  let busy = null // 当前长短动作的名字，防重入
  let cancelToken = { cancelled: false } // 取消令牌：stop() 置位后长循环自动退出

  /**
   * 持续型任务（跟随）：**不占 busy**，允许随时被打断或替换。
   *
   * 🔴 2026-12-01 使用者反馈的架构问题：
   *    「我让你跟随，跟随中我说别跟了去挖矿，你还卡在跟随里收不到消息，
   *      也不能主动结束，会一直跟到超时」。
   *   根因：follow 原来在 guard 里跑一个 120 秒的 while 循环 ——
   *     · busy 被占住，任何新动作都被拒
   *     · 工具调用不返回，我在那 120 秒里完全失联
   *   正解：**跟随不需要循环**。mineflayer 的 pathfinder 设了 GoalFollow 之后
   *   自己会一直跟着走。所以 follow 设完 goal 就立刻返回，
   *   把「正在跟随」记成一个持续态；直到：
   *     · 你发新动作（自动结束跟随）
   *     · stop
   *     · 目标离开
   */
  let persistent = null // { kind: 'follow', target, since, describe }

  /**
   * 跟随期间的「玩家发言」守护：每 500ms 看一眼，有消息就停。
   *
   * follow 本身是设完 goal 就返回（不占 busy），所以没有循环可以检查。
   * 但使用者 2026-12-01 明确要求 follow 属于「立刻打断」类 ——
   * 你说话，bot 就该停下听，而不是继续跟着你满地图跑。
   * 所以用一个轻量定时器：跟随期间一旦有消息，立刻 setGoal(null) 并清 persistent。
   * 定时器在 endPersistent() 里统一清掉，不会泄漏。
   */
  let followWatch = null
  const startFollowWatch = () => {
    stopFollowWatch()
    followWatch = setInterval(() => {
      if (!persistent) { stopFollowWatch(); return }
      if (!hasIncomingMessage()) return
      // 有人说话 → 停止跟随（消息由调用方在下次工具调用时看到）
      const p = persistent
      persistent = null
      try { bot.pathfinder?.setGoal(null) } catch { /* 没在寻路 */ }
      try { bot.clearControlStates?.() } catch { /* 同上 */ }
      stopFollowWatch()
      void p
    }, 500)
  }
  const stopFollowWatch = () => {
    if (followWatch) { clearInterval(followWatch); followWatch = null }
  }

  /** 结束持续型任务（被新动作/stop 调用） */
  const endPersistent = (why) => {
    stopFollowWatch()
    if (!persistent) return null
    const p = persistent
    persistent = null
    try { bot.pathfinder?.setGoal(null) } catch { /* 没在寻路 */ }
    return `${p.describe} 已结束${why ? `（${why}）` : ''}`
  }

  /** 当前有没有在持续做什么（给 status / 动作回显用） */
  const persistentInfo = () => {
    if (!persistent) return null
    return {
      kind: persistent.kind,
      target: persistent.target,
      forSeconds: Math.round((Date.now() - persistent.since) / 1000),
      describe: persistent.describe,
    }
  }

  /**
   * 穿门兜底函数的引用。
   * 为什么用变量中转：goTo 定义在前面、walkThroughDoor 定义在后面，
   * 而 goTo 运行时要调它。直接引用会撞 TDZ（const 还没初始化）。
   * 在 createActions 末尾把 doorWalker 指向 walkThroughDoor 即可。
   */
  let doorWalker = null
  let doorFinder = null

  /**
   * 建筑保护区域：{[名称]: {x1,y1,z1,x2,y2,z2, note}}
   * 目的是「别把自己盖的房子挖了」——AI 挖矿/清理时很容易顺手把墙挖穿。
   * 拦截点放在 digInner / placeInner 的最前面，所以 chop / mine / tunnel / line
   * 这些复合动作也会被一起挡住（它们都走这两个函数）。
   */
  const protectedZones = new Map()

  /** 这个坐标是否在受保护区域里；是则返回区域名 */
  const protectedBy = (x, y, z) => {
    for (const [name, z2] of protectedZones) {
      if (x >= Math.min(z2.x1, z2.x2) && x <= Math.max(z2.x1, z2.x2)
        && y >= Math.min(z2.y1, z2.y2) && y <= Math.max(z2.y1, z2.y2)
        && z >= Math.min(z2.z1, z2.z2) && z <= Math.max(z2.z1, z2.z2)) return name
    }
    return null
  }

  /** 统一包装：防重入 + 超时 + 取消 + 异常兜底 */
  const guard = async (name, ms, fn) => {
    if (busy) return fail(`${busy} 还在进行中，等它做完再发新动作`)
    if (!bot.entity) return fail('还没进入世界')
    // 有新动作来了 → 自动结束「跟随」这类持续任务。
    // 这就是「跟随中让我去挖矿，应该立刻不跟了」的实现点。
    const endedNote = endPersistent(`开始执行 ${name}`)
    // 每次新动作重置令牌。deathAt 记下「动作开始时死了几次」——
    // 动作执行期间如果这个数变了，说明我中途死了，长循环会立刻中止。
    cancelToken = { cancelled: false, deathAt: deathSeq }
    busy = name
    const token = cancelToken           // 闭包捕获本次令牌
    try {
      const out = await Promise.race([
        fn(token),
        sleep(ms).then(() => { throw new Error(`动作超时（${Math.round(ms / 1000)}秒）`) }),
      ])
      // 如果刚才顺手结束了跟随，把这个信息带给调用方（别让它悄悄消失）
      return endedNote && typeof out === 'string' ? `${out}\n（${endedNote}）` : out
    } catch (e) {
      const m = String(e?.message ?? e)
      // 🔴 动作因「玩家说话」而中止时，把消息**直接带在这次返回里**。
      //    以前只说「已被 stop 中止」或干脆只说超时，调用方还得再调一次 pos 才知道说了什么 ——
      //    多跑一轮，中间还可能被别的事打断。
      const pending = hasIncomingMessage() ? (() => { try { return takeMessages() } catch { return [] } })() : []
      if (pending.length) {
        return ok(`${name} 被你的消息打断（还没做完）\n\n${formatMessages(pending)}`)
      }
      if (token.cancelled) return fail(`${name} 已被 stop 中止`)
      if (/超时/.test(m)) return fail(`${name} ${m}，可能被挡住了；试试 stop 后再来，或换个目标`)
      return fail(`${name} 出错：${m}`)
    } finally {
      busy = null
      // 🔴 收尾时**必须停掉寻路**。
      //    原来只清 busy 不停 pathfinder，于是动作失败/超时后寻路还在后台跑，
      //    bot 会自己飘走几十格 —— 实测「chop 报找不到树，但人已经从 -45,64,19
      //    跑到 -39,72,66 了」，下一轮又在错的位置找树，越跑越偏。
      try { bot.pathfinder?.setGoal(null) } catch { /* 没在寻路就算了 */ }
      try { bot.clearControlStates?.() } catch { /* 同上 */ }
    }
  }

  // ───────────────────────── 移动 ─────────────────────────

  /**
   * 配 pathfinder。
   *
   * 🔴 这里绕开了 mineflayer-pathfinder 的三个真实坑（2026-11-29 逐层查证）：
   *
   *   坑 ①：`openable` 集合只收**栅栏门**（源码用 `name.includes('gate')` 过滤），
   *          木门一个都不收；而且紧跟一行硬编码 `this.canOpenDoors = false`，
   *          注释写着 "Causes issues"。→ 关着的木门永远被当成实心墙。
   *
   *   坑 ②：即使门**开着**，`getBlock()` 里仍是
   *          `b.physical = b.boundingBox === 'block'` —— 而 mineflayer 的
   *          prismarine-block 对门这类「有形状但不是整块」的方块，boundingBox
   *          一律返回 'block'（实测：门开着时 shapes 变成 [0,0,0,0.1875,1,1]，
   *          薄成 3/16 格，但 boundingBox 依旧是 "block"）。
   *          于是开着的门仍然 physical=true → safeOrBreak 判定「必须挖开才能过」，
   *          而门又挖不动（canDigBlock 对门的判定）→ 边被剪掉 → **走不过去**。
   *          这就是使用者说的「门开着 bot 也检测为不可通过」的真正根因。
   *
   *   坑 ③：`b.safe` 只认 boundingBox==='empty'，同样漏掉「开着的门」。
   *
   * 解法：不指望上游修，我们自己**在 Movements 实例上打补丁** ——
   *   改写 getBlock，把「已经开着的门/栅栏门/活板门」强制标成 safe + 非物理，
   *   同时把各类门加进 openable（关着的门允许寻路时开门通过）。
   * 这样 pathfinder 规划出来的路本来就走得通，不再靠事后哄。
   */
  const patchMovementsForDoors = (m) => {
    const isDoorLike = (name) => typeof name === 'string'
      && /(_door|_fence_gate|_trapdoor)$/.test(name) && !name.startsWith('iron_')

    // ① 把门补进 openable（关着的门：允许「打开它再走过去」）
    for (const name of Object.keys(bot.registry.blocksByName)) {
      if (isDoorLike(name)) m.openable.add(bot.registry.blocksByName[name].id)
    }

    // ② 改写 getBlock：开着的门当成可通行
    const origGetBlock = m.getBlock.bind(m)
    m.getBlock = function patchedGetBlock(pos, dx, dy, dz) {
      const b = origGetBlock(pos, dx, dy, dz)
      if (!b || !b.name) return b
      if (!isDoorLike(b.name)) return b
      const props = b.getProperties?.() ?? {}
      const isOpen = props.open === true
      if (isOpen) {
        // 开着的门：可以站进去、可以穿过去。
        // ⚠ 只把 safe/physical 改对还不够 —— pathfinder 会用 shapes 推「这一格有多高」，
        //   门开着时 shapes 仍是高 1，于是算出「站到 y+1」的走法，
        //   规划出一条**爬上门框**的路线（实测：路线里出现 y=71 的节点），执行时卡死。
        b.safe = true
        b.physical = false
        b.openable = false
        b.shapes = []
        b.boundingBox = 'empty'
        b.height = pos.y + dy
      } else {
        b.openable = true
        b.safe = false
        b.physical = true
      }
      return b
    }

    // ③ 改写 getMoveJumpUp：**别为了穿过一扇开着的门去垫方块跳上去**
    //    上游逻辑里 `if (!blockC.physical)` 成立（门不物理）就会走「垫方块往上爬」分支，
    //    给门那一格算出 y+1 的走法 —— 平地过门根本不需要爬，这条边是纯噪音，
    //    而且会抢在「直着走过去」前面被选中（实测路线第一跳就是 y=71）。
    //    这里遇到「目标格是开着的门」就直接把这条边丢掉。
    const origJumpUp = m.getMoveJumpUp.bind(m)
    m.getMoveJumpUp = function patchedJumpUp(node, dir, neighbors) {
      const target = origGetBlock(node, dir.x, 0, dir.z)
      if (target && isDoorLike(target.name) && (target.getProperties?.() ?? {}).open === true) {
        return // 开着的门：直接穿过去就行，不需要跳上去
      }
      return origJumpUp(node, dir, neighbors)
    }
    return m
  }

  const setupMovements = (opts = {}) => {
    const m = new Movements(bot)
    m.canDig = opts.canDig ?? false
    m.allow1by1towers = opts.tower ?? false
    m.allowParkour = true
    m.allowSprinting = true
    m.canOpenDoors = true
    patchMovementsForDoors(m)
    // 允许用背包里的方块垫脚
    if (opts.tower) {
      m.scafoldingBlocks = bot.inventory.items()
        .filter((i) => /planks|dirt|cobblestone|stone|netherrack/.test(i.name) && !/ore/.test(i.name))
        .map((i) => i.type)
    }
    bot.pathfinder.setMovements(m)
    return m
  }

  /** 门是不是关着的（木门/栅栏门/活板门，铁门点不开所以不算） */
  const isClosedDoor = (b) => {
    if (!b || !b.name) return false
    if (!/(_door|_fence_gate|_trapdoor)$/.test(b.name)) return false
    if (b.name.startsWith('iron_')) return false
    const props = b.getProperties?.() ?? {}
    return props.open !== true
  }

  /** 打开身边关着的门（走到门口卡住时调用） */
  const openNearbyDoors = async () => {
    let opened = 0
    const me = bot.entity.position
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = -1; dy <= 2; dy++) {
          const b = bot.blockAt(vec(Math.floor(me.x) + dx, Math.floor(me.y) + dy, Math.floor(me.z) + dz))
          if (!isClosedDoor(b)) continue
          try {
            await bot.activateBlock(b)
            opened++
            await sleep(180)
          } catch { /* 这扇开不了就算了 */ }
        }
      }
    }
    return opened
  }

  /**
   * 走到某个坐标。四级降级（对标旧手册那套脚本逻辑，但更严）：
   *   ① 直接寻路（会绕路、会跳、会开门）
   *   ② 卡住了就开身边关着的门，再试
   *   ③ 还不行就允许垫方块
   *   ④ 明确给了 dig=true 才允许挖穿
   *   ⑤ 实在不行**如实报失败**，绝不谎报到达
   *
   * 🔴 这里修掉的是最危险的一个假成功：pathfinder.goto() 走不过去时**不一定抛错**，
   *   旧代码无条件 return ok('到达 …')，于是一个字没动也报成功
   *   （实测复现：目标 (0,60,48)、人还在 (0,60,43)，却回「成功：到达 (0,60,43)」）。
   *   现在每次都核验真实位移，没到就是没到。
   */
  /**
   * goTo / goto：智能移动（原 smartGoto 合并进来）
   *  ① 水中自动游岸
   *  ② 高度差 >10 且目标更高时先垫脚
   *  ③ pathfinder 失败时自动重试（允许垫脚）
   *  ④ 还失败则允许挖穿重试一次
   *  ⑤ 超时 / 被挡后如实报告（水中/空中/脚下虚空都会单独提示）
   */
  /**
   * goTo / goto：智能移动。
   *
   * 2026-11-30 重新打磨门/垫方块/挖穿的优先级，解决三个反馈：
   *   1.「门打开就是出不去」—— pathfinder 的 A* 规划层面认为开着的门等同空地，
   *      但 mineflayer 的物理碰撞层面，开着的门仍然占着半格实体（门板厚度），
   *      bot 笔直走向格子中心会撞上没让开的那一半，A* 不知道这件事，
   *      所以「规划成功」但「执行卡死」。这是本质上的规划-执行不一致，
   *      不是哪个参数没调对。 walkThroughDoor 现在改成「实测探路」而不是
   *      算几何公式猜哪一半是空的——公式对不同门朝向/变种总有算错的边界，
   *      实际挪过去试一下永远是对的。
   *   2.「平地上垫方块」—— 旧版只要「没到」就無条件升级到垫方块，
   *      但平地走不通的最常见原因是门卡住，不是缺地基。现在垫方块前
   *      先粗判「落脚点是否真的有高度缺口」，没缺口 且 附近有门没处理
   *      就不垫，先去处理门。
   *   3.「有门也要挖玻璃」—— 挖穿是最后手段，执行前再确认一次附近
   *      真的没有门可用；有门就该走门，不该毁房子。
   *
   * 另外：附近明确有门时，第一轮直接寻路只给 15 秒而不是 45 秒——
   * 门卡住是最常见情况，没必要让 AI 空等一轮完整超时才轮到门逻辑，
   * 这是「别让 AI 一直费脑子」的核心：早判断、早分流。
   */
  const goTo = (x, y, z, opts = {}) => {
    const tx = Number(x), tz = Number(z)
    const ty = (y === null || y === undefined || y === '') ? null : Number(y)
    if ([tx, tz].some((v) => Number.isNaN(v)) || (ty !== null && Number.isNaN(ty))) {
      return `失败：坐标不合法（x=${x} y=${y} z=${z}）`
    }
    const range = Math.max(0, Math.min(8, Number(opts.range ?? 1)))
    const goalOf = () => (ty === null
      ? new goals.GoalNearXZ(tx, tz, range)
      : new goals.GoalNear(tx, ty, tz, range))
    const distOf = () => {
      const p = bot.entity.position
      return ty === null
        ? Math.hypot(p.x - tx, p.z - tz)
        : Math.hypot(p.x - tx, p.y - ty, p.z - tz)
    }

    // 🔴 整个 goTo 开始时的死亡计数。attempt 内部也记了一份，但外层
    //    （判断「是不是死于途中」）要用这个，否则 ReferenceError。
    const deathAtStart = deathMark()

    const attempt = async (label, mvOpts, ms) => {
      const start = bot.entity.position.clone()
      setupMovements(mvOpts)
      let err = null
      let timedOut = false

      /**
       * 「玩家说话」的轮询器：**寻路属于立刻打断类**。
       * 使用者 2026-12-01 定：goto / sleep（本质是寻路）/ follow / wait 这些
       * 不遵循「做完当前一步」，而是消息一到**立刻**掐断 —— 因为它们没有
       * 「当前这一步」的概念：寻路的“一步”是 1/20 秒，等它做完等于没打断。
       *
       * 做法：每 250ms 看一眼队列；一有消息就 setGoal(null) 把寻路切断，
       * 让上面那个 await 立刻返回（pathfinder 被清目标后会 reject/结束）。
       * 250ms 是响应速度和开销的折中 —— 再快就是白烧 CPU。
       */
      let interrupted = false
      const deathAtAttempt = deathMark()
      let msgOnInterrupt = null
      const watch = setInterval(() => {
        // 有人说话 或 我死了 —— 两种都要立刻掐断寻路
        const died = deathMark() !== deathAtAttempt
        const chatted = hasIncomingMessage()
        if (!chatted && !died) return
        interrupted = true
        // 🔴 顺手把消息取出来：调用方要在**这次**返回里就看到「你说了什么」，
        //    而不是得再调一次 pos 才知道 —— 那样多跑一轮，而且中间可能又被别的事打断。
        if (chatted) { try { msgOnInterrupt = takeMessages() } catch { /* 取不到就算了 */ } }
        try { bot.pathfinder.setGoal(null) } catch { /* 没在寻路 */ }
        try { bot.clearControlStates?.() } catch { /* 同上 */ }
        clearInterval(watch)
      }, 250)

      /**
       * 🔴 「卡死看门狗」。
       * 实测问题：bot 卡在方块边缘/门框上时，pathfinder 的 goto **既不 resolve 也不 reject**，
       * 就那么挂着 —— 表现是「卡在某个地方，得管理员打它一下才继续走」。
       * 而外面 45 秒的 sleep 超时虽然最终会到，但那 45 秒里什么都没发生。
       *
       * 这里每 2 秒比较一次位移：如果连续 3 次（约 6 秒）几乎没动，就判定卡死，
       * 主动 setGoal(null) 让它返回，交给外层降级逻辑（开门/垫方块/挖穿）去处理。
       */
      let stuck = false
      let lastPos = bot.entity.position.clone()
      let stillCount = 0
      const watchdog = setInterval(() => {
        const p = bot.entity.position
        if (p.distanceTo(lastPos) < 0.15) stillCount++
        else { stillCount = 0; lastPos = p.clone() }
        if (stillCount >= 3) {
          stuck = true
          try { bot.pathfinder.setGoal(null) } catch { /* 没在寻路 */ }
          try { bot.clearControlStates?.() } catch { /* 同上 */ }
          clearInterval(watchdog)
        }
      }, 2000)

      try {
        await Promise.race([
          bot.pathfinder.goto(goalOf()),
          sleep(ms).then(() => { timedOut = true; err = new Error('超时') }),
        ])
      } catch (e) { err = e } finally { clearInterval(watch); clearInterval(watchdog) }
      if (err || interrupted || stuck) { try { bot.pathfinder.setGoal(null) } catch {} }
      return {
        label,
        moved: start.distanceTo(bot.entity.position),
        left: distOf(),
        error: err,
        timedOut,
        interrupted,
        stuck,
        messages: msgOnInterrupt,
      }
    }

    /**
     * 「被打断」的统一收尾。**消息直接带在这次返回里**，调用方不用再调一次 pos。
     * 抽成函数是因为降级链上多个点都可能被打断，都要走同一套说法。
     */
    const reportInterrupt = (r) => {
      const p2 = bot.entity.position
      const at = `(${Math.floor(p2.x)},${Math.floor(p2.y)},${Math.floor(p2.z)})`
      // 死于途中：位置已经是出生点，别再报「还差多少格」误导调用方
      if (deathMark() !== deathAtStart) {
        return ok(`goto 被打断了 —— **我死了**，已经复活到 ${at}`
          + `\n目标 (${tx},${ty ?? '任意'},${tz}) 没走到，装备可能也掉在原地了`)
      }
      const msgBlock = r?.messages?.length
        ? `\n\n${formatMessages(r.messages)}`
        : ''
      return ok(`goto 被打断（你说话了），已走到 ${at}，离目标还差 ${(r?.left ?? 0).toFixed(1)} 格${msgBlock}`)
    }

    /** 「卡住了」的统一收尾：这不是「走不到」，是 pathfinder 挂住，需要换打法 */
    const reportStuck = (r) => {
      const p2 = bot.entity.position
      const at = `(${Math.floor(p2.x)},${Math.floor(p2.y)},${Math.floor(p2.z)})`
      return fail(`goto 卡住了：连续 6 秒没挪动，停在 ${at}，离目标还差 ${(r?.left ?? 0).toFixed(1)} 格`
        + `\n常见原因：卡在方块边缘/门框/半格台阶上。可以试：`
        + `\n  · wander 1（随便走一步脱困）再 goto`
        + `\n  · gate 看是不是门挡着`
        + `\n  · pillar 1（垫高一层）再 goto`
        + `\n  · cmd 传 "tp ${bot.username} ${tx} ${ty ?? Math.floor(p2.y)} ${tz}" 直接传送`)
    }

    /** 附近（半径 5）有没有门（任意开关状态），决定第一刀怎么下 */
    const hasDoorNearby = (radius = 5) => {
      try {
        const me = bot.entity.position
        for (let dx = -radius; dx <= radius; dx++) {
          for (let dz = -radius; dz <= radius; dz++) {
            const b = bot.blockAt(vec(Math.floor(me.x) + dx, Math.floor(me.y), Math.floor(me.z) + dz))
            if (b && /(_door|_fence_gate)$/.test(b.name) && !b.name.startsWith('iron_')) return true
          }
        }
      } catch {}
      return false
    }

    /** 粗判「往目标方向走一步，落脚点是否真的缺地基」，不是「没到就垫」 */
    const reallyNeedsHeight = () => {
      try {
        const p = bot.entity.position
        const dx = Math.sign(tx - p.x), dz = Math.sign(tz - p.z)
        const foot = bot.blockAt(vec(Math.floor(p.x) + dx, Math.floor(p.y) - 1, Math.floor(p.z) + dz))
        return !foot || foot.boundingBox !== 'block'
      } catch { return true } // 判断不出来就不拦，保留旧行为兜底
    }

    /** 开门 + 穿门一条龙，返回是否有实质进展 */
    const handleDoor = async (searchRadius = [4, 6]) => {
      await openNearbyDoors()
      if (!doorWalker || !doorFinder) return false
      let door = null
      for (const r of searchRadius) {
        door = doorFinder(r, { x: tx, z: tz })
        if (door) break
      }
      if (!door) return false
      const before = bot.entity.position.clone()
      const res = await doorWalker(door)
      const gained = before.distanceTo(bot.entity.position)
      return res.ok || gained > 0.5
    }

    return guard('goto', 240000, async (token) => {
      if (!bot.entity) return fail('还没进入世界')

      // ① 水中：先跳出来，找岸边
      if (bot.entity.isInWater) {
        bot.setControlState('jump', true)
        await sleep(1500)
        bot.setControlState('jump', false)
        if (bot.entity.isInWater) {
          const me2 = bot.entity.position
          for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
            const b = bot.blockAt(vec(Math.floor(me2.x)+dx*2, Math.floor(me2.y), Math.floor(me2.z)+dz*2))
            if (b && b.name !== 'water' && b.name !== 'air') {
              setupMovements({ canDig: false })
              await bot.pathfinder.goto(
                new goals.GoalNear(Math.floor(me2.x)+dx*2, Math.floor(me2.y), Math.floor(me2.z)+dz*2, 1)
              ).catch(() => {})
              await sleep(500)
              break
            }
          }
        }
      }
      if (token.cancelled) return fail('已被 stop 中止')

      // ② 高度差大：先水平靠近再垫脚（只在明确指定 y 且差距大时触发，不会误伤平地场景）
      if (ty !== null && (ty - bot.entity.position.y) > 10) {
        await bot.pathfinder.goto(new goals.GoalNearXZ(tx, tz, 3)).catch(() => {})
        if (distOf() > range + 1.2) {
          const pillarN = Math.min(8, Math.ceil((ty - bot.entity.position.y) / 2))
          await pillar(pillarN)
        }
      }
      if (token.cancelled) return fail('已被 stop 中止')

      const start = bot.entity.position.clone()
      const nearDoor = hasDoorNearby()

      // ③ 直接寻路：附近有门就先只探 15 秒（门卡住是最常见情况，不值得空等 45 秒），
      //    没有门就正常给 45 秒
      let r = await attempt(nearDoor ? '直接寻路（探测）' : '直接寻路', { canDig: false, tower: false }, nearDoor ? 15000 : 45000)

      // 🔴 被打断/卡死/死亡后**立刻收手**，不要继续往下降级。
      //    实测问题：第一次 attempt 被玩家发言打断后，代码还是往下走门处理、
      //    垫方块、挖穿…… 每一级都会覆盖 r，把 interrupted/messages 丢掉，
      //    最后报一个「没能走到」，玩家的话也丢了 —— 而且白白多跑几十秒。
      if (r.interrupted || deathMark() !== deathAtStart) {
        return reportInterrupt(r)
      }
      // 卡死：先脱困一次，还不行就如实报「卡住了」（不是「走不到」）
      if (r.stuck && !token.cancelled) {
        try {
          const dirs = ['forward', 'back', 'left', 'right']
          const d = dirs[Math.floor(Math.random() * dirs.length)]
          bot.setControlState(d, true)
          bot.setControlState('jump', true)
          await sleep(600)
          bot.setControlState('jump', false)
          bot.setControlState(d, false)
          await sleep(300)
        } catch { /* 脱困失败就照常往下走 */ }
        // 脱困后再试一次；还卡就直接报「卡住了」
        r = await attempt('脱困后重试', { canDig: false, tower: false }, 20000)
        if (r.interrupted || deathMark() !== deathAtStart) return reportInterrupt(r)
        if (r.stuck) return reportStuck(r)
      }

      // ④ 门处理：开门 + 穿门一条龙（覆盖「关着没开」和「开着走不过去」两种情况）
      if (r.left > range + 1.2 && (nearDoor || doorWalker)) {
        const handled = await handleDoor([4, 6])
        if (handled) {
          r = { label: '穿门', moved: start.distanceTo(bot.entity.position), left: distOf(), error: null }
          if (distOf() > range + 1.2) {
            const r2 = await attempt('穿门后继续寻路', { canDig: false, tower: false }, 45000)
            if (r2.left < r.left) r = r2
          }
        }
      }

      // ⑤ 门处理完还没到：再给一次完整的直接寻路（覆盖「探测阶段 15 秒不够、但其实没有门挡着」的情况）
      if (r.left > range + 1.2 && nearDoor) {
        const r2 = await attempt('直接寻路（完整）', { canDig: false, tower: false }, 45000)
        if (r2.left < r.left) r = r2
      }

      // ⑥ 垫方块：只在「真的缺地基」时做，且附近没有门还没处理——
      //    平地上走不通几乎不是缺方块，瞎垫只会堆满自己家地板
      if (r.left > range + 1.2 && opts.tower !== false) {
        const stillHasDoor = doorFinder ? !!doorFinder(5, { x: tx, z: tz }) : false
        if (reallyNeedsHeight() || !stillHasDoor) {
          const r2 = await attempt('垫方块', { canDig: false, tower: true }, 45000)
          if (r2.left < r.left) r = r2
        } else {
          // 不缺地基、附近有门没处理成：再搏一次门，比瞎垫更聪明
          const handled = await handleDoor([5, 7])
          if (handled) r = { label: '穿门（二次）', moved: start.distanceTo(bot.entity.position), left: distOf(), error: null }
        }
      }

      // ⑦ 挖穿：最后手段，执行前再确认一次真的没有门可用——有门不该挖墙/挖玻璃
      if (r.left > range + 1.2 && opts.dig !== false) {
        const lastDoor = doorFinder ? doorFinder(6, { x: tx, z: tz }) : null
        if (lastDoor) {
          const before = bot.entity.position.clone()
          const res = await doorWalker(lastDoor)
          const gained = before.distanceTo(bot.entity.position)
          if (res.ok || gained > 0.5) r = { label: '穿门（挖穿前最后一搏）', moved: gained, left: distOf(), error: null }
        }
        if (distOf() > range + 1.2) {
          const r3 = await attempt('允许挖穿', { canDig: true, tower: true }, 60000)
          if (r3.left < r.left) r = r3
        }
      }

      const p = bot.entity.position
      const now = `(${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`
      if (distOf() <= Math.max(range, 1.2)) {
        const total = start.distanceTo(p)
        // 只说「到了 + 走了多远」。降级用了哪一级（穿门/垫方块/挖穿）是内部细节，
        // 除非它意味着额外代价（比如挖了墙），否则不必告诉调用方。
        const extra = r.label.includes('挖穿') ? '（挖穿过去的）' : ''
        return ok(`到达 ${now}，走了 ${total.toFixed(0)} 格${extra}`)
      }

      // 失败：细化原因
      const hint = []
      if (r.moved < 0.6) hint.push('几乎没动，可能被完全挡住')
      else hint.push(`只走了 ${r.moved.toFixed(1)} 格`)
      if (r.timedOut) hint.push('寻路超时')
      try {
        const me = bot.entity
        if (me.isInWater) hint.push('人在水里（pathfinder 对水中支持差，试 wander 游上来再 goto）')
        else if (me.onGround === false) hint.push('人不在地面（空中/梯子/被击退）')
        const below = bot.blockAt(vec(Math.floor(me.position.x), Math.floor(me.position.y) - 1, Math.floor(me.position.z)))
        if (below?.name === 'air') hint.push('脚下是空的（快掉下去了）')
      } catch {}
      try { bot.pathfinder.setGoal(null) } catch {}

      // 兜底：走到这里说明前面的降级都没成功。如果最后那一级是被打断/卡死的，
      // 用统一的说法报出去（正常情况下前面已经 return 了，这里是保险）。
      if (r.interrupted || deathMark() !== deathAtStart) return reportInterrupt(r)
      if (r.stuck) return reportStuck(r)

      return fail(`没能走到 (${tx},${ty ?? '任意'},${tz})，现在在 ${now}，还差 ${r.left.toFixed(1)} 格（${hint.join('；')}）。`
        + `\n可以试：gate 看是不是门挡着；safe 看脚下；cmd 传 "tp ${bot.username} ${tx} ${ty ?? Math.floor(p.y)} ${tz}" 直接传送`)
    })
  }

  /** goto 是 goTo 的别名（保持兼容） */
  const goto = (x, y, z, range = 1) => goTo(x, y, z, { range })


  /**
   * 诊断「为什么走不过去」：附近门的状态 + pathfinder 自己认不认门 + 目标格能不能站。
   * 专门用来查「门开着却过不去」这类问题。
   */
  const gate = (x, y, z) => {
    const out = []
    const me = bot.entity?.position
    if (!me) return fail('还没进入世界')

    const doors = []
    const seen = new Set()
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        for (let dy = -2; dy <= 3; dy++) {
          const b = bot.blockAt(vec(Math.floor(me.x) + dx, Math.floor(me.y) + dy, Math.floor(me.z) + dz))
          if (!b || !/(_door|_fence_gate|_trapdoor)$/.test(b.name)) continue
          // 一扇门有上下两半，按 x,z 去重
          const k = `${b.position.x},${b.position.z}`
          if (seen.has(k)) continue
          seen.add(k)
          doors.push({
            at: `(${b.position.x},${b.position.y},${b.position.z})`,
            name: shortName(b.name),
            open: b.getProperties?.()?.open === true,
            bbox: b.boundingBox,
          })
        }
      }
    }

    if (!doors.length) out.push('附近 4 格内没有门')
    else {
      out.push(`附近 ${doors.length} 扇门：`)
      for (const d of doors) {
        out.push(`- ${d.name} ${d.at}  ${d.open ? '开着（能走）' : '关着（会挡路，先 open_door）'}  bbox=${d.bbox}`)
      }
    }

    try {
      const mv = new Movements(bot)
      const names = [...mv.openable].map((id) => bot.registry.blocks[id]?.name).filter(Boolean)
      out.push('')
      out.push(`pathfinder 原生 openable：${names.length} 种（${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}）`)
      const wooden = names.filter((n) => n.endsWith('_door'))
      out.push(wooden.length
        ? `其中普通木门 ${wooden.length} 种`
        : '⚠ 里面没有普通木门 —— 这正是「门开着也走不过去」的根源（pathfinder 只收了栅栏门）。goto 里已经自己补上了')
    } catch { /* 读不到就算了 */ }

    if (x !== undefined && y !== undefined && z !== undefined) {
      const b = bot.blockAt(vec(Number(x), Number(y), Number(z)))
      const below = bot.blockAt(vec(Number(x), Number(y) - 1, Number(z)))
      out.push('')
      out.push(`目标 (${x},${y},${z})：本身 ${b ? shortName(b.name) : '读不到'}（bbox=${b?.boundingBox ?? '?'}），脚下 ${below ? shortName(below.name) : '?'}`)
      if (b && b.boundingBox === 'block' && !/(_door|_fence_gate)/.test(b.name)) out.push('⚠ 目标格被实心方块占着，站不进去')
      if (below && below.boundingBox === 'empty') out.push('⚠ 目标格脚下是空的，站上去会掉下去')
    }
    return ok(out.join('\n'))
  }

  /** 强制传送到坐标（走不过去时的最后手段，需要 op） */
  const tp = (x, y, z) => {
    const p = bot.entity.position
    const tx = x === undefined || x === '' ? Math.floor(p.x) : Number(x)
    const ty = y === undefined || y === '' ? Math.floor(p.y) : Number(y)
    const tz = z === undefined || z === '' ? Math.floor(p.z) : Number(z)
    if ([tx, ty, tz].some(Number.isNaN)) return fail('坐标不合法')
    bot.chat(`/tp ${bot.username} ${tx} ${ty} ${tz}`)
    return ok(`已发送传送指令到 (${tx},${ty},${tz})（需要 op；用 pos 确认是否真的到了）`)
  }

  /** 朝向某个方向看 */
  const look = (dir) => {
    const yaw = DIR_YAW[String(dir).toLowerCase()]
    if (yaw === undefined) return fail(`看不清方向“${dir}”，用 north/south/east/west`)
    bot.look(yaw, 0, true)
    return ok(`面朝${dir}`)
  }

  /** 看某个坐标 */
  const lookAt = (x, y, z) => {
    bot.lookAt(vec(Number(x) + 0.5, Number(y) + 0.5, Number(z) + 0.5), true)
    return ok(`看向 (${x},${y},${z})`)
  }

  /** 停下来：取消寻路、停止一切移动，并中断当前正在运行的长动作 */
  const stop = () => {
    // 置位取消令牌 → 长循环（mine/chop/goto/follow…）下一次迭代检查到后会自行退出
    cancelToken.cancelled = true
    // 清 busy → 后续指令不再被「XXX 还在进行中」挡住
    busy = null
    // 结束持续任务（跟随）：以前 stop 只清寻路目标，persistent 还挂在状态里，
    // status 会一直说「正在跟随」，其实早没动了。
    const ended = endPersistent('收到 stop')
    try { bot.pathfinder.setGoal(null) } catch { /* 没有寻路就无所谓 */ }
    bot.clearControlStates?.()
    return ok(`已停下${ended ? `（${ended}）` : ''}（正在运行的动作将在当前步骤结束后退出）`)
  }

  // ───────────────────────── 采集 / 建造 ─────────────────────────

  /**
   * 挖一个方块的**内部实现**（不带 guard）。
   * 必须拆出来：fell 自己已经占用 guard 的 busy，再调带 guard 的 dig 会被判成
   * 「上一个动作还没做完」而立刻失败（踩过，表现为砍树 1ms 就报砍不动）。
   * @param {{move?:boolean}} opts move=false 时假定已经在旁边
   */
  const digInner = async (x, y, z, opts = {}) => {
    const pos = vec(Number(x), Number(y), Number(z))
    const guardZone = protectedBy(Number(x), Number(y), Number(z))
    if (guardZone && !opts.force) {
      return fail(`(${x},${y},${z}) 在受保护区域「${guardZone}」里，没有挖。确实要挖就用 protect del 取消保护，或 dig 传 force=true`)
    }
    const block = bot.blockAt(pos)
    if (!block) return fail(`(${x},${y},${z}) 读不到方块（超出加载范围？）`)
    if (block.name === 'air') return fail(`(${x},${y},${z}) 是空气，没什么可挖`)

    // ① 先判断「拿什么工具、挖不挖得动」—— 在走过去之前就判断，避免白跑一趟
    //    这是旧逻辑最大的短板：原来只调 canDigBlock，挖不动才报「可能需要工具」，
    //    既不说要什么工具，也不自动切，还常常白走一趟。
    const pick = chooseTool(bot, block)
    if (pick.blocked) {
      return fail(`${shortName(block.name)} 现在挖不了：${pick.blockedReason}。`
        + `\n换个目标，或者先弄到合适的${kindName(pick.need?.kind)}（craft 或 cmd 传 "give ${bot.username} iron_pickaxe"）`)
    }

    // ①.5 安全检查：挖了会不会掉下去/被砸/被岩浆灌。
    const safety = digSafety(bot, block)

    // 🔴 致命情况**直接拒绝**，不能只提醒。
    //    2026-12-01 实测惨案：在岩浆区 mine stone，警告里明明写了
    //    「旁边是岩浆，挖开会灌进来」「头顶是岩浆」，但代码只是把它拼进返回文字，
    //    挖掘照常进行 → 岩浆灌进来 → bot 烧死 → **背包 -54 件全掉在岩浆里**。
    //    提示不能救命，必须硬拦。只有调用方明确 force=true 才放行。
    const LETHAL = /旁边是岩浆|头顶上方是岩浆|挖开.*岩浆/i
    const lethal = safety.warnings.filter((w) => LETHAL.test(w))
    if (lethal.length && !opts.force) {
      return fail(`${shortName(block.name)} 这格不能挖：${lethal.join('；')}`
        + `\n挖开会灌进岩浆，人和背包里的东西都会没。`
        + `\n换一格挖，或者先 cmd 传 "fill ... air" 把岩浆清掉；确实要冒险就传 force=true`)
    }
    const riskNote = safety.safe ? '' : `\n⚠ 注意：${safety.warnings.join('；')}`

    // （2026-12-02 删除）原来这里有个「挖脚下会掉下去 → 自动垫一块木板托底」的逻辑。
    // 实测发现它**帮倒忙**：往下挖矿时，它把 bot 托在半空，挖出来的掉落物在下面 2~3 格，
    // 掉进坑里却够不到 —— 表现就是「挖了 6 个石头，背包 +0」，实际全都躺在脚下捡不着。
    // 用户明确要求删掉：挖矿时该掉下去就掉下去，那是正常行为。
    // 危险提示（riskNote）仍然保留，让调用方自己判断。

    // ② 先靠近（3 格以内才挖得到）
    const d = bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5))
    if (opts.move !== false && d > 3) {
      setupMovements()
      await bot.pathfinder.goto(new goals.GoalNear(Number(x), Number(y), Number(z), 2)).catch(() => {})
    }

    // ③ 自动切成最合适的工具（斧头砍树、镐子挖矿、锹子挖土）
    let switched = ''
    if (pick.item && bot.heldItem?.name !== pick.item.name) {
      try {
        await bot.equip(pick.item, 'hand')
        switched = `，换上${shortName(pick.item.name)}`
      } catch (e) {
        // 换不上就用手上的试试，别直接失败
        switched = `（换工具失败：${e?.message ?? e}）`
      }
    }

    // ④ 靠近后再检查够不够得着
    if (!bot.canDigBlock(block)) {
      const d2 = bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5))
      if (d2 > 4) return fail(`${shortName(block.name)} 还是太远（${d2.toFixed(1)} 格），走不过去`)
      return fail(`${shortName(block.name)} 挖不动：${pick.blockedReason || '被挡住了（周围有别的方块？）'}`
        + `\n用 gate 或 scan 看看周围，或者换个角度挖`)
    }

    /**
     * ④.5 「能不能看见」检查 —— 防「隔着草皮挖石头」，但**矿石豁免**。
     *
     * 🔴 2026-12-02 加，2026-12-03 修正。
     *
     * 起因：bot 站在草方块上，隔着草皮挖下面 2~3 格的石头。真人做不到，
     *   服务端却不拦 —— 挖出来的东西掉坑底，站在上面够不到，表现「背包 +0」。
     *
     * 🔴 但第一版加得太狠：**矿石也要求"看得见"**。这是错的。
     *    现实里玩家挖矿就是「看不见也挖 —— 挖穿石头找矿」，矿脉天然埋在石头里
     *    （iron_ore 变体、钻石、红石…… 99% 都包在 stone/deepslate 中）。
     *    实测症状：`mine iron_ore` 明明 3.2 格内就有矿，却报「附近没有看得见的 iron_ore」，
     *    结果自动降级去挖了圆石 —— 使用者反馈「目标铁矿，结果挖了三个圆石」。
     *
     * 现在的规则：
     *   · **矿石（*_ore / ancient_debris）** → 只查「够不够得着」（≤4.5 格），不要求看见
     *   · **开矿道（opts.tunnel）** → 完全不查视线，只查距离
     *     （开矿道本来就是朝看不见的石头掘进，用可见性判据会把路堵死）
     *   · **其他方块（草/土/石头）** → 仍然要求看得见（防止隔着草皮白挖）
     */
    const isOre = /(_ore|_debris)$/.test(block.name)
    if (!opts.force) {
      const reach = bot.entity.position.offset(0, 1.62, 0)
        .distanceTo(pos.offset(0.5, 0.5, 0.5))

      // 矿石 或 开矿道：只检查距离，不检查视线
      if ((isOre || opts.tunnel) && reach <= 4.5) {
        // 够得着就挖，跳过可见性检查
      } else {
        let canSee = true
        try { canSee = bot.canSeeBlock(block) } catch { canSee = true } // 判断不了就别误伤
        if (!canSee || reach > 4.5) {
          // 找出中间挡着的那一格，告诉调用方该先挖哪里
          const p2 = bot.entity.position
          const eye = vec(p2.x, p2.y + 1.62, p2.z)
          const dir = pos.offset(0.5, 0.5, 0.5).minus(eye).normalize()
          // 🔴 可穿透方块不能算「挡着」：矮草、花、火把、藤蔓这些东西
          //    真人视线能直接穿过去，也完全不影响挖掘。
          //    ⚠ 正则要精确：写 `^grass` 会把 `grass_block`（实心）也匹配进去。
          const NON_BLOCKING = new Set([
            'short_grass', 'tall_grass', 'fern', 'large_fern', 'dead_bush',
            'dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet',
            'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'torch', 'wall_torch',
            'vine', 'snow', 'water', 'lava', 'seagrass', 'tall_seagrass', 'kelp',
            'kelp_plant', 'light', 'structure_void',
          ])
          const blocker = []
          for (let t = 0.5; t < reach; t += 0.5) {
            const q = eye.plus(dir.scaled(t))
            const b = bot.blockAt(vec(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)))
            if (b && b.name !== 'air' && b.name !== block.name && !NON_BLOCKING.has(b.name)) {
              const key = `${b.position.x},${b.position.y},${b.position.z}`
              if (!blocker.some((x) => x.key === key)) {
                blocker.push({ key, name: b.name, x: b.position.x, y: b.position.y, z: b.position.z })
              }
            }
          }
          const first = blocker[0]
          return fail(`${shortName(block.name)} 在 (${Number(x)},${Number(y)},${Number(z)}) 够不着`
            + `${canSee ? '' : '（被挡住了）'}，距离 ${reach.toFixed(1)} 格`
            + (first
              ? `\n中间隔着 ${shortName(first.name)} (${first.x},${first.y},${first.z}) —— 先挖那一格，再挖目标`
              : `\n先走到它旁边（4 格以内）再挖`)
            + `\n（真人客户端也挖不到这种「隔着方块」的目标；确实要挖传 force=true）`)
        }
      }
    }

    bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
    // ⚠ "Digging aborted" 是 mineflayer 常见的可恢复错误：目标方块在挖掘过程中
    // 被别的实体改动、或者 bot 被动位移导致挖掘中断。重试一次通常就好。
    let lastErr = null
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await bot.dig(block)
        // 掉落物出现在方块原来的位置，只要 bot 在 1 格内就会被自动吸走。
        // ⚠ 千万不要挖完再往那个格子里走：那格已经空了，走进去等于跳进洞里，
        //   掉落物反而留在了上面/下面（踩过：挖 3 个石头背包 +0）。
        // 正确做法：原地等一会儿，让服务端把掉落物吸过来。
        await sleep(700)
        return ok(`挖掉了 ${shortName(block.name)}${switched}${riskNote}`)
      } catch (e) {
        lastErr = e
        const msg = String(e?.message ?? e)
        if (!/aborted|Digging/i.test(msg)) throw e
        // 重新取一次方块：可能已经变成空气了（别人帮挖了）
        const again = bot.blockAt(pos)
        if (!again || again.name === 'air') return ok(`${shortName(block.name)} 已经不在了`)
        await sleep(250)
        bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
      }
    }
    return fail(`挖 ${shortName(block.name)} 反复中断（${lastErr?.message ?? ''}）`)
  }

  /** 挖一个方块（对外版，带防重入/超时） */
  /** 挖一个方块（对外版，带防重入/超时；force=true 时无视建筑保护） */
  const dig = (x, y, z, force) => guard('dig', 45000, () => digInner(x, y, z, { force: !!force }))

  /**
   * 砍一棵树的**内部实现**（不带 guard）。
   * 拆出来的理由和 digInner 一样：chop 自己占着 busy，再调带 guard 的 fell 会被判成
   * 「上一个动作还没做完」而立刻失败（踩过，报「chop 还在进行中」）。
   * 顺序也很重要：**先走到目标附近，再找树干**，否则站在 19 格外做 ±8 格扫描永远扫不到。
   */
  const fellInner = async (x, y, z) => {
    const isLog = (b) => b && b.name !== 'air' && /(_log|_wood|_stem)$/.test(b.name)
    const tx = Number(x), ty = Number(y), tz = Number(z)

    // 自动装备最好的斧（有斧就用斧，没有用手也能砍）
    await equipBestTool('_axe')

    // ① 先靠近目标（容差 3 格，站在树旁边）
    const dist = bot.entity.position.distanceTo(vec(tx, ty, tz))
    if (dist > 4) {
      setupMovements()
      await bot.pathfinder.goto(new goals.GoalNear(tx, ty, tz, 2)).catch(() => {})
    }

    // ② 在目标点上下几格找树干
    let start = null
    for (let dy = -4; dy <= 4 && !start; dy++) {
      const b = bot.blockAt(vec(tx, ty + dy, tz))
      if (isLog(b)) start = { x: tx, y: ty + dy, z: tz }
    }
    // ③ 还找不到就在自己身边 6 格内扫最近的树干（此刻已经在树旁边了）
    if (!start) {
      const base = bot.entity.position
      let best = null
      for (let dx = -6; dx <= 6; dx++) {
        for (let dz = -6; dz <= 6; dz++) {
          for (let dy = -4; dy <= 8; dy++) {
            const b = bot.blockAt(vec(Math.floor(base.x) + dx, Math.floor(base.y) + dy, Math.floor(base.z) + dz))
            if (!isLog(b)) continue
            const d = Math.hypot(dx, dz) + Math.abs(dy) * 0.5
            if (!best || d < best.d) best = { x: b.position.x, y: b.position.y, z: b.position.z, d }
          }
        }
      }
      if (best) start = { x: best.x, y: best.y, z: best.z }
    }
    if (!start) return fail(`走到 (${tx},${ty},${tz}) 附近也没找到原木，这里不是树`)

    // ④ 先往下探到**树干最底部**，再从底往上砍。
    //    为什么要先往下：给的坐标可能是树的中段（摘树叶时误判、或者从上面扫描到的），
    //    直接往上砍会漏掉下面几段，还容易因为「脚下那段没砍掉」而卡住。
    let root = { ...start }
    for (let d = 0; d < 12; d++) {
      const below = bot.blockAt(vec(root.x, root.y - 1, root.z))
      if (!isLog(below)) break
      root.y -= 1
    }
    // 走到根基旁边（保证够得着最下面那段）
    if (bot.entity.position.distanceTo(vec(root.x, root.y, root.z)) > 3) {
      setupMovements()
      await bot.pathfinder.goto(new goals.GoalNear(root.x, root.y, root.z, 2)).catch(() => {})
    }

    // ⑤ 从底部往上砍
    let cur = { ...root }
    let logs = 0
    for (let i = 0; i < 28; i++) {
      // 玩家说话就停：砍完当前这一段再退，不留半截
      if (hasIncomingMessage()) break
      const b = bot.blockAt(vec(cur.x, cur.y, cur.z))
      if (!b || b.name === 'air') {
        // 中间出现空洞：说明这段已经被砍过，继续往上
        cur.y += 1
        continue
      }
      if (!isLog(b)) break
      // 用不带 guard 的内部版：fell 自己已经占着 busy
      const r = await digInner(cur.x, cur.y, cur.z)
      if (!r.startsWith('成功')) break
      logs++
      cur.y += 1
    }
    if (!logs) return fail('找到树干但砍不动（可能太高够不着，或者被别的方块挡住）')
    await sleep(600)
    return ok(`砍了 ${logs} 段木头`)
  }

  /** 砍一棵树（对外版，带防重入/超时） */
  const fell = (x, y, z) => guard('fell', 120000, () => fellInner(x, y, z))

  /** 捡掉落物的**内部实现**（不带 guard，给 chop/mine 复用） */
  /**
   * 捡周围掉落物 —— 新算法：
   *  ① 先原地等 1s 让 1 格内的东西自动吸进来
   *  ② 收集所有 16 格内掉落物的坐标，算「加权重心」（近的权重高）
   *  ③ 走到重心一次，然后原地等 0.8s 再吸一轮
   *  ④ 还剩下的逐个靠近（最多 3 个，避免跑太远）
   * 比旧版少走很多路，地下场景成功率更高
   */
  const pickupInner = async () => {
    setupMovements()
    const before = bot.inventory.items().reduce((s, i) => s + i.count, 0)

    // ① 原地等，吸 1 格内的
    await sleep(900)

    // ② 找所有 16 格内的掉落物
    const getDrops = () => Object.values(bot.entities ?? {}).filter(
      (e) => e.name === 'item' && e.isValid
        && e.position.distanceTo(bot.entity.position) < 16)

    let drops = getDrops()
    if (!drops.length) {
      const after = bot.inventory.items().reduce((s, i) => s + i.count, 0)
      return ok(after > before ? `捡了背包件数 +${after - before}` : '附近没有掉落物')
    }

    // ③ 走到加权重心（近的权重更高，避免被 1 个远处的掉落物拉偏）
    let wx = 0, wy = 0, wz = 0, wt = 0
    const me = bot.entity.position
    for (const e of drops) {
      const d = Math.max(0.5, e.position.distanceTo(me))
      const w = 1 / d  // 越近权重越高
      wx += e.position.x * w; wy += e.position.y * w; wz += e.position.z * w; wt += w
    }
    const cx = wx / wt, cy = wy / wt, cz = wz / wt
    try {
      await bot.pathfinder.goto(new goals.GoalNear(Math.floor(cx), Math.floor(cy), Math.floor(cz), 1))
    } catch { /* 走不过去就在原地等 */ }
    await sleep(800)

    // ④ 还有剩余的，逐个走过去（最多 3 个）
    drops = getDrops()
    let walked = 0
    for (const e of drops.slice(0, 3)) {
      if (!e.isValid) continue
      const d = e.position.distanceTo(bot.entity.position)
      if (d < 1.5) continue  // 已经很近了
      try {
        await bot.pathfinder.goto(new goals.GoalNear(
          Math.floor(e.position.x), Math.floor(e.position.y), Math.floor(e.position.z), 1))
      } catch {}
      await sleep(400)
      walked++
    }

    // ⑤ 还没捡到 → 掉落物可能被**实心方块埋住了**。
    //    🔴 实测（2026-12-01）：挖掉脚下方块后，上方泥土塌下来把掉落物压在格子中间，
    //       掉落物在 1.2 格内却永远捡不到，最后超时消失 —— 表现就是「挖了 4 个泥土，背包 +0」。
    //   MC 的拾取要求掉落物所在格是空的（或至少能容下它），被埋住就吸不到。
    //   处理：把掉落物所在格（以及它上面一格）挖开，再等它被吸。
    let dugOpen = 0
    const buried = getDrops().filter((e) => e.position.distanceTo(bot.entity.position) < 6)
    for (const e of buried.slice(0, 4)) {
      const p = e.position
      const fx = Math.floor(p.x), fy = Math.floor(p.y), fz = Math.floor(p.z)
      for (const yy of [fy, fy + 1]) {
        const bl = bot.blockAt(vec(fx, yy, fz))
        if (!bl || bl.name === 'air') continue
        // 只挖「软」的（泥土/沙/砾/木板这类），别为了捡东西去挖基岩/黑曜石
        if (/bedrock|obsidian|barrier/.test(bl.name)) continue
        const r = await digInner(fx, yy, fz)
        if (r.startsWith('成功')) dugOpen++
      }
      await sleep(300)
    }
    if (dugOpen) await sleep(700) // 挖开后给它时间被吸

    const after = bot.inventory.items().reduce((s, i) => s + i.count, 0)
    const delta = after - before
    if (delta > 0) return ok(`捡到背包件数 +${delta}${dugOpen ? `（挖开 ${dugOpen} 格被埋住的掉落物）` : ''}`)
    // 还是没捡到：如实说清楚，并告诉调用方「掉落物在哪、为什么捡不到」
    const left = getDrops()
    if (!left.length) return ok('附近没有掉落物了（可能已超时消失）')
    const where = left.slice(0, 3).map((e) => {
      const p = e.position
      return `(${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}) 距离${p.distanceTo(bot.entity.position).toFixed(1)}`
    }).join('、')
    return fail(`有 ${left.length} 个掉落物捡不到：${where}`
      + `\n可能是掉在岩浆/水里、或者卡在半格台阶上。可以试 dig 掉它所在那格，或者手动 goto 过去`)
  }

  /** 走过去捡附近的掉落物（对外版） */
  const pickup = () => guard('pickup', 60000, () => pickupInner())

  /** 放一个方块 */
  /**
   * 放一个方块的**内部实现**（不带 guard）。
   * 拆出来是因为 line / bridge 这些复合动作自己已经占着 busy，
   * 再调带 guard 的 place 会被判成「上一个动作还没做完」。
   */
  const placeInner = async (x, y, z, itemName) => {
    const pos = vec(Number(x), Number(y), Number(z))
    const guardZone = protectedBy(Number(x), Number(y), Number(z))
    if (guardZone) {
      return fail(`(${x},${y},${z}) 在受保护区域「${guardZone}」里，没有放东西`)
    }
    let item = itemName ? bot.inventory.items().find((i) => i.name === itemName) : bot.heldItem
    if (!item) return fail(`背包里没有 ${itemName ?? '手上的物品'}`)
    if (bot.heldItem?.name !== item.name) await bot.equip(item, 'hand')
    const target = bot.blockAt(pos)
    if (target && target.name !== 'air') return fail(`(${x},${y},${z}) 被 ${shortName(target.name)} 占了`)
    // 找一个相邻的可依附面
    const faces = [
      { off: [0, -1, 0], face: [0, 1, 0] }, { off: [0, 1, 0], face: [0, -1, 0] },
      { off: [1, 0, 0], face: [-1, 0, 0] }, { off: [-1, 0, 0], face: [1, 0, 0] },
      { off: [0, 0, 1], face: [0, 0, -1] }, { off: [0, 0, -1], face: [0, 0, 1] },
    ]
    for (const f of faces) {
      const adj = bot.blockAt(vec(pos.x + f.off[0], pos.y + f.off[1], pos.z + f.off[2]))
      if (adj && adj.name !== 'air') {
        bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
        try {
          await bot.placeBlock(adj, vec(f.face[0], f.face[1], f.face[2]))
        } catch (e) {
          const msg = String(e?.message ?? e)
          /**
           * 🔴 2026-12-04：「the block is still air」的实际含义是
           *    **服务端没接受这次放置**（常见于距离偏远、或放置瞬间目标格被更新）。
           *    重试前先贴近一点通常就能成 —— 直接重试常有效。
           */
          if (/still air|refused/i.test(msg)) {
            await sleep(120)
            try {
              await bot.placeBlock(adj, vec(f.face[0], f.face[1], f.face[2]))
            } catch (e2) {
              return fail(`放不进 (${x},${y},${z})：${String(e2?.message ?? e2).slice(0, 60)}`)
            }
          } else {
            return fail(`放不进 (${x},${y},${z})：${msg.slice(0, 60)}`)
          }
        }
        return ok(`放好了 ${shortName(item.name)} 在 (${x},${y},${z})`)
      }
    }
    return fail(`(${x},${y},${z}) 周围没有依附面（NO_SUPPORT），先在旁边放一块`)
  }

  /** 放一个方块（对外版） */
  const place = (x, y, z, itemName) => guard('place', 30000, () => placeInner(x, y, z, itemName))

  /**
   * 建一面墙 / 一整栋房子的框架。
   *
   * 🔴 2026-12-04 加。使用者要求「用圆石建一个大房子，建框架就行」，
   *    但现有动作做不到：
   *      · `place` 一次只能放一块，而且要**走近**（超过 4.5 格服务端拒绝）
   *      · `line` 是铺路用的（铺在脚下那一层），不是往上砌墙
   *    手动一格一格放，11×11×4 的房子要放 200 多次、每次都得走位，不现实。
   *
   * 这个动作把「盖房子」变成一个原语：给一个范围和材料，它自己
   * ① 算需要哪些格子（四面墙的框架，含四角）
   * ② 对每个格子：先走到能触及的位置（≤4 格），再放
   * ③ 放不进去的（被占/没支撑）记下来，最后如实汇报
   *
   * @param {object} o
   *   o.x1,o.z1,o.x2,o.z2  水平范围（含端点）
   *   o.y                  底层高度（墙从这里往上砌）
   *   o.height             墙高，默认 4
   *   o.item               材料名，默认自动挑
   *   o.hollowFirst        是否先铺一层地板（默认 false，只砌框架）
   */
  const buildFrame = (o = {}) => guard('build', 600000, async (token) => {
    const x1 = Math.min(Number(o.x1), Number(o.x2))
    const x2 = Math.max(Number(o.x1), Number(o.x2))
    const zLo = Math.min(Number(o.z1), Number(o.z2))
    const zHi = Math.max(Number(o.z1), Number(o.z2))
    const y0 = Number(o.y) || Math.floor(bot.entity.position.y) - 1
    const h = Math.max(1, Math.min(16, Number(o.height) || 4))

    const item = pickBuildingBlock(o.item)
    if (!item) return fail('背包里没有能盖房的方块（圆石/木板/泥土…）')
    // 材料够不够，先算一下
    const perLayer = 2 * ((x2 - x1 + 1) + (zHi - zLo + 1)) - 4 // 四边框长（不重复算角）
    const need = perLayer * h + (o.floor ? (x2 - x1 + 1) * (zHi - zLo + 1) : 0)
    // ⚠ 材料总数要把**所有堆叠**加起来，不能只看 item.count（单个堆叠最多 64）
    const have = bot.inventory.items()
      .filter((i) => i.name === item.name)
      .reduce((s, i) => s + i.count, 0)
    const layers = Math.min(h, Math.floor(have / perLayer))
    if (layers < 1) {
      return fail(`材料不够：盖 ${h} 层要 ${need} 块${shortName(item.name)}，手上只有 ${have} 块`)
    }

    let placed = 0
    const failed = []

    /**
     * 走到能放这个坐标的位置。
     *
     * 🔴 2026-12-04 修：原来阈值是 3.5 格就"算到位"，但实测
     *    `Server refused to place cobblestone ... the block is still air`
     *    —— 服务端的触及距离判定比 3.5 更严（而且要把"眼睛到方块中心的距离"算进去）。
     *    所以收紧到 **2.5 格**，并且走到之后如果还失败就再近一点重试一次。
     */
    const approach = async (tx, ty, tz) => {
      const at = vec(tx + 0.5, ty + 0.5, tz + 0.5)
      const dist = () => bot.entity.position.offset(0, 1.62, 0).distanceTo(at)
      if (dist() <= 2.5) return true
      try {
        setupMovements({ canDig: false, tower: true })
        await bot.pathfinder.goto(new goals.GoalNear(tx, ty, tz, 1)).catch(() => {})
      } catch { /* 走不到就算了 */ }
      if (dist() <= 3.2) return true
      // 还远：往下走一格/往上垫一格再试（房子在砌墙时经常需要贴身）
      try {
        setupMovements({ canDig: false, tower: true })
        await bot.pathfinder.goto(new goals.GoalNear(tx, ty, tz, 0)).catch(() => {})
      } catch { /* 同上 */ }
      return dist() <= 4.2
    }

    // 一圈一圈往上砌（从低到高，保证每层下面有依托）
    for (let layer = 0; layer < layers; layer++) {
      const y = y0 + layer
      const ring = []
      for (let x = x1; x <= x2; x++) { ring.push([x, y, zLo]); ring.push([x, y, zHi]) }
      for (let z = zLo + 1; z < zHi; z++) { ring.push([x1, y, z]); ring.push([x2, y, z]) }

      for (const [x, y2, z] of ring) {
        if (token?.cancelled || hasIncomingMessage()) {
          return ok(`盖到第 ${layer + 1} 层被中断，已放 ${placed} 块`)
        }
        const cur = bot.blockAt(vec(x, y2, z))
        if (cur && cur.name !== 'air') continue // 已经是方块，跳过
        // 手上的用完了就换下一组（背包里可能有多组同名方块）
        if (!bot.heldItem || bot.heldItem.name !== item.name || bot.heldItem.count <= 0) {
          const more = bot.inventory.items().find((i) => i.name === item.name && i.count > 0)
          if (!more) return ok(`材料用完，盖到第 ${layer + 1} 层，共 ${placed} 块`)
          try { await bot.equip(more, 'hand') } catch { /* 换不上就继续试 */ }
        }
        if (!(await approach(x, y2, z))) { failed.push(`(${x},${y2},${z}) 走不到`); continue }
        const r = await placeInner(x, y2, z, item.name)
        if (r.startsWith('成功')) placed++
        else failed.push(`(${x},${y2},${z}) ${String(r).replace(/^失败：/, '').slice(0, 40)}`)
      }
    }

    const size = `${x2 - x1 + 1}×${zHi - zLo + 1}×${layers}`
    return ok(`砌好 ${size} 的框架，用了 ${placed} 块${shortName(item.name)}`
      + (failed.length ? `\n⚠ ${failed.length} 个格子没放成：\n  ${failed.slice(0, 6).join('\n  ')}` : ''))
  })

  /** 从背包里挑一个能铺路的方块（指定了就用指定的） */
  const pickBuildingBlock = (itemName) => {
    const items = bot.inventory.items()
    if (itemName) return items.find((i) => i.name === itemName || i.name.includes(itemName))
    // ⚠ 别用 /stone/ 这种宽匹配：`stone_pickaxe`、`stone_sword` 都会命中，
    //   结果拿工具去当方块放，服务端直接拒绝（pillar 踩过这个坑）。
    //   这里要求「名字本身就是方块」。
    const PLACEABLE = /^(?:[a-z_]+_)?planks$|^(?:cobble)?stone$|^cobbled_deepslate$|^dirt$|^sand$|^red_sand$|^gravel$|^netherrack$|^andesite$|^diorite$|^granite$|^deepslate$/
    return items.find((i) => PLACEABLE.test(i.name))
  }

  /** 合成 */
  /**
   * 合成物品。
   * @param {number} count 想要的**成品数量**（不是合成次数，也不是「一次摆几组」）
   *
   * ⚠ 这里踩了两层坑（2026-11-29 实测）：
   *
   *   坑①：bot.craft(recipe, n, table) 的 n 是**合成次数**，不是产出数量。
   *        想要 32 块木板传 32 → 它做 32 次 → 原料第 17 次用光 → 抛
   *        "missing ingredient"，而且前面做出来的东西可能没进背包。
   *
   *   坑②：**一次传很大的次数也不行**。mineflayer 的 craft 会先把材料一次性
   *        摆进合成格，次数一多就会「摆不下/原料被占满」，同样抛 missing ingredient。
   *        实测：23 个丛林木一次要 92 块木板（23 次）→ 必失败。
   *
   *   所以正确做法：**一次只合成一次**（bot.craft(recipe, 1)），循环到够数或没料。
   *   每次循环都重新 recipesFor，因为原料是动态减少的。
   */
  /**
   * 说清楚「合这个到底缺什么、缺多少」。
   *
   * 🔴 2026-12-01 修两个问题：
   *
   *  ① 同一个物品**可能有多条等价配方**，材料不同。实测 stone_pickaxe 有 3 条：
   *       0: cobbled_deepslate×3 + stick×2
   *       1: blackstone×3       + stick×2
   *       2: cobblestone×3      + stick×2
   *     旧逻辑按「缺口数量最少」排序，三条都缺 3 个时取到了第一条（深板岩），
   *     于是明明背包里有普通圆石，却报「需要 cobbled_deepslate」。
   *
   *  ② 使用者明确要求：**三条都要列出来**，能合的在前面标出来，
   *     全都不够就把三条全列清楚（不要只挑一条，等于藏了另外两条可选路径）。
   *
   * 所以现在的输出形如：
   *   配方有 3 种写法：
   *     ✅ 3 圆石 + 2 木棍            ← 这条现在能做
   *     ❌ 3 深板岩圆石 + 2 木棍（深板岩圆石 还差 3）
   *     ❌ 3 黑石 + 2 木棍（黑石 还差 3）
   */
  const explainMissingIngredients = (id) => {
    const recipes = bot.recipesAll(id, null, true)
    if (!recipes.length) return '（查不到这个物品的配方）'

    const counts = {}
    for (const i of bot.inventory.items()) counts[i.name] = (counts[i.name] || 0) + i.count

    // 把每条配方算成 { need, missing, totalMissing }
    const options = []
    for (const r of recipes) {
      const need = []
      for (const d of (r.delta ?? [])) {
        if (!d.count || d.count >= 0) continue // 只看被消耗的
        const it = bot.registry.items[d.id]
        if (!it) continue
        need.push({ name: it.name, want: Math.abs(d.count) })
      }
      if (!need.length) continue
      const missing = need
        .map((n) => ({ ...n, have: counts[n.name] || 0 }))
        .filter((n) => n.have < n.want)
      options.push({ need, missing, totalMissing: missing.reduce((s, n) => s + (n.want - n.have), 0) })
    }
    if (!options.length) return '（配方里读不出材料）'

    // 去重：不同木材种类的等价配方（如 cherry/oak 木板做木棍）合并成一条，
    // 否则会列出七八条几乎一样的，噪音太大。
    // 判据：把材料名归一化（去掉木材前缀）后相同，就算同一条。
    const norm = (name) => name.replace(/^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|crimson|warped|bamboo|pale_oak)_/, '_')
    const seen = new Map()
    for (const o of options) {
      const sig = o.need.map((n) => `${norm(n.name)}x${n.want}`).sort().join('|')
      const cur = seen.get(sig)
      // 同一类配方里，优先保留「现在能做」的那条
      if (!cur || (cur.totalMissing > 0 && o.totalMissing === 0)) seen.set(sig, o)
    }
    const uniq = [...seen.values()]

    // 能不能做：能做的排前面
    uniq.sort((a, b) => a.totalMissing - b.totalMissing)
    const able = uniq.filter((o) => o.totalMissing === 0)

    const fmt = (o) => {
      const needText = o.need.map((n) => `${n.want} ${shortName(n.name)}`).join(' + ')
      if (o.totalMissing === 0) return `✅ ${needText}`
      const lackText = o.missing
        .map((n) => `${shortName(n.name)} 还差 ${n.want - n.have}`)
        .join('、')
      return `❌ ${needText}（${lackText}）`
    }

    if (able.length) {
      return `现在就够的配方：\n  ${able.map(fmt).join('\n  ')}`
        + (uniq.length > able.length
          ? `\n其它写法（材料不够）：\n  ${uniq.filter((o) => o.totalMissing > 0).map(fmt).join('\n  ')}`
          : '')
    }
    // 全都不够：三条全列
    return `材料不够，${uniq.length} 种写法都不满足：\n  ${uniq.map(fmt).join('\n  ')}`
  }

  /**
   * 熔炼：找熔炉 → 放燃料 → 放原料 → 等烧完 → 取出。
   *
   * 为什么之前没有这个功能是**硬伤**：MC 的核心生产链是
   *   挖矿 → 烧成锭 → 做工具/装备
   * 少了熔炼，挖到铁矿也只能看着（铁矿不能做镐子，铁锭才能）。
   *
   * @param {string} itemName 要烧的东西（如 iron_ore / raw_iron / sand）
   * @param {number} count    烧几个（默认全部能烧的）
   *
   * 行为：
   *   · 自动找 16 格内的熔炉；找不到就明确说「先 place 一个」
   *   · 自动挑燃料（煤 > 木炭 > 木板 > 木头）
   *   · 一次只烧一批（熔炉 1 格输入、1 格燃料），烧完自动取出再续
   *   · 中途会检查熔炉还有没有在烧，避免干等
   */
  const smelt = (itemName, count) => guard('smelt', 300000, async (token) => {
    const items = bot.inventory.items()

    // ① 没指定烧什么：列出背包里能烧的，让调用方挑
    if (!itemName) {
      const can = smeltableInInventory(items)
      if (!can.length) {
        return fail(`背包里没有能熔炼的东西。能烧的有：${smeltableNames().slice(0, 12).join('、')}…`
          + `\n（铁矿→铁锭、原铁→铁锭、沙→玻璃、圆石→石头、生肉→熟肉）`)
      }
      const lines = can.map((i) => `${shortName(i.name)}×${i.count} → ${shortName(smeltResultOf(i.name).out)}`)
      return ok(`背包里能烧的：\n  ${lines.join('\n  ')}\n用 smelt 指定要烧哪个`)
    }

    const src = String(itemName).trim()
    const recipe = smeltResultOf(src)
    if (!recipe) {
      return fail(`${src} 不能熔炼（或者我不知道它烧成什么）。`
        + `\n常用的：${smeltableNames().slice(0, 10).join('、')}…`)
    }

    const have = items.filter((i) => i.name === src).reduce((s, i) => s + i.count, 0)
    if (!have) {
      return fail(`背包里没有 ${shortName(src)}。先 mine ${src} 挖一些，或者 inv 看看有什么`)
    }
    const want = Math.max(1, Math.min(have, Number(count) || have))

    // ② 找熔炉（16 格内）
    const isFurnace = (b) => b && /furnace$/.test(b.name)
    const furnacePos = await scanNearest(isFurnace, { radius: 16, vertical: 8 })
    if (!furnacePos) {
      const notes = diagnoseSmelt(items, 0)
      return fail(`附近 16 格内没有熔炉，烧不了 ${shortName(src)}。\n${notes.join('\n')}`
        + `\n做熔炉：craft furnace（要 8 个圆石），然后 place 在身边`)
    }

    // ③ 走过去
    setupMovements()
    await bot.pathfinder.goto(new goals.GoalNear(furnacePos.x, furnacePos.y, furnacePos.z, 2)).catch(() => {})
    const furnaceBlock = bot.blockAt(vec(furnacePos.x, furnacePos.y, furnacePos.z))
    if (!furnaceBlock || !isFurnace(furnaceBlock)) return fail('走到熔炉位置但方块没了')

    // ④ 挑燃料：优先高效率的
    const fuelOrder = ['coal', 'charcoal', 'coal_block', 'blaze_rod', 'oak_planks', 'spruce_planks',
      'birch_planks', 'jungle_planks', 'oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'stick']
    let fuelName = null
    for (const f of fuelOrder) {
      if (items.some((i) => i.name === f)) { fuelName = f; break }
    }
    if (!fuelName) {
      return fail(`没有燃料烧不了。需要煤/木炭/木板/木头/木棍之一。`
        + `\n可以去 mine coal_ore，或者 chop 砍树（木头能直接当燃料）`)
    }

    const furnace = await bot.openFurnace(furnaceBlock)
    let smelted = 0
    const notes = []
    try {
      let remaining = want
      let guard_loops = 0
      while (remaining > 0 && !token.cancelled && guard_loops++ < 64) {
        // 每次开工前：把上一批的产物取出来
        try { await furnace.takeOutput() } catch { /* 没有产物 */ }

        // 补燃料：算够不够烧这一批
        const needFuel = fuelNeeded(src, remaining, fuelName)
        let haveFuel = (furnace.fuelItem()?.count ?? 0)
        if (haveFuel < needFuel) {
          const fuelItem = bot.inventory.items().find((i) => i.name === fuelName)
          if (!fuelItem) { notes.push(`${shortName(fuelName)} 用完了`); break }
          const put = Math.min(fuelItem.count, Math.max(needFuel - haveFuel, 1))
          try { await furnace.putFuel(fuelItem.type, null, put) } catch (e) {
            notes.push(`放燃料失败：${e?.message ?? e}`); break
          }
          await sleep(150)
        }

        // 放原料：熔炉输入槽一次能放 64 个，但烧得慢；这里按剩余全放（最多槽位容量）
        const srcItem = bot.inventory.items().find((i) => i.name === src)
        if (!srcItem) break
        const putCount = Math.min(srcItem.count, remaining, 64)
        try { await furnace.putInput(srcItem.type, null, putCount) } catch (e) {
          notes.push(`放原料失败：${e?.message ?? e}`); break
        }
        remaining -= putCount

        // ⑤ 等这一批烧完：轮询输出槽
        //    熔炉烧一个约 10 秒（200 tick），但服务端可能调过速度，所以用轮询而不是死等
        const deadline = Date.now() + (10 * 1000) * putCount + 20000
        while (Date.now() < deadline && !token.cancelled) {
          await sleep(1200)
          const out = furnace.outputItem()
          const still = furnace.inputItem()
          // 输出槽有东西且输入烧完了 → 这一批好了
          if (out && (!still || still.count === 0)) break
          // 输出槽满了（64）也得先取
          if (out && out.count >= 64) break
          if (!furnace.fuel && !furnace.inputItem()) break // 火灭了又没原料，异常退出
        }
        try { await furnace.takeOutput() } catch { /* 没有 */ }
        smelted += putCount
      }
    } finally {
      try { await furnace.close() } catch { /* 已关 */ }
    }

    // ⑥ 核对真实产出
    const after = bot.inventory.items()
    const outCount = after.filter((i) => i.name === recipe.out).reduce((s, i) => s + i.count, 0)
    if (!smelted) {
      return fail(`一个都没烧成${notes.length ? '：' + notes.join('；') : ''}`)
    }
    // 结果一句话说完：烧了几个、得到多少、背包现在总共多少
    return ok(`${shortName(src)}×${smelted} → ${shortName(recipe.out)}×${smelted}（现有 ${outCount} 个）`
      + (notes.length ? `\n⚠ ${notes.join('；')}` : ''))
  })

  /** 看背包里能烧什么、有多少燃料（不消耗游戏时间） */
  const smeltable = () => {
    const items = bot.inventory.items()
    const can = smeltableInInventory(items)
    const fuels = items.filter((i) => FUEL_MAP[i.name] !== undefined)
    const lines = []
    if (can.length) {
      lines.push('能烧的：')
      for (const i of can) {
        const r = smeltResultOf(i.name)
        lines.push(`  ${shortName(i.name)}×${i.count} → ${shortName(r.out)}`)
      }
    } else {
      lines.push('能烧的：（没有）')
    }
    if (fuels.length) {
      lines.push('燃料：' + fuels.map((i) => `${shortName(i.name)}×${i.count}`).join('、'))
    } else {
      lines.push('燃料：（没有，需要煤/木炭/木板/木头）')
    }
    return ok(lines.join('\n'))
  }

  const craft = (name, count = 1) => guard('craft', 120000, async () => {
    const id = bot.registry.itemsByName[name]?.id
    if (id === undefined) return fail(`不认识物品 ${name}（用英文 id，如 oak_planks）`)

    const want = Math.max(1, Number(count) || 1)
    let made = 0
    let perCraft = 1
    let loops = 0
    const maxLoops = Math.min(400, Math.ceil(want / 1) + 8)

    while (made < want && loops < maxLoops) {
      loops++
      // ① 先找不需要工作台的配方
      let recipe = bot.recipesFor(id, null, 1, null)[0]
      let table = null

      if (!recipe) {
        // ② 看看有没有需要工作台的配方。
        //    🔴 recipesAll(id, metadata, craftingTable) 的第 3 个参数**必须传 true**
        //       才会返回「需要工作台」的配方。实测（2026-12-01，wooden_sword）：
        //         recipesAll(id, null, true)  → 11 条 ✅
        //         recipesAll(id, null, false) → 0 条
        //         recipesAll(id, null, null)  → 0 条 ❌  ← 之前这里传的就是 null
        //       传 null 时永远查不到，于是 3×3 配方（剑/镐/镐头…）全被判成
        //       「没有配方」，实际材料是够的。
        const tableRecipe = bot.recipesAll(id, null, true)[0]
        if (tableRecipe?.requiresTable) {
          // 在附近找工作台
          const isTable = (b) => b && b.name === 'crafting_table'
          const tablePos = await scanNearest(isTable, { radius: 16, vertical: 8 })
          if (!tablePos) {
            return fail(`合成 ${name} 需要工作台（3×3 格），但附近 16 格内没有工作台。先 place 一个 crafting_table，或走到有工作台的地方再 craft`)
          }
          // 走到工作台旁边
          setupMovements()
          await bot.pathfinder.goto(new goals.GoalNear(tablePos.x, tablePos.y, tablePos.z, 2)).catch(() => {})
          // 拿到真正的方块对象
          table = bot.blockAt(vec(tablePos.x, tablePos.y, tablePos.z))
          if (!table || table.name !== 'crafting_table') {
            return fail(`走到工作台位置但方块已消失（可能被挖走了）`)
          }
          // 带工作台重新查，这次才能查到 requiresTable 的配方。
          // 🔴 一台工作台能查到**多条等价配方**（石镐有 3 条：深板岩/黑石/圆石）。
          //    以前只取 [0]（深板岩那条），背包里有普通圆石也判「材料不够」。
          //    现在拿全部候选，交给 bot.craft 逐条试——它能做哪条就做哪条。
          const candidates = bot.recipesFor(id, null, 1, table)
          if (!candidates.length) {
            if (loops === 1) {
              return fail(`合成 ${name} 的材料不够。${explainMissingIngredients(id)}`)
            }
            break // 做到一半没料了
          }
          recipe = candidates // 交给下面逐个尝试
        } else {
          if (loops === 1) {
            // 连「需要工作台」的配方都没有 → 物品不存在
            const anyRecipe = bot.recipesAll(id, null, true)
            if (!anyRecipe.length) return fail(`没有 ${name} 这个物品的合成配方（名字写错了？用英文 id）`)
            return fail(`合成 ${name} 的材料不够。${explainMissingIngredients(id)}`)
          }
          break
        }
      }

      // recipe 可能是单个，也可能是候选数组（需要工作台的 3×3）
      const tryList = Array.isArray(recipe) ? recipe : [recipe]
      perCraft = Math.max(1, Number(tryList[0]?.result?.count ?? 1))
      const before = bot.inventory.items().filter((i) => i.type === id).reduce((s, i) => s + i.count, 0)

      let craftedOK = false
      for (const cand of tryList) {
        try {
          // 关键：一次只做一次
          await bot.craft(cand, 1, table)
          craftedOK = true
          break // 这条成了，不用再试别的
        } catch { /* 这条材料不够，换下一条 */ }
      }
      if (!craftedOK) {
        // 所有配方都试过了还是不行 → 材料确实不够
        if (loops === 1) {
          return fail(`合成 ${name} 的材料不够。${explainMissingIngredients(id)}`)
        }
        break
      }

      const after = bot.inventory.items().filter((i) => i.type === id).reduce((s, i) => s + i.count, 0)
      const gained = after - before
      if (gained <= 0) break // 没增加说明卡住了，别死循环
      made += gained
      await sleep(60) // 给服务端一点时间同步背包
    }

    if (made === 0) {
      return fail(`一个 ${shortName(name)} 都没合成出来，先 inv 看看材料`)
    }
    // 用中文名（wooden_pickaxe → 木镐），并说清「要的数量够不够」
    return ok(`${shortName(name)}×${made}${made < want ? `（只要到 ${made}/${want}，材料不够）` : ''}`)
  })

  // ───────────────────────── 战斗 / 交互 ─────────────────────────

  /** 打最近的怪 */
  /**
   * 装备背包里某一类工具中最高级的一把（按 TIER 排序，来自 tools.js）。
   * attack/hunt（剑）、fellInner（斧）、smartMine（镐）共用这一份逻辑——
   * 之前这段排序代码三处各写一遍，后来又各自维护一份本地 tiers 表，
   * 改一处容易漏改另外两处。现在统一成一个函数，suffix 传 '_sword'/'_axe'/'_pickaxe'。
   * @returns 实际装备上的物品（没有就是 undefined，不算错误）
   */
  const equipBestTool = async (suffix) => {
    const best = bot.inventory.items()
      .filter((i) => i.name.endsWith(suffix))
      .sort((a, b) => (TIER[b.name.split('_')[0]] || 0) - (TIER[a.name.split('_')[0]] || 0))[0]
    if (best && bot.heldItem?.name !== best.name) {
      try { await bot.equip(best, 'hand') } catch {}
    }
    return best
  }

  /** 装备最好的剑（attack/hunt 用；equipBestTool 的具名包装，读起来更直观） */
  const equipBestSword = () => equipBestTool('_sword')

  /**
   * 跳劈：起跳后在下落阶段挥击触发暴击。
   * MC 的暴击判定：攻击时不在地面、处于下落（非上升）、没在爬梯/游泳，伤害 ×1.5。
   * 做法：先跳一下，等明显进入下落阶段再挥——比地面平砍多出一截伤害，
   * 换算下来能缩短单只怪的击杀耗时，尤其对付高血量的苦力怕/僵尸村民很明显。
   */
  const critJump = async (target) => {
    if (bot.entity.onGround) {
      bot.setControlState('jump', true)
      await sleep(150)
      bot.setControlState('jump', false)
    }
    await sleep(100) // 等跳到下落阶段再打才算暴击，太早打还在上升
    if (!target?.isValid) return false
    bot.lookAt(target.position.offset(0, 1.3, 0), true)
    bot.attack(target)
    return true
  }

  /**
   * 打不过就跑：往威胁反方向移动一段距离，不是「停在原地汇报」。
   * 旧版遇到低血量只会 return ok(...建议 eat 或 goto) —— 嘴上说撤退，人却站在原地继续挨打。
   * 跑开之后顺手吃东西回血（有吃的就吃，没有也不报错，不耽误事）。
   */
  const fleeFrom = async (threatPos) => {
    const me = bot.entity.position
    let dx = me.x - threatPos.x
    let dz = me.z - threatPos.z
    const len = Math.hypot(dx, dz) || 1
    dx /= len; dz /= len
    const tx = me.x + dx * 10
    const tz = me.z + dz * 10
    setupMovements()
    try {
      await Promise.race([
        bot.pathfinder.goto(new goals.GoalNearXZ(tx, tz, 2)),
        sleep(3000),
      ])
    } catch {}
    try { bot.pathfinder.setGoal(null) } catch {}
    const food = bot.inventory.items().find((i) => bot.registry.foodsByName?.[i.name]
      || /cooked|bread|apple|carrot|potato|beef|porkchop|chicken|mutton|rabbit|melon|berries/i.test(i.name))
    if (food && (bot.food ?? 20) < 20) {
      try { await bot.equip(food, 'hand'); await bot.consume() } catch {}
    }
  }

  /** 打最近的 1 只：自动换剑、跳劈暴击、打不过自动撤退 */
  /**
   * 打最近的怪。
   * @param {string} [who] 可选：指定打谁。
   *   默认只打 mob/hostile（不打玩家 —— 这是安全默认值）。
   *   明确点名时（比如使用者说「追着我打」）才允许把玩家当目标。
   */
  const attack = (who) => guard('attack', 40000, async (token) => {
    const want = String(who ?? '').trim()
    const target = want
      ? bot.nearestEntity((e) =>
        e !== bot.entity && (
          String(e.username ?? '') === want
          || String(e.name ?? '') === want
        ))
      : bot.nearestEntity((e) => e.type === 'mob' || e.type === 'hostile')
    if (!target) return fail(want ? `附近找不到「${want}」` : '附近没有怪')
    const name = target.username ?? target.name
    await equipBestSword()
    setupMovements()
    let swung = 0
    const deathAtStart = deathMark()

    for (let i = 0; i < 60 && target.isValid; i++) {
      if (token.cancelled) return ok(`已停止攻击，挥了 ${swung} 下`)
      // 玩家说话 → 停手
      if (hasIncomingMessage()) return ok(`攻击被打断，挥了 ${swung} 下（${name} 还没死）`)
      /**
       * 🔴 2026-12-06 加：**我自己死了就立刻停**。
       *
       * 使用者实测：「bot 使用 attack 时自己死了，也输出成功杀死了对方」。
       * 根因两处：
       *   ① 循环里从不检查 bot 是不是还活着；
       *   ② 结束判定只看 `target.isValid` —— 而 bot 一死，
       *      客户端实体列表被重置，target 也跟着 isValid=false，
       *      于是走进「打死对方」那个分支。**把我自己的死算成了对方的死。**
       *
       * 现在：死亡计数一变就报「我死了」，绝不吹牛。
       */
      if (diedDuring(token) || deathMark() !== deathAtStart) {
        return ok(`我死了，没能打完（挥了 ${swung} 下，${name} 还没死）`)
      }
      // 生命值 ≤0 也是死（有些情况客户端没及时收到死亡事件）
      if (typeof bot.health === 'number' && bot.health <= 0) {
        return ok(`我死了（生命归零），没能打完（挥了 ${swung} 下，${name} 还没死）`)
      }
      if (bot.entity.position.distanceTo(target.position) > 3.5) {
        await bot.pathfinder.goto(new goals.GoalFollow(target, 1)).catch(() => {})
      }
      if (await critJump(target)) swung++
      await sleep(500) // 跳劈节奏比平砍略慢，留出完整跳跃周期再出手
    }

    /**
     * 收尾判定：**先看我，再看对方**。
     * 这个顺序很关键 —— 我死了的时候对方实体也会失效，
     * 如果先看对方就会得出「它死了」的错误结论。
     */
    if (diedDuring(token) || deathMark() !== deathAtStart) {
      return ok(`我死了，没能打死 ${name}（挥了 ${swung} 下）`)
    }
    return ok(target.isValid
      ? `${name} 跑了，没打死（挥了 ${swung} 下）`
      : `打死 ${name}（挥手 ${swung} 次）`)
  })

  /** 吃东西回血/回饥饿 */
  const eat = (name) => guard('eat', 20000, async () => {
    const items = bot.inventory.items().filter((i) => bot.registry.foodsByName?.[i.name]
      || /cooked|bread|apple|carrot|potato|beef|porkchop|chicken|mutton|rabbit|melon|berries/i.test(i.name))
    const item = name ? items.find((i) => i.name === name) : items[0]
    if (!item) return fail('背包里没有能吃的东西')
    await bot.equip(item, 'hand')
    await bot.consume()
    return ok(`吃了 ${shortName(item.name)}，生命 ${Math.round(bot.health)}/20 饥饿 ${Math.round(bot.food)}/20`)
  })

  /** 在游戏里说话 */
  const say = (text) => {
    const t = String(text ?? '').trim()
    if (!t) return fail('要说什么？')
    bot.chat(t.slice(0, 250))
    return ok('说了：' + t.slice(0, 250))
  }

  /** 和服务端命令 */
  const command = (cmd) => {
    const c = String(cmd ?? '').trim().replace(/^\//, '')
    if (!c) return fail('要执行什么命令？')
    bot.chat('/' + c)
    return ok('执行了 /' + c)
  }

  /** 丢东西 */
  const drop = (name) => guard('drop', 15000, async () => {
    const item = name ? bot.inventory.items().find((i) => i.name === name) : bot.heldItem
    if (!item) return fail(`背包里没有 ${name ?? '手上的东西'}`)
    await bot.toss(item.type, null, item.count)
    return ok(`扔掉了 ${shortName(item.name)}×${item.count}`)
  })

  /** 拿起背包里的某样东西 */
  const equip = (name) => guard('equip', 15000, async () => {
    const item = bot.inventory.items().find((i) => i.name === name)
    if (!item) return fail(`背包里没有 ${name}`)
    await bot.equip(item, 'hand')
    return ok(`拿起了 ${shortName(item.name)}`)
  })

  /**
   * 批量采集：连续砍最近的 n 棵树（每棵都走过去、砍倒、顺手捡掉落）。
   * 这是「思考链短」的关键 —— 模型说一次「砍 3 棵树」，而不是 20 次 goto/dig。
   */
  // ───────────────────────── 批量采集（思考链短的关键）─────────────────────────

  /**
   * 扫描附近、返回最近的匹配方块。
   * 抽成公共函数的原因：chop 和 mine 原来各写一遍，两处都踩过同一个坑 ——
   * **区块还没加载时 blockAt 全返回 null**，于是瞬间报「附近没有」，看起来像坐标错了。
   * 现在统一在这里等区块、由近到远扫描、只在圆内扫。
   */
  const scanNearest = async (match, { radius = 40, vertical = 14, exclude = null, retries = 3 } = {}) => {
    const base = bot.entity.position
    const bx = Math.floor(base.x), by = Math.floor(base.y), bz = Math.floor(base.z)
    for (let attempt = 0; attempt < retries; attempt++) {
      let best = null
      for (let dx = -radius; dx <= radius; dx++) {
        const x = bx + dx
        for (let dz = -radius; dz <= radius; dz++) {
          if (dx * dx + dz * dz > radius * radius) continue
          const z = bz + dz
          for (let dy = -vertical; dy <= vertical; dy++) {
            const b = bot.blockAt(vec(x, by + dy, z))
            if (!match(b)) continue
            const key = `${b.position.x},${b.position.y},${b.position.z}`
            if (exclude?.has(key)) continue
            const d = Math.hypot(dx, dz) + Math.abs(dy) * 0.7
            if (!best || d < best.d) best = { x: b.position.x, y: b.position.y, z: b.position.z, d, key, name: b.name }
          }
        }
      }
      if (best) return best
      // 找不到：多半是区块还没到，等一下再扫（连接初期很常见）
      if (attempt < retries - 1) await sleep(2000)
    }
    return null
  }

  /**
   * 扫出**所有**匹配的方块（不是只找最近一个）。
   *
   * 🔴 2026-12-03 加。为什么需要它：
   *    `scanNearest` 每次只返回一个目标，于是 `mine` 只能
   *    「挖一个 → 重新扫 → 再开一次道」，同一片区域被反复开道。
   *    实测「挖 5 个铜矿挖掉 49 格石头」，效率只有 1/3。
   *
   *    有了全量扫描，就能一次拿到附近所有矿，排成一条不回头的路线。
   *
   * @param {function} match 判据
   * @returns {Promise<Array<{x,y,z,key,name,d}>>} 按距离升序
   */
  const scanAllTargets = async (match, { radius = 24, vertical = 12, exclude = null, retries = 2 } = {}) => {
    const base = bot.entity.position
    const bx = Math.floor(base.x), by = Math.floor(base.y), bz = Math.floor(base.z)
    for (let attempt = 0; attempt < retries; attempt++) {
      const found = []
      const seenPos = new Set()
      for (let dx = -radius; dx <= radius; dx++) {
        const x = bx + dx
        for (let dz = -radius; dz <= radius; dz++) {
          if (dx * dx + dz * dz > radius * radius) continue
          const z = bz + dz
          for (let dy = -vertical; dy <= vertical; dy++) {
            const b = bot.blockAt(vec(x, by + dy, z))
            if (!match(b)) continue
            const key = `${b.position.x},${b.position.y},${b.position.z}`
            if (exclude?.has(key) || seenPos.has(key)) continue
            seenPos.add(key)
            found.push({
              x: b.position.x, y: b.position.y, z: b.position.z,
              key, name: b.name,
              d: Math.hypot(dx, dy, dz),
            })
          }
        }
      }
      if (found.length) {
        found.sort((a, b) => a.d - b.d)
        return found
      }
      if (attempt < retries - 1) await sleep(1500)
    }
    return []
  }

  // （2026-11-30 清理：这里原来还留着一份旧版 chop/mine，没工具自动切换、
  //   没取消令牌、没自动装备——早被下面的 smartChop/smartMine 取代了，
  //   但函数定义忘了删，103 行死代码待在这从来没被调用过。现在删掉，
  //   smartChop/smartMine 在 export 里仍然对外叫 chop/mine，用法不变。）

  /**
   * 建一根柱子（跳起来垫脚往上搭），常用于脱困或搭高。
   *
   * 🔴 2026-12-02 重写。旧实现是错的：
   *   它 `placeBlock(blockAt(below), vec(0,1,0))` —— 往「脚下那块方块的上表面」放，
   *   但那个位置正是 bot 自己站着的格子，**永远放不进去**，所以 100% 失败。
   *   实测在坑里连试木板和泥土两次，都回「垫不上去（可能头顶被挡）」。
   *
   * MC 里垫柱子的正确做法是**跳起来垫**：
   *   跳 → 升到半空时脚下那格空了 → 立刻往下放方块 → 落上去 → 循环。
   * 时机是关键：放太早（还在地上）格子被自己占着；放太晚（已经下落）会踩空。
   * 所以先按跳，等约 150ms（约 3 tick，人已离地但还没到最高点）再放。
   */
  const pillar = (blocks = 3) => guard('pillar', 120000, async () => {
    const n = Math.max(1, Math.min(20, Number(blocks) || 1))
    /**
     * 挑一个**能当方块放**的东西。
     * 🔴 2026-12-02 踩的坑：原来正则写的是 /planks|dirt|cobblestone|stone|sand$/，
     *    而 `stone` 是 `stone_pickaxe` 的子串 —— 于是排序靠前的**石镐被选中了**，
     *    equip 到手上后服务端拒绝 "Server refused to place stone_pickaxe"。
     *    必须按「物品名是方块」来挑，而不是模糊匹配子串。
     */
    const PLACEABLE = /^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|pale_oak)?_?planks$|^dirt$|^cobblestone$|^cobbled_deepslate$|^stone$|^sand$|^red_sand$|^gravel$|^netherrack$|^andesite$|^diorite$|^granite$/
    const item = bot.inventory.items().find((i) => PLACEABLE.test(i.name))
    if (!item) return fail('背包里没有可以垫脚的方块（木板/泥土/圆石/沙/砾石）')
    await bot.equip(item, 'hand')

    let placed = 0
    let lastErr = ''
    for (let i = 0; i < n; i++) {
      const startY = bot.entity.position.y

      // ① 起跳
      bot.setControlState('jump', true)
      // ② 等升空（此时脚下那格已经从「被我占着」变成 air）
      await sleep(160)
      bot.setControlState('jump', false)

      // ③ 往脚下放方块：对着「脚下那块实心方块」的上面放，也就是我脚下的空格
      const p = bot.entity.position
      const fx = Math.floor(p.x), fy = Math.floor(p.y), fz = Math.floor(p.z)
      // 目标格 = 我起跳后腾出来的那一格
      const target = vec(fx, fy - 1, fz)
      const support = vec(fx, fy - 2, fz) // 它下面那块实心的，作为放置参照面
      const supportBlock = bot.blockAt(support)
      let okThis = false
      try {
        if (supportBlock && supportBlock.name !== 'air') {
          // 以脚下那块为参照面，朝上放
          await bot.placeBlock(supportBlock, vec(0, 1, 0))
          okThis = true
        } else {
          // 参照面不在地上（比如踩在半空），退一步直接对目标格下方的方块放
          const t = bot.blockAt(target)
          if (t && t.name === 'air') {
            const belowTarget = bot.blockAt(vec(fx, fy - 2, fz))
            if (belowTarget && belowTarget.name !== 'air') {
              await bot.placeBlock(belowTarget, vec(0, 1, 0))
              okThis = true
            }
          }
        }
      } catch (e) { lastErr = String(e?.message ?? e) }

      // ④ 等落地，确认真的高了一层
      await sleep(420)
      const newY = bot.entity.position.y
      if (okThis && newY > startY + 0.5) {
        placed++
      } else if (placed === 0 && i === 0) {
        // 第一层就没上去：别硬循环，直接如实说
        return fail(`垫不上去${lastErr ? `：${lastErr}` : '（起跳放方块的时机没对上）'}`
          + `\n可以先 dig 掉头顶的方块，或者 cmd 传 "tp" 上来`)
      } else {
        break // 垫了几层后卡住，如实汇报已垫高度
      }
    }

    const y = Math.floor(bot.entity.position.y)
    return placed
      ? ok(`垫了 ${placed} 格高，现在在 y=${y}`)
      : fail('垫不上去（起跳放方块的时机没对上）')
  })

  /** 跟着某个玩家走（持续跟随，直到 stop() 或跟丢） */
  /**
   * 跟随玩家 —— **设完 goal 立刻返回**，不占用 busy。
   *
   * mineflayer 的 GoalFollow 设上去之后 pathfinder 会自己持续跟着走，
   * 不需要我们自己 sleep 循环。这样你随时可以：
   *   · 发新动作（guard 会自动结束跟随）
   *   · chat / events（本来就不进 guard，但以前 busy 被占时会显得卡）
   *   · stop
   * 目标离开视野/下线时，pathfinder 会自然停下，下一次 status 能看到。
   */
  const follow = async (playerName, distance = 3) => {
    if (!bot.entity) return fail('还没进入世界')
    if (busy) return fail(`${busy} 还在进行中，等它做完再跟`)
    const name = String(playerName ?? '').trim()
    const target = name
      ? Object.values(bot.players ?? {}).find((p) => p.username === name)?.entity
      : bot.nearestEntity((e) => e.type === 'player' && e.username !== bot.username)
    if (!target) return fail(`找不到玩家${name ? ' ' + name : ''}（他不在线或太远）`)

    endPersistent('换一个新目标')
    setupMovements()
    const dist = Number(distance) || 3
    bot.pathfinder.setGoal(new goals.GoalFollow(target, dist), true)
    const who = target.username ?? '最近的玩家'
    persistent = {
      kind: 'follow',
      target: who,
      since: Date.now(),
      describe: `跟随 ${who}（距离 ${dist} 格）`,
    }
    startFollowWatch()
    return ok(`开始跟随 ${who}（距离 ${dist} 格）。随时发别的动作、stop，或者你说话都会立刻停止跟随`)
  }

  /**
   * 跟任意实体（怪/动物/掉落物）—— 同样设完 goal 就返回。
   */
  const followEntity = async (name, distance = 3) => {
    if (!bot.entity) return fail('还没进入世界')
    if (busy) return fail(`${busy} 还在进行中，等它做完再跟`)
    const key = String(name ?? '').trim().toLowerCase()
    if (!key) return fail('要跟什么？（实体名，比如 zombie / cow / item，或者玩家名）')
    const target = Object.values(bot.entities ?? {}).find((e) =>
      e !== bot.entity && (
        String(e.name ?? '').toLowerCase() === key
        || String(e.username ?? '').toLowerCase() === key
        || String(e.type ?? '').toLowerCase() === key
      ))
    if (!target) return fail(`附近找不到「${name}」（用 entities 看看有什么）`)

    endPersistent('换一个新目标')
    setupMovements()
    const dist = Number(distance) || 3
    bot.pathfinder.setGoal(new goals.GoalFollow(target, dist), true)
    const who = target.name ?? target.username ?? target.type
    persistent = {
      kind: 'follow_entity',
      target: String(who),
      since: Date.now(),
      describe: `跟随实体 ${who}（距离 ${dist} 格）`,
    }
    startFollowWatch()
    return ok(`开始跟随 ${who}（距离 ${dist} 格）。随时发别的动作、stop，或者你说话都会立刻停止`)
  }

  /** 跟随状态：在跟谁、跟了多久、还追得上吗 */
  const followStatus = () => {
    if (!persistent) return ok('现在没有在跟随或寻路')
    const p = persistent
    const secs = Math.round((Date.now() - p.since) / 1000)
    // 目标还在不在
    let alive = null
    if (p.kind === 'follow') {
      const t = Object.values(bot.players ?? {}).find((x) => x.username === p.target)?.entity
      alive = t ? `目标在 (${Math.floor(t.position.x)},${Math.floor(t.position.y)},${Math.floor(t.position.z)})，距离 ${t.position.distanceTo(bot.entity.position).toFixed(1)} 格` : '⚠ 目标不在线了'
    }
    return ok(`${p.describe}，已跟 ${secs} 秒\n${alive ?? ''}`.trim())
  }

  /** 等一会儿（游戏时间照常走；用来等怪走开、等天亮） */
  /**
   * 等一会儿 —— **兼「待在游戏里听人说话」**。
   *
   * 🔴 2026-12-02 重要改造。使用者指出的问题：
   *    「你执行跟随后结束了本轮对话，我在游戏里说话你就看不到了」。
   *    根因：消息是搭在**工具调用**上送达的。我这一轮结束、不再调工具，
   *    就再也没有「下一次工具调用」——消息全压在队列里，我永远看不到。
   *
   * 所以 wait 现在的职责有两个：
   *   ① 单纯等时间
   *   ② **在线时保持监听**：有人说话就立刻返回，并且**把内容一起带回来**，
   *      不用再多一轮工具调用才拿到。
   *
   * 这是「我这一轮结束但用户还在游戏里」时唯一可靠的消息入口。
   * 什么时候用它见工具说明里的「在线时不要结束回合」那条规则。
   */
  const wait = (seconds = 5) => guard('wait', 65000, async () => {
    const s = Math.max(1, Math.min(60, Number(seconds) || 5))
    const deadline = Date.now() + s * 1000
    const t0 = Date.now()
    while (Date.now() < deadline) {
      if (hasIncomingMessage()) {
        const waited = ((Date.now() - t0) / 1000).toFixed(1)
        const msgs = takeMessages()
        const body = msgs.length
          ? '\n\n' + formatMessages(msgs)
          : '\n（消息已被取走，用 events 或下一次动作查看）'
        return ok(`wait 被打断（有新消息），等了 ${waited} 秒（原本 ${s} 秒）${body}`)
      }
      await sleep(250)
    }
    return ok(`等了 ${s} 秒，期间没人说话`)
  })

  /** 朝某个方向随便走走（探索用；不指定坐标） */
  const wander = (dir = 'forward', seconds = 5) => guard('wander', 70000, async () => {
    const d = String(dir || 'forward').toLowerCase()
    const key = d === 'north' || d === 'n' ? 'forward' : d
    const valid = ['forward', 'back', 'left', 'right']
    const control = valid.includes(key) ? key : 'forward'
    // 先转到大致方向
    if (['north', 'south', 'west', 'east'].includes(d)) look(d)
    const s = Math.max(1, Math.min(60, Number(seconds) || 5))
    const start = bot.entity.position.clone()
    bot.setControlState(control, true)
    await sleep(s * 1000)
    bot.setControlState(control, false)
    const moved = start.distanceTo(bot.entity.position)
    const p = bot.entity.position
    return moved < 0.5
      ? fail(`朝${control}走了 ${s} 秒但几乎没动（前面被挡住了？用 safe 看看，或者 goto 指定坐标）`)
      : ok(`朝${control}走了 ${s} 秒，移动 ${moved.toFixed(1)} 格，现在在 (${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`)
  })

  /** 边走边铺一条路（默认朝前铺，可指定方向） */
  const line = (dir = 'forward', count = 8, itemName) => guard('line', 180000, async () => {
    const want = Math.max(1, Math.min(64, Number(count) || 8))
    const item = pickBuildingBlock(itemName)
    if (!item) return fail('背包里没有可以铺的方块（木板/泥土/圆石/石头）')
    if (bot.heldItem?.name !== item.name) await bot.equip(item, 'hand')
    const d = String(dir || 'forward').toLowerCase()
    let placed = 0
    for (let i = 0; i < want && (bot.heldItem?.count ?? 0) > 0; i++) {
      // 铺在自己**前方**的地面高度上（不是脚下，否则是垫自己）
      const p = bot.entity.position
      const off = DIR_OFFSET(d)
      const tx = Math.floor(p.x) + off.x
      const tz = Math.floor(p.z) + off.z
      const ty = Math.floor(p.y) - 1
      const r = await placeInner(tx, ty, tz, item.name)
      if (!r.startsWith('成功')) {
        // 前面被占了：往前走一格再试
        bot.setControlState('forward', true)
        await sleep(300)
        bot.setControlState('forward', false)
        continue
      }
      placed++
      // 走到刚铺的那格上
      bot.setControlState('forward', true)
      await sleep(320)
      bot.setControlState('forward', false)
      await sleep(120)
    }
    return placed
      ? ok(`铺了 ${placed} 格${shortName(item.name)}的路`)
      : fail('一格都没铺成（位置被占或材料不够）')
  })

  /** 后退着铺路（过峡谷/悬空用；脚下必须有东西，铺在身后） */
  const bridge = (count = 8, itemName) => guard('bridge', 180000, async () => {
    const want = Math.max(1, Math.min(64, Number(count) || 8))
    const item = pickBuildingBlock(itemName)
    if (!item) return fail('背包里没有可以铺的方块（木板/泥土/圆石/石头）')
    if (bot.heldItem?.name !== item.name) await bot.equip(item, 'hand')
    let placed = 0
    for (let i = 0; i < want && (bot.heldItem?.count ?? 0) > 0; i++) {
      const p = bot.entity.position
      // 铺在**身后**脚下那一格，然后后退，保证永远站在实心方块上
      const back = behindTile(bot)
      const r = await placeInner(back.x, back.y - 1, back.z, item.name)
      if (!r.startsWith('成功')) break
      placed++
      bot.setControlState('back', true)
      await sleep(320)
      bot.setControlState('back', false)
      await sleep(120)
    }
    return placed ? ok(`后退铺了 ${placed} 格`) : fail('一格都没铺成（身后被挡或材料不够）')
  })

  /** 挖一条 1x2 高的隧道往前走（下矿/逃命用） */
  const tunnel = (length = 8) => guard('tunnel', 240000, async () => {
    const n = Math.max(1, Math.min(32, Number(length) || 8))
    let dug = 0
    for (let i = 0; i < n; i++) {
      const p = bot.entity.position
      const off = DIR_OFFSET(facingDir(bot))
      const bx = Math.floor(p.x) + off.x
      const bz = Math.floor(p.z) + off.z
      const by = Math.floor(p.y)
      // 挖「前方下+前方向上」两格，保证人能走过去
      const r1 = await digInner(bx, by, bz)
      await digInner(bx, by + 1, bz).catch(() => {})
      if (!r1.startsWith('成功') && !r1.includes('空气')) break
      dug++
      bot.setControlState('forward', true)
      await sleep(350)
      bot.setControlState('forward', false)
      await sleep(100)
    }
    return dug ? ok(`往前挖了 ${dug} 格隧道`) : fail('挖不动（前面可能不是方块，或者头上有石头砸下来）')
  })

  /** 自动索敌并持续追杀一段时间 */
  /**
   * 自动索敌并持续追杀：
   *  · 目标选择不是「谁最近打谁」，是按「危险度 ÷ 距离」—— 苦力怕哪怕稍远
   *    也比旁边一只僵尸更该优先处理（拖久了会靠近自爆）。
   *  · 每次挥击都走跳劈，触发暴击多出伤害。
   *  · 生命≤6 或被 3 只以上包围时真的会往反方向跑开一段，不是停在原地汇报。
   */
  const hunt = (seconds = 20, radius = 16) => guard('hunt', 60000, async (token) => {
    const limit = Math.max(3, Math.min(55, Number(seconds) || 20))
    const r = Math.max(4, Math.min(48, Number(radius) || 16))
    await equipBestSword()

    // 威胁权重从 world.js 统一拿（和 perceive 用的是同一份表，不会两边改一个漏一个）
    const pickTarget = () => {
      const list = Object.values(bot.entities ?? {})
        .filter((e) => (e.type === 'mob' || e.type === 'hostile')
          && e.position.distanceTo(bot.entity.position) <= r)
      if (!list.length) return null
      return list
        .map((e) => ({ e, d: e.position.distanceTo(bot.entity.position), t: mobThreat(e.name) }))
        .sort((a, b) => (b.t / Math.max(0.5, b.d)) - (a.t / Math.max(0.5, a.d)))[0].e
    }

    const deadline = Date.now() + limit * 1000
    let killed = 0
    let swung = 0
    const deathAtStart = deathMark()
    while (Date.now() < deadline) {
      if (token.cancelled) return ok(`追杀被中止：挥了 ${swung} 下，打死 ${killed} 只`)
      /**
       * 🔴 2026-12-06 加：我自己死了就停。
       *    和 attack 同一个毛病 —— 原来只数「打死几只」，
       *    自己死了照样往下跑，最后还报一个像模像样的战绩。
       */
      if (diedDuring(token) || deathMark() !== deathAtStart) {
        return ok(`我死了，追杀中断（挥了 ${swung} 下，打死 ${killed} 只）`)
      }
      if (typeof bot.health === 'number' && bot.health <= 0) {
        return ok(`我死了（生命归零），追杀中断（挥了 ${swung} 下，打死 ${killed} 只）`)
      }
      const target = pickTarget()
      if (!target) {
        if (killed === 0) return ok(`${r} 格内没有怪`)
        break
      }

      const hp = bot.health ?? 20
      if (hp <= 6) {
        await fleeFrom(target.position)
        return ok(`打了 ${swung} 下、打死 ${killed} 只，生命只剩 ${Math.round(hp)}/20，打不过已撤退`)
      }
      // 被 3 只以上围在 4 格内：别硬拼，先拉开距离
      const surrounded = Object.values(bot.entities ?? {})
        .filter((e) => (e.type === 'mob' || e.type === 'hostile')
          && e.position.distanceTo(bot.entity.position) <= 4).length
      if (surrounded >= 3) {
        await fleeFrom(target.position)
        return ok(`被 ${surrounded} 只怪围住了，打了 ${swung} 下、打死 ${killed} 只，先撤退拉开距离`)
      }

      const d = bot.entity.position.distanceTo(target.position)
      if (d > 3) {
        setupMovements()
        await bot.pathfinder.goto(new goals.GoalFollow(target, 1)).catch(() => {})
      }
      if (target.isValid) {
        if (await critJump(target)) swung++
      } else {
        killed++
        await sleep(200)
        continue
      }
      await sleep(480) // 跳劈节奏，留出完整跳跃周期
    }
    return ok(`追杀结束：挥了 ${swung} 下，打死 ${killed} 只`)
  })

  /**
   * 睡觉：自动找最近的床 → 走过去 → 躺下 → 等到天亮。
   *
   * 对应星露谷的 sleep（GameActions.Sleep）：一条命令把「找床、走过去、睡、等到第二天」
   * 全干完，AI 不用管中间步骤。MC 里对应的是床 + 天亮判定：
   *  - 找 3 格内最近的床（白床红床都行，只要 tag 含 bed）
   *  - 走过去、右键躺下
   *  - 等时间跳到清晨（睡过夜后 timeOfDay 会变成 ~0 且一天过去）
   *  - 失败时明确说是「附近没有床」「天还没黑睡不着」还是「躺下了但没到第二天」
   */
  const sleepInBed = (timeoutSec = 120) => guard('sleep', (timeoutSec + 40) * 1000, async () => {
    const bedIds = new Set()
    for (const name of Object.keys(bot.registry?.blocksByName ?? {})) {
      if (name.endsWith('_bed')) bedIds.add(name)
    }
    // ① 先找附近的床
    let bed = null
    const base = bot.entity.position
    for (let dx = -8; dx <= 8 && !bed; dx++) {
      for (let dz = -8; dz <= 8 && !bed; dz++) {
        for (let dy = -3; dy <= 3 && !bed; dy++) {
          const b = bot.blockAt(vec(Math.floor(base.x) + dx, Math.floor(base.y) + dy, Math.floor(base.z) + dz))
          if (b && bedIds.has(b.name)) bed = b
        }
      }
    }
    if (!bed) {
      return fail('附近 8 格内没有床。先 place 一张床，或者 cmd 传 "give DeepSeek white_bed" 拿一张再 place')
    }

    // ② 天没黑是睡不了的（服务端会拒绝，而且不会给任何提示）
    const wt = worldTime(bot)
    const canSleepAtNight = wt.ticks >= 12542 || wt.ticks <= 23459
    if (!canSleepAtNight) {
      return fail(`现在是 ${wt.clock}（白天），MC 只能在夜里或雷雨天睡觉。`
        + `要么等到晚上（wait），要么用 cmd 传 "time set night" 把时间调到晚上再 sleep`)
    }

    // ③ 走到床边（属于寻路，立刻打断类）
    setupMovements()
    const goBed = (async () => {
      await bot.pathfinder.goto(new goals.GoalNear(bed.position.x, bed.position.y, bed.position.z, 2)).catch(() => {})
    })()
    const bedWatch = setInterval(() => {
      if (!hasIncomingMessage()) return
      try { bot.pathfinder.setGoal(null) } catch { /* 没在寻路 */ }
      clearInterval(bedWatch)
    }, 250)
    await goBed
    clearInterval(bedWatch)
    if (hasIncomingMessage()) return ok('sleep 被打断（你说话了）：还没走到床边')

    // ④ 躺下
    const before = bot.time?.day ?? 0
    const bed2 = bot.blockAt(bed.position)
    if (!bed2 || !bedIds.has(bed2.name)) return fail('走到床边床却不见了')
    try {
      await bot.sleep(bed2)
    } catch (e) {
      const m = String(e?.message ?? e)
      if (/not.*night|day/i.test(m)) return fail(`躺不下去：${m}（天不黑睡不了）`)
      if (/occupied|in use/i.test(m)) return fail('这张床被别人占了')
      return fail(`躺不下去：${m}`)
    }

    // ⑤ 等天亮（睡下后天会很快跳到清晨，day 会 +1）
    //    这属于「立刻打断」类：已经躺下了，但玩家说话仍然立刻返回
    //    （人躺在床上不动，消息比「等天亮」更重要）。
    const deadline = Date.now() + Math.max(30, Math.min(300, Number(timeoutSec) || 120)) * 1000
    while (Date.now() < deadline) {
      if (hasIncomingMessage()) {
        return ok('sleep 被打断（你说话了）：已经躺下，但还没到第二天')
      }
      await sleep(1000)
      const nowDay = bot.time?.day ?? 0
      const ticks = bot.time?.timeOfDay ?? 0
      if (nowDay > before) {
        const p = bot.entity.position
        return ok(`睡醒了，进入第 ${nowDay} 天（${worldTime(bot).clock}），现在在 (${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`)
      }
      // 有些情况不会推进 day（比如多人在等），但时间已经跳到清晨
      if (ticks < 1000 && before > 0) {
        return ok(`睡下了，天已经亮了（${worldTime(bot).clock}）`)
      }
    }
    return fail(`躺下了但等 ${timeoutSec} 秒还没到第二天（联机时要所有人都睡；或者有界面挡住了）`)
  })

  /**
   * 开附近的门/栅栏门。
   * MC 里门是方块状态，可以直接右键；也支持木门、铁门、栅栏门。
   */
  /**
   * 开门 / 关门。
   * @param {boolean} [wantOpen] 想让它变成开还是关；不传=确保是开的（旧的 open_door 行为）
   */
  const openDoor = (x, y, z, wantOpen) => guard('open_door', 30000, async () => {
    const doorNames = (name) => /(_door|_fence_gate|_trapdoor)$/.test(name ?? '')
    let door = null
    if (x !== undefined && y !== undefined && z !== undefined) {
      const b = bot.blockAt(vec(Number(x), Number(y), Number(z)))
      if (!b || !doorNames(b.name)) return fail(`(${x},${y},${z}) 不是门（${b ? shortName(b.name) : '读不到'}）`)
      door = b
    } else {
      // 在身边 4 格内找
      const base = bot.entity.position
      for (let dx = -4; dx <= 4 && !door; dx++) {
        for (let dz = -4; dz <= 4 && !door; dz++) {
          for (let dy = -1; dy <= 2 && !door; dy++) {
            const b = bot.blockAt(vec(Math.floor(base.x) + dx, Math.floor(base.y) + dy, Math.floor(base.z) + dz))
            if (b && doorNames(b.name)) door = b
          }
        }
      }
      if (!door) return fail('附近 4 格内没有门')
    }

    const isOpen = door.getProperties?.()?.open === true
    const target = wantOpen === undefined ? true : !!wantOpen
    if (isOpen === target) {
      return ok(target ? '这扇门已经是开的' : '这扇门已经是关的')
    }

    setupMovements()
    if (bot.entity.position.distanceTo(door.position.offset(0.5, 0.5, 0.5)) > 3.5) {
      await bot.pathfinder.goto(new goals.GoalNear(door.position.x, door.position.y, door.position.z, 2)).catch(() => {})
    }
    try {
      await bot.activateBlock(door)
    } catch (e) {
      return fail(`${target ? '开' : '关'}门失败：${e?.message ?? e}`)
    }
    await sleep(400)
    const after = bot.blockAt(door.position)
    const nowOpen = after?.getProperties?.()?.open === true
    return nowOpen === target
      ? ok(`${target ? '开' : '关'}了 ${shortName(door.name)}（在 ${door.position.x},${door.position.y},${door.position.z}）`)
      : fail(`点了但门没${target ? '开' : '关'}（可能是铁门需要按钮，或者被别人锁了）`)
  })

  /** 蹲下/潜行 开或关 */
  const sneak = (on = true) => {
    bot.setControlState('sneak', !!on)
    return ok(on ? '开始潜行（不会掉下边缘，但走得更慢）' : '不再潜行')
  }

  /** 疾跑 开或关 */
  const sprint = (on = true) => {
    bot.setControlState('sprint', !!on)
    return ok(on ? '开始疾跑' : '停下疾跑')
  }

  /**
   * 用一下手里的东西（右键）。
   * ⚠ mineflayer 的 controlState 只有 forward/back/left/right/jump/sprint/sneak，
   *   没有 "use" —— 写 setControlState('use') 会抛 "invalid control: use"（踩过）。
   *   右键在协议里是 bot.activateItem()（持续按）和 bot.deactivateItem()（松开）。
   */
  const use = (on = true) => {
    if (on) {
      bot.activateItem()
      return ok('按住了使用键（右键）。吃东西用 eat；放方块用 place')
    }
    bot.deactivateItem()
    return ok('松开了使用键')
  }

  /** 吃东西（旧名 consume 的别名，语义更明确） */
  const consume = (name) => eat(name)

  /** 手里的东西换成指定格（物品名） */
  const equipSlot = (name) => equip(name)

  /**
   * 最近这一侧看到的消息/事件。
   * ⚠ mineflayer 拿不到服务端日志；因此这里给的是「客户端收到过的 chat 和系统消息」，
   *   真正要排服务端问题还得读 fabric-server\logs\latest.log（用 pwsh 读）。
   *   与其假装能读，不如说清楚边界。
   */
  const logs = (lines = 20) => {
    const n = Math.max(1, Math.min(50, Number(lines) || 20))
    const buf = bot._mcRecentMessages ?? []
    if (!buf.length) {
      return ok('这一侧还没收到过消息。服务端日志在 <serverDir>/logs/latest.log（用 Get-Content -Tail 读）')
    }
    return ok(`最近 ${Math.min(n, buf.length)} 条消息：\n` + buf.slice(-n).join('\n'))
  }

  /**
   * 建筑保护：把一片立方形区域标记为「别碰」。
   * 为什么需要：AI 挖矿、清理场地时很容易顺手把墙挖穿、把地板挖掉——
   * 一旦真挖了就只能靠服务端回档。这里在动作层直接拦住，比事后补救可靠。
   *
   * 用法：
   *   protect add <名称> [x1 y1 z1 x2 y2 z2]   不给坐标=以自己为中心、半径 8 的立方体
   *   protect del <名称>
   *   protect list
   *   protect check <x> <y> <z>
   */
  const protect = (action = 'list', args = {}) => {
    const act = String(action || 'list').toLowerCase()

    if (act === 'list') {
      if (!protectedZones.size) return ok('现在没有受保护的区域')
      const lines = [...protectedZones].map(([name, z]) =>
        `- 「${name}」 x:${z.x1}~${z.x2}  y:${z.y1}~${z.y2}  z:${z.z1}~${z.z2}${z.note ? `  ${z.note}` : ''}`)
      return ok(`${protectedZones.size} 个受保护区域：\n${lines.join('\n')}`)
    }

    if (act === 'clear') {
      const n = protectedZones.size
      protectedZones.clear()
      return ok(`清掉了 ${n} 个保护区域`)
    }

    if (act === 'del') {
      const name = String(args.name ?? '').trim()
      if (!name) return fail('要删哪个？protect del name=区域名')
      if (!protectedZones.has(name)) return fail(`没有叫「${name}」的保护区域（protect list 看看有哪些）`)
      protectedZones.delete(name)
      return ok(`删掉了保护区域「${name}」`)
    }

    if (act === 'check') {
      const { x, y, z } = pickCoords(args)
      if (x === null) return fail('要给 x y z')
      const hit = protectedBy(x, y, z)
      return ok(hit ? `(${x},${y},${z}) 在受保护区域「${hit}」里` : `(${x},${y},${z}) 不在任何保护区域内`)
    }

    if (act === 'add') {
      const name = String(args.name ?? '').trim() || `区域${protectedZones.size + 1}`
      if (protectedZones.has(name)) return fail(`已经有叫「${name}」的保护区域了（先 protect del 再建）`)
      let zone
      const p = pickCoords(args)
      if (p.x === null) {
        // 不给坐标：以自己为中心 8 格
        const me = bot.entity.position
        const cx = Math.floor(me.x), cy = Math.floor(me.y), cz = Math.floor(me.z)
        zone = { x1: cx - 8, y1: cy - 4, z1: cz - 8, x2: cx + 8, y2: cy + 8, z2: cz + 8 }
      } else {
        zone = { x1: p.x1, y1: p.y1, z1: p.z1, x2: p.x2, y2: p.y2, z2: p.z2 }
      }
      zone.note = String(args.note ?? '').slice(0, 80)
      protectedZones.set(name, zone)
      const vol = (Math.abs(zone.x2 - zone.x1) + 1) * (Math.abs(zone.y2 - zone.y1) + 1) * (Math.abs(zone.z2 - zone.z1) + 1)
      return ok(`已保护「${name}」：x ${zone.x1}~${zone.x2}, y ${zone.y1}~${zone.y2}, z ${zone.z1}~${zone.z2}（${vol} 格）`
        + '\n之后 dig / chop / mine / tunnel / place 碰到这块会拒绝')
    }

    return fail(`不认识的 protect 操作「${action}」，用 add / del / list / check / clear`)
  }

  /**
   * 诊断「这个方块用什么工具、挖不挖得动、要多久」。
   * 挖之前先问一下，比硬挖一次失败再猜要省。
   */
  const tool = (x, y, z) => {
    if (x === undefined || y === undefined || z === undefined) {
      // 没给坐标：看手里拿的东西能挖什么、背包里有什么工具
      const held = bot.heldItem
      const tools = bot.inventory.items()
        .map((i) => ({ i, t: parseTool(i.name) }))
        .filter((x2) => x2.t.kind)
        .sort((a, b) => b.t.tier - a.t.tier)
      const lines = []
      lines.push(held ? `手上：${shortName(held.name)}（${parseTool(held.name).kind ?? '不是工具'}，${parseTool(held.name).tier} 级）` : '手上：空')
      if (!tools.length) lines.push('背包里没有工具')
      else {
        lines.push('背包里的工具（从好到差）：')
        for (const { i, t } of tools) lines.push(`- ${shortName(i.name)}  ${kindName(t.kind)} ${t.tier} 级`)
      }
      return ok(lines.join('\n'))
    }
    const b = bot.blockAt(vec(Number(x), Number(y), Number(z)))
    if (!b) return fail(`(${x},${y},${z}) 读不到方块`)
    if (b.name === 'air') return fail(`(${x},${y},${z}) 是空气`)
    const need = requiredTool(bot, b)
    const pick = chooseTool(bot, b)
    const lines = [`${shortName(b.name)}（${b.name}）`]
    lines.push(`需要：${need.kind ? kindName(need.kind) : '徒手'}${need.minTier > 0 ? `，至少 ${need.minTierName}` : '（等级不限）'}`)
    if (pick.blocked) lines.push(`⚠ 现在挖不了：${pick.blockedReason}`)
    else if (pick.item) lines.push(`会用：${pick.item.name}${pick.reason ? `（${pick.reason}）` : ''}`)
    else lines.push('会用：徒手')
    lines.push(`估计耗时：${describeDig(bot, b).split('；').slice(-1)[0]}`)
    return ok(lines.join('\n'))
  }

  /** 看背包里最好的几把工具（挖矿前确认带没带够） */
  const bestTool = (kind) => {
    const want = kind ? String(kind).toLowerCase() : null
    const byKind = new Map()
    for (const i of bot.inventory.items()) {
      const t = parseTool(i.name)
      if (!t.kind) continue
      if (want && t.kind !== want) continue
      const cur = byKind.get(t.kind)
      if (!cur || t.tier > cur.tier) byKind.set(t.kind, { tier: t.tier, item: i, material: t.material })
    }
    if (!byKind.size) {
      return ok(want ? `背包里没有${kindName(want)}` : '背包里没有任何工具')
    }
    const lines = [...byKind.entries()].map(([k, v]) =>
      `- ${kindName(k)}：最好的是 ${shortName(v.item.name)}（${v.tier} 级）`)
    return ok('背包里的最好工具：\n' + lines.join('\n'))
  }

  /** 手上换成某类工具里最好的一把（kind: pickaxe / axe / shovel / hoe） */
  const equipBest = (kind) => {
    const want = String(kind ?? '').toLowerCase().trim()
    if (!want) return fail('要换哪类工具？（pickaxe 镐 / axe 斧 / shovel 锹 / hoe 锄）')
    const candidates = bot.inventory.items()
      .map((i) => ({ i, t: parseTool(i.name) }))
      .filter((x) => x.t.kind === want)
      .sort((a, b) => b.t.tier - a.t.tier)
    if (!candidates.length) return fail(`背包里没有${kindName(want)}`)
    const best = candidates[0]
    bot.equip(best.i, 'hand').catch(() => {})
    return ok(`换上了 ${shortName(best.i.name)}（${best.t.tier} 级，最好的那把）`)
  }

  /**
   * 手工直线穿越一扇开着的门（pathfinder 过门有上游缺陷，见下）。
   *
   * 为什么需要这个：
   *   pathfinder 的 A* 规划层面认为开着的门等同空地（Movements.getBlock 补丁后），
   *   但 mineflayer 的物理碰撞层面，开着的门仍然占着半格实体（门板厚度）。
   *   A* 不知道「只有半边能走」，所以会规划出「笔直走向格子中心」的路线，
   *   执行时撞上没让开的那一半，卡死不动——这是规划层和物理层的认知差，
   *   不是哪个超时或参数没调对，必须用真实移动校验来处理。
   *
   * 2026-11-30 重新打磨：原来用门的 shapes 数组算「哪一半是空的」，
   *   对单一朝向测试过是对的，但换个门朝向/变种（比如朝向反过来、
   *   不同材质门的 shapes 数组顺序不一样）公式就会算错，表现为
   *   「门打开了还是走不出去」。现在改成**实测探路**：
   *   先试直走，卡住了就依次挪到几个候选横向位置重试，
   *   哪个位置能走通就是哪个——不猜公式，直接用结果说话，
   *   对任意门朝向/变种都一样可靠。
   *
   * @returns {Promise<{ok:boolean, moved:number, note:string}>}
   */
  const walkThroughDoor = async (doorBlock) => {
    const doorPos = doorBlock.position
    const props = doorBlock.getProperties?.() ?? {}
    const facing = props.facing ?? 'north'
    // facing 是门的正面朝向；穿过方向是它的法线
    const axis = (facing === 'north' || facing === 'south') ? 'z' : 'x'

    const start = bot.entity.position.clone()
    const cellX = doorPos.x, cellZ = doorPos.z
    // 先确认自己在门的哪一侧：+1 表示在坐标大的那一侧
    const mySide = axis === 'z'
      ? (start.z > cellZ + 0.5 ? 1 : -1)
      : (start.x > cellX + 0.5 ? 1 : -1)
    const targetSide = -mySide // 要穿到相反的一侧

    // yaw 对应关系是实测的：yaw=0 朝北(-z)，yaw=π 朝南(+z)，
    // yaw=-π/2 朝东(+x)，yaw=+π/2 朝西(-x)。
    const faceDoor = () => {
      if (axis === 'z') bot.look(targetSide > 0 ? Math.PI : 0, 0, true)
      else bot.look(targetSide > 0 ? -Math.PI / 2 : Math.PI / 2, 0, true)
    }

    let moved = 0
    const stepForward = async (ms = 220) => {
      const before = bot.entity.position.clone()
      faceDoor()
      bot.setControlState('forward', true)
      await sleep(ms)
      bot.setControlState('forward', false)
      await sleep(100)
      const d = before.distanceTo(bot.entity.position)
      moved += d
      return d
    }

    // 判定「过门」改宽：只要越过门格中线就算穿过，不用等完全离开门格
    const midOf = () => (axis === 'z' ? cellZ + 0.5 : cellX + 0.5)
    const crossedNow = () => {
      const p = bot.entity.position
      const cur = axis === 'z' ? p.z : p.x
      return targetSide > 0 ? cur > midOf() : cur < midOf()
    }

    // 横向走到一个绝对坐标（走到就停，不是按固定时间盲走，带超时兜底）
    const strafeTo = async (lateralTarget, maxMs = 900) => {
      const deadline = Date.now() + maxMs
      while (Date.now() < deadline) {
        const cur = axis === 'z' ? bot.entity.position.x : bot.entity.position.z
        const err = lateralTarget - cur
        if (Math.abs(err) < 0.1) return
        // 面朝 ±z 时横向是 ±x（right=+x）；面朝 ±x 时横向是 ±z（left=+z，和上面相反）
        const ctrl = axis === 'z' ? (err > 0 ? 'right' : 'left') : (err > 0 ? 'left' : 'right')
        bot.setControlState(ctrl, true)
        await sleep(90)
        bot.setControlState(ctrl, false)
        await sleep(70)
      }
    }

    faceDoor()
    await sleep(150)

    // ① 先试直接往前走——很多时候门洞够宽，门又恰好朝我这边开，根本不需要对半
    let got = await stepForward(250)

    // ② 卡住了：依次挪到几个候选横向落点再试，哪个通就用哪个
    //    门宽 1 格、身体宽 0.6，±0.28~0.45 基本覆盖「门板占左半/占右半」两种情况
    if (!crossedNow() && got < 0.15) {
      const center = axis === 'z' ? cellX + 0.5 : cellZ + 0.5
      const offsets = [-0.28, 0.28, -0.45, 0.45]
      for (const off of offsets) {
        if (crossedNow()) break
        await strafeTo(center + off)
        faceDoor()
        await sleep(80)
        const d = await stepForward(250)
        if (crossedNow() || d > 0.3) break
      }
    }

    // ③ 过了中线继续推进，彻底离开门框那两格——否则下次寻路又会在门槛边卡住
    for (let i = 0; i < 16 && !crossedNow(); i++) {
      const d = await stepForward(200)
      if (d < 0.05) break // 真走不动了，别无限循环空转
    }
    if (crossedNow()) {
      for (let i = 0; i < 3; i++) await stepForward(200)
    }

    const crossed = crossedNow()
    return {
      ok: crossed,
      moved,
      note: `穿门(${axis}轴, ${targetSide > 0 ? '+x/+z' : '-x/-z'}方向) ${crossed ? '成功' : '没过去'}，位移 ${moved.toFixed(1)} 格`,
    }
  }

  /**
   * 找身边最近的开着的门。
   * ⚠ 选门必须考虑**朝向对齐**：房子里常常两扇门并排（本例就是 x=-3 / x=-2），
   *   最近的那扇未必正对着 bot 要去的方向，瞄准错的门会撞墙。
   * 所以：优先选「穿过它能让我更靠近目标」的那扇；给 target 时按收益排序。
   */
  const findOpenDoorNearby = (maxDist = 4, target = null) => {
    const me = bot.entity.position
    const cands = []
    for (let dx = -maxDist; dx <= maxDist; dx++) {
      for (let dz = -maxDist; dz <= maxDist; dz++) {
        for (let dy = -2; dy <= 2; dy++) {
          const b = bot.blockAt(vec(Math.floor(me.x) + dx, Math.floor(me.y) + dy, Math.floor(me.z) + dz))
          if (!b || !/(_door|_fence_gate)$/.test(b.name)) continue
          if ((b.getProperties?.() ?? {}).open !== true) continue
          // 同一扇门的上下半去重
          const key = `${b.position.x},${b.position.z}`
          if (cands.some((c) => c.key === key)) continue
          const d = b.position.distanceTo(me)
          let gain = 0
          if (target) {
            // 穿过这扇门之后离目标能近多少（门后一格估算）
            const props = b.getProperties?.() ?? {}
            const axis = (props.facing === 'north' || props.facing === 'south') ? 'z' : 'x'
            const other = axis === 'z'
              ? { x: b.position.x, y: b.position.y, z: b.position.z + (me.z > b.position.z ? -1 : 1) }
              : { x: b.position.x + (me.x > b.position.x ? -1 : 1), y: b.position.y, z: b.position.z }
            const before = Math.hypot(me.x - target.x, me.z - target.z)
            const after = Math.hypot(other.x - target.x, other.z - target.z)
            gain = before - after
          }
          cands.push({ b, d, key, gain })
        }
      }
    }
    if (!cands.length) return null
    // 有目标就优先「收益最大」，同收益再按距离
    cands.sort((a, b) => (target ? (b.gain - a.gain) || (a.d - b.d) : a.d - b.d))
    return cands[0].b
  }

  // 把后面定义的穿门函数接到前面的变量上（goTo 运行时用）
  doorWalker = walkThroughDoor
  doorFinder = findOpenDoorNearby
  const plan = async (x, y, z, opts = {}) => {
    const tx = Number(x), tz = Number(z)
    const ty = y === null || y === undefined || y === '' ? null : Number(y)
    const range = Math.max(0, Math.min(8, Number(opts.range ?? 1)))
    const m = setupMovements({ canDig: !!opts.dig, tower: !!opts.tower })
    const goal = ty === null ? new goals.GoalNearXZ(tx, tz, range) : new goals.GoalNear(tx, ty, tz, range)
    let r
    try {
      r = await bot.pathfinder.getPathTo(m, goal, Number(opts.timeoutMs) || 5000)
    } catch (e) {
      return fail(`规划出错：${e?.message ?? e}`)
    }
    const path = r.path ?? []
    if (!path.length) {
      return fail(`规划不出路线（status=${r.status}）。目标 (${tx},${ty ?? '任意'},${tz}) 走不到。`
        + `\n可能是：被墙围死、目标在方块里、落差超过 ${m.maxDropDown} 格、或者门/活板门挡着`)
    }
    const head = path.slice(0, 10).map((p) => `(${p.x},${p.y},${p.z})`)
    return ok(`规划成功（status=${r.status}），路线 ${path.length} 步：\n${head.join(' → ')}`
      + (path.length > 10 ? ` …共 ${path.length} 步` : '')
      + `\n末点：(${path[path.length - 1].x},${path[path.length - 1].y},${path[path.length - 1].z})`)
  }

  /** 附近实体简表（旧手册的 near）：一句话说清「谁在附近」 */
  const near = (radius = 8) => {
    const r = Math.max(1, Math.min(32, Number(radius) || 8))
    const me = bot.entity
    if (!me) return fail('还没进入世界')
    const list = Object.values(bot.entities ?? {})
      .filter((e) => e !== me && e.type !== 'player' && e.position.distanceTo(me.position) <= r)
      .map((e) => ({ e, d: e.position.distanceTo(me.position) }))
      .sort((a, b) => a.d - b.d)
    const others = Object.values(bot.players ?? {}).filter((p) => p.entity && p.username !== bot.username)
    if (!list.length && !others.length) return ok(`${r} 格内没有别的东西`)
    const bits = []
    for (const p of others) {
      const d = p.entity.position.distanceTo(me.position)
      if (d <= r) bits.push(`👤${p.username}(${Math.round(d)}格)`)
    }
    const byName = new Map()
    for (const { e, d } of list) {
      const key = e.name || e.type
      const cur = byName.get(key)
      if (!cur) byName.set(key, { n: 1, d })
      else { cur.n++; if (d < cur.d) cur.d = d }
    }
    for (const [k, v] of byName) bits.push(`${k}×${v.n}(最近${Math.round(v.d)}格)`)
    return ok(`${r} 格内：${bits.join('  ')}`)
  }


  // ───────────────────────── 新增智能功能 ─────────────────────────

  /**
   * 智能伐木挖矿后自动检测背包，提示可合成什么。
   * 在 chop/mine 结束后由内部调用。
   */
  /**
   * 看背包现在能合成什么（给 mine/chop 当附加提示用，也可以单独当命令调）。
   * @param {boolean} standalone true=当命令直接调用，没建议时也要给一句明确的回答，
   *                             不能返回空串（空串会让工具那边显示「(no output)」，
   *                             看起来像坏了，其实只是「没什么要提示的」）
   */
  const checkCraftable = (standalone = false) => {
    const items = bot.inventory.items()
    const counts = {}
    for (const i of items) counts[i.name] = (counts[i.name] || 0) + i.count
    const suggestions = []
    // 木材 → 建议合成木板 → 工作台 → 木镐
    const logs = Object.keys(counts).filter((k) => /_log$/.test(k))
    if (logs.length && !counts['crafting_table']) {
      suggestions.push('有木材，可以 craft oak_planks 再 craft crafting_table')
    }
    if (counts['crafting_table'] && !Object.keys(counts).some((k) => /_pickaxe/.test(k))) {
      const planks = Object.keys(counts).filter((k) => /_planks$/.test(k))
      if (planks.length) suggestions.push('有木板，可以 craft wooden_pickaxe 开始挖矿')
    }
    // 石头 → 石镐
    const stone = (counts['cobblestone'] || 0) + (counts['stone'] || 0)
    const hasPick = Object.keys(counts).some((k) => /_pickaxe/.test(k))
    if (stone >= 3 && hasPick) {
      const pickTier = (() => {
        const p = items.find((i) => /_pickaxe$/.test(i.name))
        return p ? p.name.split('_')[0] : 'wooden'
      })()
      if (pickTier === 'wooden') suggestions.push(`有 ${stone} 块圆石，可以 craft stone_pickaxe 升级工具`)
    }

    if (standalone) {
      if (!items.length) return '成功：背包是空的，没东西可合成。先去 chop 砍点木头'
      const list = Object.entries(counts).map(([n, c]) => `${shortName(n)}×${c}`).join('、')
      const body = suggestions.length
        ? '\n💡 ' + suggestions.join('\n💡 ')
        : '\n（暂时没有明显的下一步可合成的东西；想做什么直接说 craft <物品名>）'
      return `成功：背包里现在有 ${list}${body}`
    }
    /**
     * 作为动作的「附加提示」返回时，只提**新出现**的建议。
     *
     * 🔴 2026-12-03 使用者反馈：回显可读性差、有重复。
     *    实测：`mine` 末尾永远跟着「💡 有木材，可以 craft oak_planks...」，
     *    这跟本次挖矿无关，是**整个背包的评估**，每次都刷一遍，纯噪音。
     *
     * 现在按「单条建议」去重：已经提过的就不再提，
     * 只有背包里真出现了新可能性（比如第一次凑够圆石）才说一句。
     */
    if (!suggestions.length) return ''
    const said = checkCraftable._said ?? (checkCraftable._said = new Set())
    const fresh = suggestions.filter((s) => !said.has(s))
    if (!fresh.length) return '' // 全是提过的，闭嘴
    for (const s of fresh) said.add(s)
    return `\n💡 ${fresh[0]}` // 一次只说一条，别堆
  }

  /**
   * smartChop：智能伐木
   * - 自动估算需要多少木头才能完成后续任务（做工作台=4块木板=1原木）
   * - 砍完自动整理（合成木板）并提示可以做什么
   * - 附赠：发现有更好的斧头配方时自动提示
   */
  const smartChop = (count = 3, autocraft = true) => guard('chop', 300000, async (token) => {
    const n = Math.max(1, Math.min(10, Number(count) || 3))
    const isLog = (b) => b && b.name !== 'air' && /(_log|_wood|_stem)$/.test(b.name)
    const before = bot.inventory.items().reduce((s, i) => s + i.count, 0)
    let done = 0, lastErr = ''

    // 先自动装备最好的斧（没有斧用手也能砍，下面 digInner 会判）
    await equipBestTool('_axe')

    /**
     * 扫描**所有**可砍的树，按水平距离从近到远返回。
     *
     * 返回的是每棵树的**树干底部**（同一水平坐标取最低那段）。
     * 一次扫完再挑，比「每次重新扫最近的一棵」快得多，
     * 也避免同一棵树的不同段被当成不同目标（旧实现的真问题）。
     */
    const scanTrees = () => {
      const base = bot.entity.position
      const bx = Math.floor(base.x), by = Math.floor(base.y), bz = Math.floor(base.z)
      const R = 40
      const trees = new Map() // "x,z" → 最低那段
      for (let dx = -R; dx <= R; dx++) {
        const x = bx + dx
        for (let dz = -R; dz <= R; dz++) {
          if (dx * dx + dz * dz > R * R) continue
          const z = bz + dz
          for (let dy = -14; dy <= 14; dy++) {
            const b = bot.blockAt(vec(x, by + dy, z))
            if (!isLog(b)) continue
            const col = `${x},${z}`
            const cur = trees.get(col)
            if (!cur || b.position.y < cur.y) {
              trees.set(col, { x: b.position.x, y: b.position.y, z: b.position.z, col, d: Math.hypot(dx, dz) })
            }
          }
        }
      }
      return [...trees.values()].sort((a, b) => a.d - b.d)
    }

    const chopped = new Set() // 已经处理过的树（按 x,z），防止重复
    let emptyScans = 0 // 连续几次扫不到树（位置漂移了就重扫）
    for (let round = 0; round < n * 3 && done < n; round++) {
      if (shouldStop(token)) break
      // 🔴 每砍一棵都**重新扫**：砍完/砍失败后 bot 会被寻路带走几格，
      //    开头扫出来的坐标很快就过时了 —— 实测会出现「明明附近有树却说找不到」。
      const trees = scanTrees().filter((t) => !chopped.has(t.col))
      if (!trees.length) {
        emptyScans++
        if (emptyScans >= 2) break
        await sleep(400)
        continue
      }
      emptyScans = 0
      const tree = trees[0]
      chopped.add(tree.col)
      const r = await fellInner(tree.x, tree.y, tree.z)
      if (r.startsWith('成功')) {
        done++
        await pickupInner().catch(() => {})
      } else {
        lastErr = r // 砍不动就换下一棵，不整轮退出
      }
    }

    if (diedDuring(token)) {
      const after2 = bot.inventory.items().reduce((s, i) => s + i.count, 0)
      return ok(`砍了 ${done} 棵就被打断了 —— **我死了**（已经复活回出生点）`
        + `\n背包 +${after2 - before}（死时掉在原地的东西没了）`)
    }

    if (!done) {
      const p = bot.entity.position
      return fail(`附近找不到能砍的树（我站在 ${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}）。`
        + `用 find name=_log radius=64 找树的方向，goto 过去再 chop${lastErr ? `；上次失败：${lastErr}` : ''}`)
    }

    const after = bot.inventory.items().reduce((s, i) => s + i.count, 0)
    const wood = bot.inventory.items().filter((i) => /_log|_wood|_stem/.test(i.name)).reduce((s, i) => s + i.count, 0)
    // autopsy：每棵树平均拿到几段木头，偏少说明没砍干净
    const perTree = (wood / Math.max(1, done)).toFixed(1)
    const lines = [`砍了 ${done} 棵树，木头 ${wood} 个（背包 +${after - before}）`]
    if (wood > 0 && Number(perTree) < 2 && done >= 2) {
      lines.push(`⚠ 平均每棵只拿到 ${perTree} 段，可能没砍到底`)
    }
    const hint = checkCraftable()
    return ok(lines.join('\n') + hint)
  })

  /**
   * smartMine：智能挖矿
   * - 自动切换到最合适的工具
   * - 挖完自动拾取
   * - 感知到危险（熔岩/虚空）自动先铺路再挖
   * - 完成后提示可以升级的工具
   */
  const smartMine = (name, count = 8) => guard('mine', 300000, async (token) => {
    const n = Math.max(1, Math.min(30, Number(count) || 8))
    /**
     * 目标方块名匹配。
     *
     * 🔴 2026-12-04 修：原来 `ids = [name]` 是**精确匹配**，
     *    于是 `mine diamond_ore` 找不到 `deepslate_diamond_ore` ——
     *    实测「附近 20 格内没有可挖的钻石矿」，可 6 格内明明有 114 个。
     *    深层变体（deepslate_*）在 y<-8 之后基本取代了浅层矿，两种都得认。
     *
     * 规则：精确名；或同名的 `deepslate_` 变体（deepslate_diamond_ore 等）。
     */
    const ids = name ? [name] : ['_ore', 'stone', 'cobblestone']
    const matchId = (blockName, id) => {
      if (blockName === id) return true
      if (id.startsWith('_')) return blockName.endsWith(id)
      if (!id.startsWith('deepslate_') && blockName === 'deepslate_' + id) return true
      return false
    }
    const before = bot.inventory.items().reduce((s, i) => s + i.count, 0)
    const seen = new Set()
    let done = 0, skipped = [], warned = new Set()
    const gotKinds = {} // 实际挖到的方块种类 → 数量（回显要说清挖了什么）
    let dugTunnel = 0   // 为接近矿而顺手挖掉的石头/岩石数量
    let tunnelNote = '' // 开道失败的原因

    // 先自动装备最佳镐子
    await equipBestTool('_pickaxe')

    const diggable = (b) => {
      if (!b || b.name === 'air') return false
      if (!ids.some((id) => matchId(b.name, id))) return false
      const pick = chooseTool(bot, b)
      if (pick.blocked) {
        if (!skipped.some((s) => s.name === b.name)) skipped.push({ name: b.name, why: pick.blockedReason })
        return false
      }
      return true
    }

    /**
     * `tunnelTo` —— 朝某个坐标**自动开一条能走的通道**（挖矿道）。
     *
     * 🔴 使用者 2026-12-03 的要求：
     *    「找矿石时应该把各种石头岩石顺手挖开，自动化。比如前方有铁矿，
     *      中间隔着十个石头，既不能绕路也不能直接挖，就要挖开石头 ——
     *      挖石头不能让 AI 去判断，而要做成自动化。」
     *
     * 所以这里**完全不让调用方参与**：给一个目标坐标，它自己决定怎么开道。
     * 算法（真人挖矿的做法）：
     *   ① 每轮看自己和目标的位置差：|dx| / |dy| / |dz|
     *   ② 朝差距**最大的那个轴**挖一格（这样通道最短，不会绕圈）
     *   ③ 挖之前把那一格上方也挖开（1×2 通道，人能站着走过去）
     *   ④ 挖完往前走一步，站进新开的格子
     *   ⑤ 重复直到距离目标 ≤ 2 格（可以伸手挖到了）
     *
     * 安全：不碰基岩/水/岩浆/保护区域；挖到危险方块就停并如实汇报。
     *
     * @param {number} tx2 目标 x
     * @param {number} ty2 目标 y
     * @param {number} tz2 目标 z
     * @param {object} token 取消令牌
     * @returns {Promise<{ok:boolean, dug:number, reason?:string}>}
     */
    /**
     * 朝相邻的一格移动。**刻意不用 pathfinder**。
     *
     * 🔴 2026-12-04 修两个导致「来回绕」的 bug（使用者实测观察到的）：
     *
     *   bug① **转头和前进没对齐**：
     *      `await bot.lookAt(...)` 之后立刻 `setControlState('forward')`，
     *      但 lookAt 是异步的、发包到服务端才有朝向 —— 人经常还朝着旧方向，
     *      于是「往东走」变成「往反方向走两步」。这正是绕圈的根因。
     *      修法：转向后**等朝向真的到位**再前进（检查 yaw 误差）。
     *
     *   bug② **走不到就放弃，不做校正**：
     *      900ms 内没进 0.35 格就松手，人停在半路。下一次 tunnelTo 又从当前位置
     *      重新规划，偏移逐次累积 → 视觉上就是「挖一个又绕回来」。
     *      修法：**闭环校正** —— 每 60ms 重算一次目标要的朝向并修正，
     *      直到真进格（最多 1.5 秒），期间持续按住 forward。
     *
     *   bug③ **垂直移动后不校正水平**：
     *      挖空脚下坠落时，落点可能偏出目标格。修法：落稳后再做一次水平微调。
     */
    const moveOneStep = async (nx, ny, nz) => {
      const p0 = bot.entity.position
      const dy = ny - Math.floor(p0.y)

      // ① 往上：跳（跳完可能还差半格，做一次水平校正）
      if (dy >= 1) {
        bot.setControlState('jump', true)
        await sleep(280)
        bot.setControlState('jump', false)
        await sleep(220)
        await strafeToCell(nx, nz, 700)
        return
      }

      // ② 往下：挖空脚下，等坠落；落稳后校正水平
      if (dy <= -1) {
        const under = bot.blockAt(vec(Math.floor(p0.x), Math.floor(p0.y) - 1, Math.floor(p0.z)))
        if (under && under.name !== 'air' && !/^(bedrock|barrier|water|lava)/.test(under.name)) {
          await digInner(Math.floor(p0.x), Math.floor(p0.y) - 1, Math.floor(p0.z), { tunnel: true }).catch(() => {})
        }
        await sleep(650)
        await strafeToCell(nx, nz, 700)
        return
      }

      // ③ 水平：闭环走过去（转向到位 → 持续前进 → 到位即停）
      await strafeToCell(nx, nz, 1500)
    }

    /**
     * 闭环走到某格的**正中心**。每 60ms 重算朝向并修正，直到误差 <0.18 格。
     * 这是「不绕圈」的关键：不信任一次转向，边走边纠。
     */
    const strafeToCell = async (nx, nz, ms = 1500) => {
      const deadline = Date.now() + ms
      let pressing = false
      try {
        while (Date.now() < deadline) {
          const q = bot.entity.position
          const dx = (nx + 0.5) - q.x
          const dz = (nz + 0.5) - q.z
          const dist = Math.hypot(dx, dz)
          if (dist < 0.18) break // 到格心，收手
          // 目标朝向 = atan2(-dx, -dz)：MC 里 yaw=0 朝 -z（北），顺时针为正
          const wantYaw = Math.atan2(-dx, -dz)
          try { await bot.look(wantYaw, 0, true) } catch { /* 转不了就直走 */ }
          if (!pressing) { bot.setControlState('forward', true); pressing = true }
          // 快到了就别冲过头（距离 <0.5 时松一下手）
          if (dist < 0.5) {
            bot.setControlState('forward', false)
            pressing = false
          }
          await sleep(60)
        }
      } finally {
        if (pressing) bot.setControlState('forward', false)
        await sleep(60)
      }
    }

    /**
     * `tunnelTo` —— 朝目标**预规划一条最短路线，然后照路线逐格挖过去**。
     *
     * 🔴 2026-12-03 重写，起因是使用者观察到「挖一格就往反方向走两步再回来，
     *    挖一个再绕一圈，太呆了」。
     *
     * 根因不是「算法笨」，而是**用错了工具**：
     *    旧实现在每一步都调 `pathfinder.goto()` 让它走到 1 格外的位置。
     *    但 pathfinder 是「在**已有**地形上找路」的 —— 每挖一格地形就变了，
     *    它重新算一遍，算出来的路常常绕到反方向（因为它要找"能站的路"，
     *    而刚挖出来的通道对它来说还是"不可通行"的）。
     *    让它一边挖一边走，等于让导航软件为你还没修的路导航。
     *
     * 正确做法（也是真人挖矿的做法）：
     *    ① **一次性规划整条路线**（3D 贪心：先消掉最大轴差，同差时固定顺序 → 不会锯齿）
     *    ② 沿着路线**逐格推进**：挖开 → 直接移动 → 下一格
     *    ③ 全程**不用 pathfinder**，移动靠 setControlState 直冲（距离只有 1 格，
     *       不需要路径规划）
     *
     * 这样路径是**确定性的、单调的**：只朝目标走，绝不回头。
     *
     * @returns {Promise<{ok:boolean, dug:number, reason?:string}>}
     */
    const tunnelTo = async (tx2, ty2, tz2, token) => {
      let dug = 0
      const DANGER = /^(bedrock|barrier|water|lava|flowing_water|flowing_lava|structure_void)$/

      // ── ① 预规划路线 ────────────────────────────────────────
      // 从当前位置走到「目标身边 2 格以内」的一条格子序列。
      // 3D 贪心：每一步优先消掉最大的轴差；同差时固定 x > y > z 的顺序
      // （固定顺序 = 确定路径 = 不会左右摇摆）。
      const plan = []
      {
        const me = bot.entity.position
        let px = Math.floor(me.x), py = Math.floor(me.y), pz = Math.floor(me.z)
        for (let i = 0; i < 64; i++) {
          const dx = tx2 - px, dy = ty2 - py, dz = tz2 - pz
          if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) <= 2) break
          const adx = Math.abs(dx), ady = Math.abs(dy), adz = Math.abs(dz)
          if (ady >= adx && ady >= adz) py += Math.sign(dy)
          else if (adx >= adz) px += Math.sign(dx)
          else pz += Math.sign(dz)
          plan.push([px, py, pz])
        }
      }
      if (!plan.length) return { ok: true, dug }

      // ── ② 沿路线逐格推进 ────────────────────────────────────
      for (const [nx, ny, nz] of plan) {
        if (token?.cancelled || hasIncomingMessage()) return { ok: false, dug, reason: '被打断' }

        // 挖开「落脚格 + 头顶」，保证人能站进去
        for (const [bx, by, bz] of [[nx, ny, nz], [nx, ny + 1, nz]]) {
          const b = bot.blockAt(vec(bx, by, bz))
          if (!b || b.name === 'air') continue
          if (DANGER.test(b.name)) return { ok: false, dug, reason: `前面是${shortName(b.name)}，过不去` }
          // 目标矿本身不挖（留给外层）
          if (bx === tx2 && by === ty2 && bz === tz2) continue
          const rr = await digInner(bx, by, bz, { tunnel: true })
          if (rr.startsWith('成功')) dug++
          else if (/护区域/.test(rr)) return { ok: false, dug, reason: '撞到受保护区域了' }
        }

        // 移动：**不用 pathfinder**，直接朝那一格走/跳/落
        await moveOneStep(nx, ny, nz).catch(() => {})
      }

      // ── ③ 到位判定：能伸手挖到就算到 ─────────────────────────
      const me2 = bot.entity.position
      const reach = me2.offset(0, 1.62, 0).distanceTo(vec(tx2, ty2, tz2).offset(0.5, 0.5, 0.5))
      return reach <= 4.5
        ? { ok: true, dug }
        : { ok: false, dug, reason: `还差 ${reach.toFixed(1)} 格` }
    }

    /**
     * 主循环：**一次扫描 → 规划一条经过所有目标的路线 → 沿途全收**。
     *
     * 🔴 2026-12-03 优化。旧逻辑是「找最近 1 个 → 开道过去 → 挖它 → 再找下一个 → 重新开道」，
     *    结果同一段路被反复开：实测「挖到 5 个铜矿，却挖掉 49 格石头，位移只有 17 格」——
     *    挖的格子数是位移的 3 倍。
     *
     * 新逻辑（采矿的标准做法，也是真人会干的事）：
     *    ① **一次性**扫出周围所有目标（不是只找最近一个）
     *    ② 按「从近到远 + 同层优先」排成一条**不回溯**的路线
     *    ③ 沿路线走一趟：**遇到目标就挖**，挡路的顺手挖开
     *    ④ 走完就结束
     *
     * 关键差别：路只开一次。以前 5 个矿要开 5 次道，现在 5 个矿共用一条道。
     */
    const startAt = bot.entity.position.clone()
    let midLayer = 0 // 挖到的目标数（不含开道挖的石头）
    let lastMined = null // 「就地连挖」时记录上一次挖的坐标

    for (let round = 0; round < n * 3 && done < n; round++) {
      if (shouldStop(token)) break

      // ① 一次扫出所有目标（半径 24，垂直 ±12）—— 用 scansTargets 而不是 scanNearest
      const targets = await scanAllTargets(diggable, { radius: 24, vertical: 12, exclude: seen })
      if (!targets.length) break

      // ② 排序：先按「从当前位置的距离」升序，同距离时**低 y 优先**（挖矿往下走最省）
      const me = bot.entity.position
      targets.sort((a, b) => {
        const da = Math.hypot(a.x - me.x, a.y - me.y, a.z - me.z)
        const db = Math.hypot(b.x - me.x, b.y - me.y, b.z - me.z)
        return da - db
      })

      // ③ 取最近的一个作为这轮的目标。
      //
      //    🔴 2026-12-03 加「值不值得开道」的判断：
      //       实测「挖到 6 个铁矿，却挖掉 43 格石头」——因为最近那个矿可能在 20 格外，
      //       为了它挖一条 20 格的长廊，沿途只碰到零星几个矿，性价比极低。
      //       真人不会为了一个 20 格外的矿挖穿半座山，而是就地往下/往周围挖。
      //
      //    规则：**按距离分档**——
      //      · ≤6 格  → 直接挖，几乎不用开道
      //      · 7~12 格 → 值得开道（沿途大概率还会碰到别的矿）
      //      · >12 格  → 不追（太远，开了也是白挖）。除非附近一个近的都没有。
      const near = targets.filter((t) => t.d <= 12)
      if (!near.length) {
        // 附近的都挖完了，剩下的都在 12 格外 —— 不值得为它们挖长通道。
        // 这不是失败，是「这片区域已经采干净了」。
        tunnelNote = `附近 12 格内已挖完，远处还有 ${targets.length} 个但太远`
        break
      }
      const target = near[0]
      seen.add(target.key)

      // ④ 开道过去
      const tunnel = await tunnelTo(target.x, target.y, target.z, token)
      if (tunnel.dug > 0) dugTunnel += tunnel.dug
      if (!tunnel.ok && tunnel.reason) tunnelNote = tunnel.reason

      /**
       * ⑤ **就地连挖**：到了矿区就别只挖一个。
       *
       * 🔴 2026-12-04 修使用者观察到的问题：
       *    「你到达位置后连着挖就行了呀，挖掉一个目标就要回初始点重新寻路？」
       *
       *    旧逻辑：挖完 1 个 → 回到外层 → 重新 scanAllTargets → 重新排序 → 重新开道。
       *    于是每挖一个矿都要重新规划一次路线，人来回跑，
       *    而且「去程挖掉的石头，返程又被垫上了」。
       *
       *    现在：挖完目标后，先看它**紧邻的 6 个面**有没有同类矿，
       *    有就接着挖（同一个矿脉通常是连成一片的），直到周围没有为止。
       *    这样一次到位就能把一整片矿脉吃干，不用来回跑。
       */
      for (let cluster = 0; cluster < 12 && done < n; cluster++) {
        const cur = cluster === 0 ? target : lastMined
        const blk = bot.blockAt(vec(cur.x, cur.y, cur.z))
        if (!blk) break

        const safety = digSafety(bot, blk)
        for (const w of safety.warnings) warned.add(w)
        const r = await digInner(cur.x, cur.y, cur.z, cluster === 0 ? {} : { tunnel: true })
        if (!r.startsWith('成功')) break
        done++
        midLayer++
        gotKinds[blk.name] = (gotKinds[blk.name] ?? 0) + 1
        await pickupInner().catch(() => {})
        lastMined = { x: cur.x, y: cur.y, z: cur.z }

        // 找紧邻的同类矿（6 面），有就下一轮接着挖
        const nb = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0]]
          .map(([ax, ay, az]) => {
            const b = bot.blockAt(vec(cur.x + ax, cur.y + ay, cur.z + az))
            return b && ids.some((id) => matchId(b.name, id)) ? b : null
          })
          .filter(Boolean)
          .find((b) => {
            const k = `${b.position.x},${b.position.y},${b.position.z}`
            return !seen.has(k)
          })
        if (!nb) break // 周围没同类矿了，收工回外层
        seen.add(`${nb.position.x},${nb.position.y},${nb.position.z}`)
        lastMined = { x: nb.position.x, y: nb.position.y, z: nb.position.z }
        // 走过去（距离只有 1 格，正常一下就到位）
        await strafeToCell(nb.position.x, nb.position.z, 900)
      }
    }

    // 🔴 死亡判定必须在「没挖到」之前：否则 done=0 时会先报「附近没矿」，
    //    而真正原因是我死了、人已经回出生点（位置都变了，当然附近没矿）。
    if (diedDuring(token)) {
      const gained2 = bot.inventory.items().reduce((s, i) => s + i.count, 0) - before
      return ok(`死了，挖到 ${formatKinds(gotKinds)}（背包 +${gained2}，东西掉在原地）`)
    }

    if (!done) {
      const p = bot.entity.position
      const skipNote = skipped.length
        ? `\n⚠ 有些方块工具不够：${skipped.map((s) => `${shortName(s.name)}（${s.why}）`).join('；')}`
        : ''
      /**
       * 🔴 2026-12-03 简化。
       *    旧版这里有一大段「先挖开脚下这格 → 掉下去 → 再 mine」的指导 ——
       *    现在 `mine` 自己会开道（所有方块都顺手挖），调用方根本不用手动做这件事，
       *    那段提示已经过时，留着只会误导。
       *
       *    现在只说两件事：① 附近真的没有目标 ② 工具不够（如果有）。
       */
      const goalName = name ? (bot.registry.itemsByName[name] ? shortName(name) : name) : '石头/矿'
      const at = `(${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)})`
      return fail(`附近 20 格内没有可挖的${goalName}（在 ${at}）`
        + (name ? `\n想找更远的：find ${name} 64 看方位` : '')
        + skipNote)
    }

    const after = bot.inventory.items().reduce((s, i) => s + i.count, 0)
    const gained = after - before

    // 目标矿有没有真的挖到（可能顺路挖了别的）
    // 注意也要认 deepslate_ 变体：挖到 deepslate_diamond_ore 就算拿到了 diamond_ore
    const hitGoal = name
      ? Object.keys(gotKinds).some((k) => matchId(k, name))
      : true

    // 🔴 回显规范（2026-12-03 使用者要求）：
    //    第一行只放**结果 + 数量**，别再写「挖了 3 个：铁矿×3」这种重复。
    //    细节按重要度往下排，能用一句话说完就别说两行。
    //    目标没达成才是关键信息 → 单独一行；开道多少格只在真的开了才提。
    const lines = [`${formatKinds(gotKinds)}（背包 +${gained}）`]

    if (name && !hitGoal) {
      lines.push(`⚠ 没挖到目标 ${shortName(name)}，上面是顺路挖的`)
    }
    if (dugTunnel > 0) lines.push(`开矿道挖掉 ${dugTunnel} 格石头`)
    if (tunnelNote) lines.push(`⚠ 开道中断：${tunnelNote}`)
    if (warned.size) lines.push(`⚠ ${[...warned].join('；')}`)
    if (gained < done) lines.push(`⚠ 有 ${done - gained} 件掉落物没捡到（可能在液体里）`)

    const hint = checkCraftable()
    return ok(lines.join('\n') + hint)
  })

  return {
    goto, goTo, tp, gate, look, lookAt, stop, dig, fell, pickup, place, craft,
    attack, eat, say, command, drop, equip,
    chop: smartChop, mine: smartMine, pillar, follow, wait,
    // 复合/控制动作
    wander, line, bridge, tunnel, hunt, followEntity, followStatus,
    sleep: sleepInBed, openDoor, sneak, sprint, use, consume, equipSlot,
    protect, tool, bestTool, equipBest, plan,
    buildFrame,
    checkCraftable,
    smelt, smeltable,
    logs, near,
    persistentInfo,
    noteDeath, // bot.js 在死亡时调：让正在跑的長动作立刻中止
    get busy() { return busy },
  }
}

// ───────────────────────── 内部小工具 ─────────────────────────

/**
 * 从参数里取一组坐标。
 * 支持三种写法：
 *   {x,y,z}                 单点
 *   {x1,y1,z1,x2,y2,z2}     立方体
 *   {x,y,z,radius}          点 + 半径
 * 返回 {x,y,z} / {x1..z2}；取不到时 x=null。
 */
function pickCoords(a = {}) {
  const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v))
  const x = num(a.x), y = num(a.y), z = num(a.z)
  const x1 = num(a.x1), y1 = num(a.y1), z1 = num(a.z1)
  const x2 = num(a.x2), y2 = num(a.y2), z2 = num(a.z2)
  if ([x1, y1, z1, x2, y2, z2].every((v) => v !== null)) return { x1, y1, z1, x2, y2, z2 }
  if (x !== null && y !== null && z !== null) {
    const r = num(a.radius)
    if (r !== null) {
      return { x1: x - r, y1: y - r, z1: z - r, x2: x + r, y2: y + r, z2: z + r }
    }
    return { x, y, z, x1: x, y1: y, z1: z, x2: x, y2: y, z2: z }
  }
  return { x: null, y: null, z: null }
}

/** 方向 → 水平偏移（单位格） */
function DIR_OFFSET(dir) {
  switch (String(dir).toLowerCase()) {
    case 'north': case 'n': case '-z': return { x: 0, z: -1 }
    case 'south': case 's': case '+z': return { x: 0, z: 1 }
    case 'west': case 'w': case '-x': return { x: -1, z: 0 }
    case 'east': case 'e': case '+x': return { x: 1, z: 0 }
    default: return { x: 0, z: 1 }
  }
}

/** 从 bot 的 yaw 反推它正对着哪个方向（"forward" 用） */
/** 从 bot 的 yaw 反推它正对着哪个方向（必须和 DIR_YAW 互为反函数） */
function facingDir(bot) {
  const yaw = bot.entity?.yaw ?? 0
  const t = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  if (t < Math.PI / 4 || t >= Math.PI * 7 / 4) return 'north'
  if (t < Math.PI * 3 / 4) return 'east'
  if (t < Math.PI * 5 / 4) return 'south'
  return 'west'
}

/**
 * 「身后那一格」的坐标（bridge 用）。
 * 必须按 bot 的真实朝向算：倒退铺路时身后那一格才是要铺的位置，
 * 之前按固定 -x 算，朝北走就会铺到左边去。
 */
function behindTile(bot) {
  const p = bot.entity.position
  const dir = facingDir(bot)
  const forward = DIR_OFFSET(dir)
  return {
    x: Math.floor(p.x) - forward.x,
    y: Math.floor(p.y),
    z: Math.floor(p.z) - forward.z,
  }
}
