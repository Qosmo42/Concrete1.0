// digest.js —— 「这一口 / 这一下」由模型判读，不再靠正则关键词。
//
// 过去 classifyFood 和 matchCarePreset 用关键词硬猜：
//   「给你揉揉太阳穴」被当成「揉肚子抱抱」，「冰美式」靠「冰」字命中
// 现在交给模型读一遍，输出一段严格 JSON，再由引擎按数值落地。
//
// 设计底线：
//  - 失败/超时/解析不了 → 返回 null，调用方回退到原来的关键词规则。
//    也就是说这套东西是「增强」，不是「依赖」。
//  - 不改引擎的数值模型：模型只负责给「系数」，加减仍由引擎算。
//  - 单次调用很轻：maxTokens 200 左右，短提示。
import { randomUUID } from 'node:crypto'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0))

/** 从输出里抠第一个 JSON 对象；不合法返回 null。 */
function parseJson(text) {
  const raw = String(text || '')
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const data = JSON.parse(raw.slice(start, end + 1))
    return data !== null && typeof data === 'object' && !Array.isArray(data) ? data : null
  } catch {
    return null
  }
}

/**
 * 投喂判读：食物/饮品的属性。
 * @returns {null | {name, isDrink, isSweet, temp, isPeriodRemedy, heaviness}}
 */
export function parseFeedJudge(text, hint = {}) {
  const data = parseJson(text)
  // 模型可能把输入原样复述（{"食物/饮品":"水","温度":"normal"}）——字段名不对，
  // 但能看出它是饮品。这时不当作失败，而是按名字 + 提示重判一次。
  if (!data) {
    const raw = String(text || '')
    const nameGuess = hint.item || ''
    if (nameGuess === '') return null
    return fallbackJudgeFromName(nameGuess, hint.temp || '')
  }
  const name = String(data.name || data['食物/饮品'] || data['食物'] || data.item || '').trim().slice(0, 40)
  if (name === '') {
    if (hint.item) return fallbackJudgeFromName(hint.item, hint.temp || '')
    return null
  }
  const tempRaw = String(data.temp || data['温度'] || hint.temp || '')
  const temp = ['cold', 'warm', 'normal'].includes(tempRaw) ? tempRaw : guessTemp(name, tempRaw)
  let heaviness = Number(data.heaviness ?? data['分量'])
  if (!Number.isFinite(heaviness)) heaviness = undefined
  return {
    name,
    isDrink: data.isDrink === true ? true : data.isDrink === false ? false : guessDrink(name),
    isSweet: data.isSweet === true ? true : data.isSweet === false ? false : /糖|甜|蛋糕|奶茶|可可|果茶/.test(name),
    temp,
    isPeriodRemedy: data.isPeriodRemedy === true ? true : /红糖|姜茶|红枣|热奶|热可可/.test(name),
    heaviness: Number.isFinite(heaviness)
      ? Math.min(2, Math.max(0, heaviness))
      : guessHeaviness(name, guessDrink(name)),
  }
}

/** 名字里能看出的饮品词（比引擎原来那张表更宽）。 */
function guessDrink(name) {
  return /水|茶|奶|咖啡|可乐|雪碧|果汁|豆浆|汤|露|可可|饮|酒|美式|拿铁|气泡|苏打|酸奶|果汁|汽水|矿泉水|柠檬水/.test(name) &&
    !/汤面|饭|饺|包|糕|饼|面|包子|馒头/.test(name)
}

function guessTemp(name, hint) {
  const h = String(hint || '').toLowerCase()
  if (h === 'cold' || h === '冰' || h === '凉') return 'cold'
  if (h === 'warm' || h === '热' || h === '温') return 'warm'
  if (/冰|冷|雪|冻/.test(name)) return 'cold'
  if (/热|温|汤|粥|姜/.test(name)) return 'warm'
  return 'normal'
}

/** 饮品默认不顶饱：水/茶/咖啡 0，奶/汤/果汁 1；食物按名字猜。 */
function guessHeaviness(name, isDrink) {
  if (isDrink) {
    if (/奶|汤|豆浆|酸奶|果昔|冰沙/.test(name)) return 1
    return 0
  }
  if (/饭|面|锅|套餐|餐|拼盘|汉堡|披萨/.test(name)) return 2
  if (/糖|果|饼干|薯片|小食|干|坚果/.test(name)) return 0
  return 1
}

/** 完全没法解析时，用名字硬推一个——总比崩回「一份正餐」好。 */
function fallbackJudgeFromName(name, tempHint) {
  const drink = guessDrink(name)
  return {
    name: String(name).slice(0, 40),
    isDrink: drink,
    isSweet: /糖|甜|蛋糕|奶茶|可可/.test(name),
    temp: guessTemp(name, tempHint),
    isPeriodRemedy: /红糖|姜茶|红枣|热奶|热可可/.test(name),
    heaviness: guessHeaviness(name, drink),
  }
}

/**
 * 照顾判读：这一下照顾有多管用。
 * @returns {null | {label, kind, relief, durationMin, needsRest}}
 */
