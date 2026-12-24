import io
p = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\challenges.js'
s = io.open(p, encoding='utf-8').read()

# 1) 七色花瓣七周目标
old_weeks = """  Object.freeze({ color: '红色', hours: 14 }),
  Object.freeze({ color: '橙色', hours: 17.5 }),
  Object.freeze({ color: '黄色', hours: 21 }),
  Object.freeze({ color: '绿色', hours: 24.5 }),
  Object.freeze({ color: '青色', hours: 28 }),
  Object.freeze({ color: '蓝色', hours: 31.5 }),
  Object.freeze({ color: '紫色', hours: 35 }),"""
new_weeks = """  Object.freeze({ color: '红色', hours: 7 }),
  Object.freeze({ color: '橙色', hours: 10.5 }),
  Object.freeze({ color: '黄色', hours: 14 }),
  Object.freeze({ color: '绿色', hours: 17.5 }),
  Object.freeze({ color: '青色', hours: 21 }),
  Object.freeze({ color: '蓝色', hours: 24.5 }),
  Object.freeze({ color: '紫色', hours: 28 }),"""
assert s.count(old_weeks) == 1
s = s.replace(old_weeks, new_weeks)

# 2) 夜猫子三档 60 / 120 / 180 小时
old_night = """      tier('I', '夜猫子学习 I', 124 * 60, 'minutes', plantReward('special_水精灵')),
      tier('II', '夜猫子学习 II', 186 * 60, 'minutes', plantReward('special_幽灵树')),
      tier('III', '夜猫子学习 III', 248 * 60, 'minutes', plantReward('special_水珍珠')),"""
new_night = """      tier('I', '夜猫子学习 I', 60 * 60, 'minutes', plantReward('special_水精灵')),
      tier('II', '夜猫子学习 II', 120 * 60, 'minutes', plantReward('special_幽灵树')),
      tier('III', '夜猫子学习 III', 180 * 60, 'minutes', plantReward('special_水珍珠')),"""
assert s.count(old_night) == 1
s = s.replace(old_night, new_night)

# 3) 早起之鸟三档 60 / 90 / 150 小时
old_early = """      tier('I', '早起之鸟 I', 124 * 60, 'minutes', plantReward('special_许愿花')),
      tier('II', '早起之鸟 II', 186 * 60, 'minutes', plantReward('special_星空树')),
      tier('III', '早起之鸟 III', 248 * 60, 'minutes', plantReward('special_金翅膀')),"""
new_early = """      tier('I', '早起之鸟 I', 60 * 60, 'minutes', plantReward('special_许愿花')),
      tier('II', '早起之鸟 II', 90 * 60, 'minutes', plantReward('special_星空树')),
      tier('III', '早起之鸟 III', 150 * 60, 'minutes', plantReward('special_金翅膀')),"""
assert s.count(old_early) == 1
s = s.replace(old_early, new_early)

# 4) 文案：七色花瓣小时数
old_petals = '红 14 小时、橙 17.5 小时、黄 21 小时、绿 24.5 小时、青 28 小时、蓝 31.5 小时、紫 35 小时'
new_petals = '红 7 小时、橙 10.5 小时、黄 14 小时、绿 17.5 小时、青 21 小时、蓝 24.5 小时、紫 28 小时'
assert s.count(old_petals) == 1
s = s.replace(old_petals, new_petals)

# 5) 文案：夜猫子口径 + 档位
old_owl_sum = "summary: '每年 7–8 月，19:00 到次日 5:00 的专注时长累计。',"
new_owl_sum = "summary: '每年 7–8 月，19:00 到次日 5:00 的专注时长累计，共三档 60 / 120 / 180 小时。',"
assert s.count(old_owl_sum) == 1
s = s.replace(old_owl_sum, new_owl_sum)

old_owl_txt = "content: '只统计 7 月 1 日–8 月 31 日之间、每天 19:00 到次日 05:00 落在学习窗口内的专注分钟；跨零点按实际落在窗口里的部分计算。三档分别累计 124 / 186 / 248 小时，依次领取水精灵、幽灵树、水珍珠。',"
new_owl_txt = "content: '只统计 7 月 1 日–8 月 31 日之间的专注：在 19:00–次日 05:00 这个时段内开始的，或者在这个时段内结束的，整段专注都算有效，不再按落在窗口里的分钟切。三档分别累计 60 / 120 / 180 小时，依次领取水精灵、幽灵树、水珍珠。',"
assert s.count(old_owl_txt) == 1
s = s.replace(old_owl_txt, new_owl_txt)

# 6) 文案：早起之鸟口径 + 档位 + 奖励名（原来写的夜光花/星星树/羽翼精灵是错的）
old_bird_sum = "summary: '每年 4–5 月，5:00–12:00 的专注时长累计。',"
new_bird_sum = "summary: '每年 4–5 月，5:00–12:00 的专注时长累计，共三档 60 / 90 / 150 小时。',"
assert s.count(old_bird_sum) == 1
s = s.replace(old_bird_sum, new_bird_sum)

old_bird_txt = "content: '只统计 4 月 1 日–5 月 31 日、每天 05:00–12:00 之间完成的专注。三档分别累计 124 / 186 / 248 小时，领取夜光花、星星树、羽翼精灵。',"
new_bird_txt = "content: '只统计 4 月 1 日–5 月 31 日之间的专注：在 05:00–12:00 这个时段内开始的，或者在这个时段内结束的，整段专注都算有效。三档分别累计 60 / 90 / 150 小时，依次领取许愿花、星空树、金翅膀。',"
assert s.count(old_bird_txt) == 1
s = s.replace(old_bird_txt, new_bird_txt)

io.open(p, 'w', encoding='utf-8').write(s)
print('ok')
