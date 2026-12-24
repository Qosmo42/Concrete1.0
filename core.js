/* Shared reservation rules for the browser and the local server. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TeumCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const uid = () => globalThis.crypto.randomUUID();
  const empty = () => ({ spots: [], bookings: [] });
  const dayAt = (now = Date.now()) => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date(now));
  const stamp = (day, time) => Date.parse(day + 'T' + time + ':00+09:00');
  const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(stamp(day, '12:00')) &&
    new Date(stamp(day, '12:00') + 9 * 3600000).toISOString().slice(0, 10) === day;
  const validTime = t => typeof t === 'string' && /^(?:[01]\d|2[0-3]):(?:00|30)$/.test(t);
  const active = (b, now) => b.status === 'confirmed' ||
    (b.status === 'pending' && b.expiresAt > now);
  const interval = (b, s) => [stamp(s.day, b.start), stamp(s.day, b.end) + s.buffer * 60000];
  const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1];
  const priceFor = (s, start, end) => ((minutes(end) - minutes(start)) / 30) * s.price;
  function canBook(state, s, start, end, now = Date.now()) {
    if (!s || !validTime(start) || !validTime(end) || minutes(start) >= minutes(end))
      return '시작과 종료 시간을 30분 단위로 확인해 주세요.';
    const a = [stamp(s.day, start), stamp(s.day, end) + s.buffer * 60000];
    if (a[0] <= now) return '이미 시작된 시간은 예약할 수 없어요.';
    if (a[0] < stamp(s.day, s.start) || a[1] > stamp(s.day, s.end))
      return '출차 여유 시간까지 개방 시간 안에 있어야 해요.';
    if (state.bookings.some(b => b.spotId === s.id && active(b, now) && overlaps(a, interval(b, s))))
      return '이미 요청되었거나 예약된 시간과 겹쳐요.';
    return '';
  }
  function apply(original, cmd, now = Date.now()) {
    const state = JSON.parse(JSON.stringify(original));
    const fail = message => { throw new Error(message); };
    if (!cmd || typeof cmd.type !== 'string') fail('요청을 확인해 주세요.');
    const actor = cmd.actor;
    if (typeof actor !== 'string' || !/^[a-f0-9]{64}$/.test(actor)) fail('기기 식별 정보를 확인해 주세요.');
    if (cmd.type === 'createSpot') {
      const area = String(cmd.area || '').trim().slice(0, 60);
      const label = String(cmd.label || '').trim().slice(0, 40);
      const { day, start, end } = cmd;
      const price = Number(cmd.price), buffer = Number(cmd.buffer);
      if (!area || !label || !validDay(day) || !validTime(start) || !validTime(end) ||
          minutes(start) >= minutes(end) || stamp(day, end) <= now ||
          !Number.isInteger(price) || price < 0 || price > 100000 ||
          !Number.isInteger(buffer) || buffer < 0 || buffer > 60 || cmd.consent !== true)
        fail('장소, 날짜, 시간, 요금과 제공 권한 확인을 점검해 주세요.');
      if (state.spots.some(s => s.area.toLowerCase() === area.toLowerCase() &&
          s.label.toLowerCase() === label.toLowerCase() && s.day === day))
        fail('같은 장소에 같은 날짜의 개방 시간이 이미 있어요.');
      state.spots.push({ id: uid(), host: actor, area, label, day, start, end, price, buffer, createdAt: now });
    } else if (cmd.type === 'reserve') {
      const s = state.spots.find(x => x.id === cmd.spotId);
      const error = canBook(state, s, cmd.start, cmd.end, now);
      if (error) fail(error);
      const startMs = stamp(s.day, cmd.start);
      state.bookings.push({ id: uid(), owner: actor, spotId: s.id, start: cmd.start, end: cmd.end,
        status: 'pending', expiresAt: Math.min(now + 10 * 60000, startMs),
        amount: priceFor(s, cmd.start, cmd.end), createdAt: now });
    } else if (cmd.type === 'confirm' || cmd.type === 'cancel') {
      const b = state.bookings.find(x => x.id === cmd.id);
      const s = b && state.spots.find(x => x.id === b.spotId);
      if (!b || !s || !active(b, now) || stamp(s.day, b.start) <= now)
        fail('이미 만료되었거나 시작된 요청이에요.');
      if ((cmd.type === 'confirm' && s.host !== actor) ||
          (cmd.type === 'cancel' && s.host !== actor && b.owner !== actor))
        fail('이 요청을 변경할 권한이 없어요.');
      if (cmd.type === 'confirm') {
        if (b.status !== 'pending') fail('확인 대기 중인 요청만 승인할 수 있어요.');
        b.status = 'confirmed';
      } else b.status = 'cancelled';
    } else if (cmd.type === 'removeSpot') {
      const s = state.spots.find(x => x.id === cmd.id);
      if (!s) fail('공간을 찾을 수 없어요.');
      if (s.host !== actor) fail('이 공간을 변경할 권한이 없어요.');
      if (state.bookings.some(b => b.spotId === s.id && active(b, now) &&
          stamp(s.day, b.end) + s.buffer * 60000 > now))
        fail('진행 중이거나 예정된 요청을 먼저 처리해 주세요.');
      state.spots = state.spots.filter(x => x.id !== s.id);
      state.bookings = state.bookings.filter(b => b.spotId !== s.id);
    } else fail('지원하지 않는 요청이에요.');
    return state;
  }
  function demo(now = Date.now(), actor = '0'.repeat(64)) {
    const day = dayAt(now + 86400000);
    let state = empty();
    for (const [label, price, buffer] of [['체험 A면', 650, 15], ['체험 B면', 800, 10], ['체험 C면', 550, 15]]) {
      state = apply(state, { type: 'createSpot', actor, area: '서울 마포구', label, day,
        start: '09:00', end: '19:00', price, buffer, consent: true }, now);
    }
    return state;
  }
  return { empty, dayAt, stamp, minutes, validDay, canBook, priceFor, apply, demo, active };
});