export function parseCareJudge(text) {
  const data = parseJson(text)
  if (!data) return null
  const result = {
    label: String(data.label || '').trim().slice(0, 40),
    // 用语义分类，而不是硬套预设名
    kind: ['warmth', 'medicine', 'massage', 'rest', 'drink', 'other'].includes(String(data.kind))
      ? String(data.kind)
      : 'other',
    // 缓解程度 0-50：模型给一个数，不要它算不适度
    relief: clamp(Number(data.relief), 0, 50),
    // 管多久（分钟）
    durationMin: clamp(Number(data.durationMin), 10, 480),
  }
  if (result.label === '') return null
  return result
}

/** 把引擎的 classifyFood 结果转成给模型看的提示（不预设答案）。 */
export function feedPrompt({ item, temp = '', portionLabel = '一份' } = {}) {
  // 模型经常「复述输入」而不是回答（实测把 {"食物/饮品":"水"} 原样吐回来）。
  // 所以这里把要求写得非常直白：只要 JSON，字段名固定，别重复我的话。
  const system = [
    '你是一个食物属性判断器。收到一种食物或饮品，输出它的属性。',
    '只输出一行 JSON，不要代码块，不要解释，不要复述我给的输入。',
    '必须包含这些字段，字段名一字不改：',
    'name 字符串；isDrink 布尔(是液体饮料就 true)；isSweet 布尔；',
    'temp 取 "cold"|"warm"|"normal"；isPeriodRemedy 布尔(缓解经期不适的食物饮料)；',
    'heaviness 数字 0/1/2（0=一口水/一颗糖这种，1=正常一份，2=很撑的一顿）。',
    '注意：白水、矿泉水、茶、咖啡这类饮品 heaviness 应该是 0 或 1，不要当成一顿饭。',
    '示例输入：冰水 → {"name":"冰水","isDrink":true,"isSweet":false,"temp":"cold","isPeriodRemedy":false,"heaviness":0}',
  ].join('\n')
  const user = [
    '要判断的食物：' + item,
    temp ? '（主人说的温度：' + temp + '）' : '',
    '分量：' + portionLabel,
    '直接输出 JSON。',
  ].filter(Boolean).join('')
  return { system, user }
}

export function carePrompt({ method } = {}) {
  const system = [
    '你在判断「主人刚给了她什么样的照顾」，以及这一下有多管用。只输出一个 JSON 对象。',
    '字段：label(照顾方式,用主人的原话,简短)、kind("warmth"|"medicine"|"massage"|"rest"|"drink"|"other")、',
    'relief(0-50, 缓解身体不适的程度：揉揉手/说说话偏低,止痛药/热敷偏高)、',
    'durationMin(10-480, 这个效果能管多久)。',
    '不要输出不适度本身，也不要评价她的感受。',
  ].join('')
  const user = `主人做的照顾：${method}\n输出 JSON。`
  return { system, user }
}

/**
 * 小状况判读：主人这一句照顾，到底有没有让她好受一点。
 *
 * 原来的 quirks.care 用一组写死的正则（`legnumb: /揉|捶|坐|…/`），
 * 说法稍微绕一点就匹配不上，于是「会话接受了但状态还在」。
 * 这里交给模型读一遍：它知道「我帮你把手机递过来」能解「找手机」，
 * 「靠一会儿别动」能解「脚麻」，而正则不会。
 *
 * @returns {null | {kind: string, cleared: boolean, reason: string}}
 */
export function parseQuirkJudge(text, current = []) {
  const data = parseJson(text)
  if (!data) return null
  const kind = String(data.kind || '').trim()
  if (kind === '') return null
  // 只接受当前真实存在的小状况，防止模型瞎编一个 kind 把别的状态消掉
  const known = Array.isArray(current) ? current.map((q) => String(q && q.kind ? q.kind : q)) : []
  if (known.length > 0 && !known.includes(kind)) return null
  return {
    kind,
    cleared: data.cleared === true,
    reason: String(data.reason || '').slice(0, 60),
  }
}

/** 小状况判读提示词。current 是此刻真实存在的小状况清单。 */
export function quirkPrompt({ method, current = [] } = {}) {
  const list = (Array.isArray(current) ? current : [])
    .map((q) => `- ${q.kind}：${q.label}（通常解法：${q.relief || '看情况'}）`)
    .join('\n')
  const system = [
    '你在判断「主人刚做的事，有没有缓解她当下的某个小状况」。只输出一个 JSON 对象。',
    '字段：kind(从下面清单里选一个，不要编)、cleared(boolean, 是否真的缓解了)、reason(一句话,20字内)。',
    '判断标准放宽些：只要能合理认为她好受了一点就算 true。',
    '例如她说脚麻，主人说「靠我这边歇会儿」也算缓解，不必出现「揉」字。',
    '如果主人只是随便聊两句、没做任何照顾，cleared 给 false。',
  ].join('')
  const user = [
    '她此刻的小状况：',
    list || '（没有）',
    '',
    `主人做的事/说的话：${method}`,
    '输出 JSON。',
  ].join('\n')
  return { system, user }
}

export function createDigest() {
  return {
    feedPrompt,
    carePrompt,
    parseFeedJudge,
    parseCareJudge,
    /** 给工具/日志用的短 id。 */
    nextId: () => randomUUID(),
  }
}
