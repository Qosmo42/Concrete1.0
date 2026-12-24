/* 数据层英文词条自检：塔罗 78 张、挑战 14 条 summary/content、段位与七色、语料库各槽。
   只查「有没有漏」和「英文里有没有混进中文」，不查翻译质量——漏一条在英文界面就是一句中文。 */
(async () => {
  const { TAROT_CARDS, RANKS } = await import('app://local/data/tarot.js');
  const { TAROT_MAJOR_EN, TAROT_SUIT_EN, TAROT_RANK_EN } = await import('app://local/i18n/data.tarot.js');
  const { CHALLENGE_CONTENT } = await import('app://local/data/challenges.js');
  const { CHALLENGE_EN } = await import('app://local/i18n/data.challenges.js');
  const { BANKS } = await import('app://local/data/corpus.js');
  const { CORPUS_EN } = await import('app://local/i18n/data.corpus.js');

  const checks = [];
  const errors = [];
  const add = (name, pass, detail) => {
    checks.push({ name, pass: !!pass, detail });
    if (!pass) errors.push({ name, detail });
  };

  const CJK = /[\u4e00-\u9fa5]/;

  // 1. 塔罗：78 张都能拼出英文牌名与三句牌义，且都不含中文
  const tarotBad = [];
  for (const card of TAROT_CARDS) {
    let name = '';
    if (card.suit === 'major') {
      const en = TAROT_MAJOR_EN[card.name];
      if (!en) { tarotBad.push('缺大阿卡纳词条 ' + card.name); continue; }
      name = en.name;
      for (const val of [en.keywords, en.upright, en.reversed, en.advice]) {
        if (!val || CJK.test(val)) tarotBad.push('大阿卡纳字段缺失或含中文 ' + card.name);
      }
    } else {
      const suit = TAROT_SUIT_EN[card.suitName];
      const rankZh = (RANKS.find(r => r.mark === card.symbol) || {}).name;
      const rank = TAROT_RANK_EN[rankZh];
      if (!suit || !rank) { tarotBad.push('缺小阿卡纳零件 ' + card.name); continue; }
      name = rank.name + ' of ' + suit.name;
      for (const val of [suit.keywords, suit.upright, suit.reversed, suit.advice, rank.keywords, rank.upright, rank.reversed, rank.advice]) {
        if (!val || CJK.test(val)) tarotBad.push('小阿卡纳零部件含中文 ' + card.name);
      }
    }
    if (!name || CJK.test(name)) tarotBad.push('牌名为空或含中文 ' + card.name);
  }
  add('塔罗 78 张全覆盖', tarotBad.length === 0 && TAROT_CARDS.length === 78,
    TAROT_CARDS.length + ' 张，问题 ' + tarotBad.length + (tarotBad.length ? ' → ' + tarotBad.slice(0, 5).join(' / ') : ''));

  // 2. 挑战：14 条的 summary + content 都有英文，且不含中文
  const chBad = [];
  const chIds = Object.keys(CHALLENGE_CONTENT);
  for (const id of chIds) {
    const en = CHALLENGE_EN.content[id];
    if (!en) { chBad.push('缺 ' + id); continue; }
    for (const field of ['summary', 'content']) {
      if (!en[field]) chBad.push(id + '.' + field + ' 空');
      else if (CJK.test(en[field])) chBad.push(id + '.' + field + ' 含中文');
    }
  }
  add('挑战 14 条文案全覆盖', chBad.length === 0,
    chIds.length + ' 条，问题 ' + chBad.length + (chBad.length ? ' → ' + chBad.slice(0, 5).join(' / ') : ''));

  // 3. 段位名与七色：数据里的每个段位名、每种颜色都能查到英文
  // 注意 RANKS 是塔罗的 14 个阶（首牌…国王），挑战段位是另一套名字，这里按挑战口径列全
  const rankZhAll = ['专注菜鸟', '专注小白', '专注新人', '专注能手', '专注管家', '专注老手', '专注专家', '专注冠军', '专注之王'];
  const colorZh = ['红色', '橙色', '黄色', '绿色', '青色', '蓝色', '紫色'];
  const missRank = rankZhAll.filter(k => !CHALLENGE_EN.ranks[k]);
  const missColor = colorZh.filter(k => !CHALLENGE_EN.colors[k]);
  add('段位名 9 个 + 七色 7 个', missRank.length === 0 && missColor.length === 0,
    '缺段位 ' + (missRank.join('/') || '无') + '，缺颜色 ' + (missColor.join('/') || '无'));

  // 4. 语料库：每个槽的中英文条数一致，英文不含中文
  const corpusBad = [];
  let corpusTotal = 0;
  for (const group of Object.keys(BANKS)) {
    for (const slot of Object.keys(BANKS[group])) {
      const zh = BANKS[group][slot];
      const en = (CORPUS_EN[group] || {})[slot];
      corpusTotal += zh.length;
      if (!en) { corpusBad.push(group + '.' + slot + ' 缺整组'); continue; }
      if (en.length !== zh.length) corpusBad.push(group + '.' + slot + ' ' + zh.length + ' vs ' + en.length);
      en.forEach((s, i) => { if (!s || CJK.test(s)) corpusBad.push(group + '.' + slot + '[' + i + '] 空或含中文'); });
    }
  }
  add('语料库各槽全对齐', corpusBad.length === 0,
    corpusTotal + ' 句，问题 ' + corpusBad.length + (corpusBad.length ? ' → ' + corpusBad.slice(0, 5).join(' / ') : ''));

  const ok = errors.length === 0;
  return { ok, errors, checks };
})();
