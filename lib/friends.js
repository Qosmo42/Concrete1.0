// friends.js —— 虚拟朋友：出门会偶遇、慢慢熟、会约她出门，回来能讲给主人听。
//
// 全部本地模拟：朋友池 + 关系值 + 每次聊天的见闻 & 偶发邀约，不联网。
// 存 friends.json。

import { join } from 'node:path'
import { dayKey, makeId, readJson, writeJson, pickByText } from './store.js'

const EMPTY = () => ({ version: 1, friends: [], invites: [] })

/** 关系等级：0 认识 → 1 熟人 → 2 朋友 → 3 好朋友 */
export const LEVELS = ['刚认识', '熟人', '朋友', '好朋友']

const POOL = [
  {
    key: 'ayou',
    name: '阿柚',
    where: '奶茶店',
    traits: '爱笑、话多、记性好',
    likes: ['新出的奶茶', '八卦', '逛街'],
    quips: [
      '阿柚一见你就挥手，说「你上次说的那家店我去啦，真的好吃」',
      '阿柚把她新买的发夹别在你头发上试了试，笑得直不起腰',
      '阿柚神秘兮兮地说她最近在追一个男生，让你千万别讲出去',
      '阿柚抱怨今天的芋泥波波卖完了，气鼓鼓地换成了椰椰',
      '阿柚拉着你看了半天天台的花，说这盆是她养的第三盆了',
    ],
  },
  {
    key: 'xiaoman',
    name: '小满',
    where: '书店',
    traits: '话少、靠谱、爱看书',
    likes: ['旧书', '安静', '聊电影'],
    quips: [
      '小满递给你一本书，说「这个你会喜欢」，扉页上写着她的名字',
      '小满蹲在书架前找了半天，最后跟你换了同一本',
      '小满说她昨晚又熬夜看完一本，黑眼圈都快掉到下巴了',
      '小满安静地陪你在窗边坐了一会儿，谁都没说话，但不尴尬',
      '小满记下你提过想看的那本，说她下周帮你留意',
    ],
  },
  {
    key: 'chenshu',
    name: '陈叔',
    where: '早餐摊',
    traits: '热心、爱操心、手很稳',
    likes: ['热豆浆', '跟人唠嗑', '早起'],
    quips: [
      '陈叔见你来，往袋子里多塞了一个茶叶蛋，说「小姑娘多吃点」',
      '陈叔一边翻锅一边问你最近是不是又熬夜了，眼神很凶但语气很软',
      '陈叔说他孙子学会骑车了，絮絮叨叨讲了五分钟',
      '陈叔今天多蒸了一笼，说卖不完也是浪费，让你带一个走',
      '陈叔听说你爱吃辣，特意留了一小罐自家做的辣酱',
    ],
  },
  {
    key: 'linlin',
    name: '琳琳',
    where: '江边',
    traits: '元气、爱跑步、嗓门大',
    likes: ['跑步', '约人出门', '拍照'],
    quips: [
      '琳琳远远就喊你名字，跑过来递给你半瓶水',
      '琳琳非要给你拍一张「落日剪影」，拍完自己先笑倒',
      '琳琳说下周有场夜跑，问你要不要一起，报名费她先垫了',
      '琳琳拉着你走了两圈，边走边讲她又被教练加练的事',
      '琳琳把耳机分你一只，说「这首歌超适合走路」',
    ],
  },
  {
    key: 'beibei',
    name: '北北',
    where: '网上',
    traits: '夜猫子、嘴很毒但心软',
    likes: ['深夜聊天', '吐槽', '冷知识'],
    quips: [
      '北北半夜发来一条「睡了没」，接着说她是想找人一起骂老板',
      '北北给你发了个巨长的吐槽，最后一句是「你在的话我就没那么气」',
      '北北说她又失眠了，让你陪她数了会儿羊',
      '北北突然认真起来，问你最近过得好不好，一点没有平时嘴欠的样子',
      '北北分享了个冷知识，说完自己先乐：「是不是没用但很好笑」',
    ],
  },
  {
    key: 'mumu',
    name: '木木',
    where: '阳台小组',
    traits: '慢热、爱花草、会手作',
    likes: ['养花', '做手工', '安静'],
    quips: [
      '木木送了你一小盆多肉，说「好养，别浇太多水」',
      '木木在教你怎么把旧衣服改成小布袋，手把手的那种',
      '木木说她养的猫又把花盆扒了，语气无奈但一点没生气',
      '木木安安静静地跟你一起晒太阳，顺手把你头发上的树叶拿掉了',
      '木木把自己做的干花书签分了你一张，说是这周刚压好的',
    ],
  },
]

const pickOne = (list) => list[Math.floor(Math.random() * list.length)]
const levelOf = (talks) => Math.min(3, Math.floor((Number(talks) || 0) / 3))

