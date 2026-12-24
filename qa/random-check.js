// 随机源专项：确认只用 Web Crypto、不退回 Math.random，并检查范围与分布。
(async () => {
  const mod = await import('app://local/core/random.js');
  const { secureRandomInt, secureRandomBetween, secureBool, secureShuffle } = mod;
  const src = [secureRandomInt, secureRandomBetween, secureBool, secureShuffle]
    .map(fn => Function.prototype.toString.call(fn)).join('\n');
  const out = { ok: false, cryptoOnly: !/Math\.random\s*\(/.test(src) };

  out.zeroForOne = Array.from({ length: 200 }, () => secureRandomInt(1)).every((x) => x === 0);
  out.rangeHits = new Set();
  for (let i = 0; i < 50000; i++) out.rangeHits.add(secureRandomBetween(0, 100));
  out.rangeCount = out.rangeHits.size;
  out.rangeMin = Math.min(...out.rangeHits);
  out.rangeMax = Math.max(...out.rangeHits);

  const bins = new Array(101).fill(0);
  const n = 303000;
  for (let i = 0; i < n; i++) bins[secureRandomInt(101)]++;
  const expected = n / 101;
  const maxDeviation = Math.max(...bins.map((x) => Math.abs(x - expected) / expected));
  out.bins = bins.length;
  out.maxDeviation = Number(maxDeviation.toFixed(4));
  out.emptyBins = bins.filter((x) => x === 0).length;

  let t = 0;
  let f = 0;
  for (let i = 0; i < 20000; i++) (secureBool() ? t++ : f++);
  out.bool = { t, f, both: t > 0 && f > 0 };

  const base = Array.from({ length: 20 }, (_, i) => i);
  const shuffled = secureShuffle(base);
  out.shuffle = {
    sameLength: shuffled.length === base.length,
    sameSet: [...shuffled].sort((a, b) => a - b).every((v, i) => v === i),
    orderChanged: shuffled.some((v, i) => v !== base[i]),
  };
  const distinctOrders = new Set();
  for (let i = 0; i < 5000; i++) distinctOrders.add(secureShuffle(base).join(','));
  out.distinctShuffleOrders = distinctOrders.size;

  out.ok = out.cryptoOnly && out.zeroForOne && out.rangeCount === 101
    && out.rangeMin === 0 && out.rangeMax === 100
    && out.emptyBins === 0 && out.maxDeviation < 0.08
    && out.bool.both && out.shuffle.sameLength && out.shuffle.sameSet
    && out.shuffle.orderChanged && out.distinctShuffleOrders > 4000;
  return out;
})()
