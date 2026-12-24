/* R132 植物简介一致性：186 株非空、唯一、无旧物种残留、蛋糕树累计专注月份 */
(async () => {
  const P = await import('app://local/data/plants.js');
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };

  try {
    const plants = P.PLANTS;
    const byId = new Map(plants.map((p) => [p.id, p]));

    check('count-186', plants.length === 186, String(plants.length));

    const empty = plants.filter((p) => !p.desc || !p.desc.trim()).map((p) => p.id);
    check('desc-nonempty', empty.length === 0, empty.join(',') || 'ok');

    const maxLen = Math.max(...plants.map((p) => p.desc.length));
    check('desc-max-32', maxLen <= 32, 'max=' + maxLen);

    const seen = new Map();
    for (const p of plants) {
      const arr = seen.get(p.desc) || [];
      arr.push(p.id);
      seen.set(p.desc, arr);
    }
    const dup = [...seen.entries()].filter(([, ids]) => ids.length > 1).map(([desc, ids]) => desc + ' => ' + ids.join('/'));
    check('desc-unique', dup.length === 0, dup.join(' | ') || 'ok');

    const clover = byId.get('spring_四叶草');
    check(
      'four-leaf-clover',
      clover && clover.desc.includes('三片心形小叶') && !clover.desc.includes('三叶草是幸运'),
      clover ? clover.desc : 'missing',
    );

    const months = [
      ['special_五月蛋糕树', '五'],
      ['special_六月蛋糕树', '六'],
      ['special_七月蛋糕树', '七'],
      ['special_八月蛋糕树', '八'],
      ['special_九月蛋糕树', '九'],
      ['special_十月蛋糕树', '十'],
      ['special_十一月蛋糕树', '十一'],
      ['special_十二月蛋糕树', '十二'],
    ];
    for (const [id, num] of months) {
      const p = byId.get(id);
      check('cake-' + id, !!(p && p.desc.startsWith('累计专注满' + num + '个月')), p ? p.desc : 'missing');
    }

    const stale = {
      'spring_天竺葵': ['绣球', '酸碱'],
      'spring_芙蓉': ['海棠', '国艳', '花中神仙'],
      'autumn_落羽杉': ['水杉'],
      'winter_愈创木': ['紫色花团'],
      'special_太空树': ['夹心'],
      'special_地球日树': ['花瓣如地球'],
      'special_黑森林蛋糕': ['枝头开满', '小蛋糕般的花'],
      'special_提拉米苏': ['花朵如巧克力'],
      'special_樱桃芝士蛋糕': ['叠成花朵'],
      'summer_椰子树': ['扇叶'],
      'spring_四叶草': ['三叶草是幸运'],
      'summer_金鱼草': ['蓝紫色花穗'],
      'autumn_芦苇': ['白荡'],
      'winter_蓝橡树': ['落尽叶子'],
      'special_星珊瑚': ['五彩斑斓'],
      'special_金翅膀': ['裹着小小的精灵'],
      'winter_花树': ['满树繁花'],
      'summer_西瓜': ['藤蔓上结西瓜'],
      'special_五月蛋糕树': ['五月花事'],
      'special_六月蛋糕树': ['六月阳光'],
      'special_七月蛋糕树': ['蝉鸣'],
      'special_八月蛋糕树': ['夏末'],
      'special_九月蛋糕树': ['开学季'],
      'special_十月蛋糕树': ['落叶'],
      'special_十一月蛋糕树': ['枝头'],
      'special_十二月蛋糕树': ['一整年'],
    };
    const hits = [];
    for (const [id, tokens] of Object.entries(stale)) {
      const p = byId.get(id);
      if (!p) { hits.push(id + ':missing'); continue; }
      for (const token of tokens) if (p.desc.includes(token)) hits.push(id + ':' + token);
    }
    check('stale-species', hits.length === 0, hits.join(',') || 'ok');

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
