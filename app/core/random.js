// 加密随机源：小工具里的随机数、骰子、答案之书和塔罗都从这里取随机。
// 用 rejection sampling 去掉取模偏差，不用 Math.random 兜底；宁可报错也不悄悄降级。
export function secureRandomInt(maxExclusive) {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError('maxExclusive 必须是正整数');
  }
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new Error('当前环境没有可用的系统随机源');
  }
  const buf = new Uint32Array(1);
  const span = 0x100000000;
  const limit = span - (span % maxExclusive);
  let value = 0;
  do {
    c.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % maxExclusive;
}

export function secureRandomBetween(min, max) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError('随机区间不合法');
  }
  return min + secureRandomInt(max - min + 1);
}

export function secureBool() {
  return secureRandomInt(2) === 1;
}

export function secureShuffle(items) {
  const list = items.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}