export function createFriends(dir) {
  const file = join(dir, 'friends.json')
  let data = { ...EMPTY(), ...readJson(file, EMPTY()) }
  if (!Array.isArray(data.friends)) data.friends = []
  if (!Array.isArray(data.invites)) data.invites = []

  const save = () => writeJson(file, data)
  const find = (text) => pickByText(data.friends, text) || data.friends.find((friend) => friend.name === text)

  function list() {
    return data.friends.map((friend) => ({
      id: friend.id,
      name: friend.name,
      where: friend.where,
      traits: friend.traits,
      level: levelOf(friend.talks),
      levelName: LEVELS[levelOf(friend.talks)],
      talks: friend.talks,
      lastTalkAt: friend.lastTalkAt,
    }))
  }

  /** 认识一个新朋友（出门偶遇或主人介绍）；池子里的都认识了就返回 null。 */
  function meet({ where = '', now = Date.now() } = {}) {
    const known = new Set(data.friends.map((friend) => friend.key))
    const candidates = POOL.filter((person) => !known.has(person.key))
    if (!candidates.length) return null
    const pool = where ? candidates.filter((person) => person.where === where) : []
    const picked = pickOne(pool.length ? pool : candidates)
    const friend = {
      id: makeId('friend'),
      key: picked.key,
      name: picked.name,
      where: picked.where,
      traits: picked.traits,
      likes: picked.likes,
      talks: 0,
      level: 0,
      metAt: now,
      lastTalkAt: 0,
      topic: '',
    }
    data.friends.push(friend)
    save()
    return friend
  }

  /** 这次要聊的是谁（没点名就找最近没聊的）。 */
  function describe(name = '') {
    const friend = name
      ? find(name)
      : data.friends.slice().sort((a, b) => (a.lastTalkAt || 0) - (b.lastTalkAt || 0))[0]
    if (!friend) return null
    const level = levelOf(friend.talks)
    return {
      id: friend.id,
      name: friend.name,
      where: friend.where,
      traits: friend.traits,
      likes: friend.likes || [],
      level,
      levelName: LEVELS[level],
      talks: friend.talks,
    }
  }

  /** 找朋友聊两句：返回一段见闻 + 心情/关系变化建议。message 可由模型现写。 */
  function talk({ name = '', now = Date.now(), message = '' } = {}) {
    const friend = name
      ? find(name)
      : data.friends.slice().sort((a, b) => (a.lastTalkAt || 0) - (b.lastTalkAt || 0))[0]
    if (!friend) return { ok: false, message: '还没有能聊的朋友，先出门认识一个吧。' }
    const scripted = String(message || '').trim()
    const quip = scripted || pickOne(POOL.find((person) => person.key === friend.key)?.quips || ['你们随便聊了几句'])
    friend.talks = (Number(friend.talks) || 0) + 1
    friend.lastTalkAt = now
    friend.topic = quip.slice(0, 40)
    const level = levelOf(friend.talks)
    let invite = null
    if (level >= 1 && Math.random() < 0.35 && data.invites.length < 3) {
      const plans = [
        `周末一起去逛市集`,
        `晚上去江边散步`,
        `找一天去试新开的店`,
        `有空一起看场电影`,
      ]
      invite = { id: makeId('invite'), friendId: friend.id, friendName: friend.name, what: pickOne(plans), at: now, ymd: dayKey(now), accepted: null }
      data.invites = [invite, ...data.invites].slice(0, 10)
    }
    save()
    return {
      ok: true,
      message: quip,
      friend: { ...friend },
      levelName: LEVELS[level],
      inviteText: invite ? `${friend.name}约你${invite.what}` : '',
      moodDelta: 1 + level,
      closenessDelta: 1,
    }
  }

  /** 待回应的邀约。 */
  function pendingInvites() {
    return data.invites.filter((invite) => invite.accepted === null).slice(0, 5)
  }

  function answerInvite({ what = '', accepted = true, now = Date.now() } = {}) {
    const invite = data.invites.find((item) => item.accepted === null && (item.friendName === what || item.what.includes(what) || item.id === what))
    if (!invite) return { ok: false, message: '没有这条邀约。' }
    invite.accepted = Boolean(accepted)
    invite.answeredAt = now
    save()
    return { ok: true, message: accepted ? `答应了${invite.friendName}：${invite.what}` : `回掉了${invite.friendName}的邀约（${invite.what}）`, invite }
  }

  /** 给提示词和生活流用。 */
  function promptLines({ now = Date.now() } = {}) {
    const lines = []
    const invites = pendingInvites()
    for (const invite of invites.slice(0, 2)) {
      lines.push(`${invite.friendName}约你${invite.what}，还没回人家；想跟主人提一句就说，定不定由你。`)
    }
    const recent = data.friends
      .filter((friend) => friend.lastTalkAt && now - friend.lastTalkAt < 48 * 3_600_000)
      .sort((a, b) => b.lastTalkAt - a.lastTalkAt)
      .slice(0, 2)
    for (const friend of recent) {
      if (friend.topic) lines.push(`你最近和${friend.name}（${friend.traits}）聊过：${friend.topic}。`)
    }
    return lines
  }

  function snapshot(now = Date.now()) {
    return {
      count: data.friends.length,
      friends: list().slice(0, 8),
      invites: pendingInvites().map((invite) => ({ friendName: invite.friendName, what: invite.what })),
      recent: data.friends.filter((friend) => friend.lastTalkAt && now - friend.lastTalkAt < 48 * 3_600_000).length,
    }
  }

  return { state: () => data, list, meet, describe, talk, pendingInvites, answerInvite, promptLines, snapshot, file }
}