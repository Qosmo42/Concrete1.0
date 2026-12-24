// 这组印章跟随角色。旧的公共 localStorage 没有账号标识，不能据此给下一位登录者记印章。
// 有归属的旧照片则能证明已来过。保存删除照片不撤回印章，也不重新发首拍奖励。
const SIGHTS = ['diwang', 'wenhui', 'fountain', 'yaobu'];
const FRAMES = [
  ['wide_river_panorama', 'river_panorama'],
  ['heart_frame_portrait', 'heart_portrait'],
  ['tea_bar_twilight', 'tea_twilight'],
];
const names = FRAMES.map((row) => row[0]);
const frame = (id) => FRAMES.find((row) => row.includes(id))?.[0];
const safeTime = (raw, now) => (Number.isSafeInteger(raw) && raw > 0 ? Math.min(raw, now) : 0);

export function readScenicStamps(raw, photos = [], now = Date.now()) {
  const sights = SIGHTS.filter((id) => Array.isArray(raw?.sights) && raw.sights.includes(id));
  const shots = new Set();
  let lastAt = safeTime(raw?.lastAt, now);
  if (Array.isArray(raw?.shots)) for (const id of raw.shots) shots.add(frame(id));
  if (!raw && Array.isArray(photos))
    for (const p of photos.slice(0, 8)) {
      if (typeof p?.id !== 'string') continue;
      const match = FRAMES.find((row) => row.some((id) => p.id.startsWith('maanshan_' + id + '_')));
      if (match) {
        shots.add(match[0]);
        lastAt = Math.max(lastAt, safeTime(p.takenAt, now));
      }
    }
  return { sights, shots: names.filter((id) => shots.has(id)), lastAt };
}

export function mergeScenicStamps(before, patch, now = Date.now()) {
  const a = readScenicStamps(before, [], now),
    b = readScenicStamps(patch, [], now);
  return readScenicStamps(
    { sights: [...a.sights, ...b.sights], shots: [...a.shots, ...b.shots], lastAt: Math.max(a.lastAt, b.lastAt) },
    [],
    now
  );
}

export function markScenicStamp(book, kind, id, now = Date.now()) {
  if (kind === 'sight') {
    if (!SIGHTS.includes(id) || book.sights.includes(id)) return null;
    book.sights.push(id);
    const all = book.sights.length === SIGHTS.length;
    return { first: true, coins: all ? 165 : 45, xp: all ? 85 : 25, count: book.sights.length };
  }
  if (kind !== 'photo') return null;
  const key = frame(id);
  if (!key) return null;
  const first = !book.shots.includes(key);
  if (!first && now - book.lastAt <= 45000) return null;
  if (first) book.shots.push(key);
  book.lastAt = now;
  return { first, coins: first ? 60 : 15, xp: first ? 30 : 10, count: book.shots.length };
}
