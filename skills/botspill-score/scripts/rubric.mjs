// Equal value within a lever. The first four levers measure reach potential.
export const levers = [
  [
    'hook',
    'First frame',
    20,
    [
      'Can a stranger recognise the subject immediately?',
      'Is the opening intelligible on mute?',
      'Does the premise break a familiar expectation?',
      'Is there one specific question to answer in the first two seconds?',
    ],
  ],
  [
    'payoff',
    'Watch through',
    24,
    [
      'Can we point to the original clip or result that answers the hook?',
      'Is there a second reveal after the opening?',
      'Can the viewer see or hear the result directly?',
      'Can we deliver the ending today without an unrun test or missing demonstration?',
    ],
  ],
  [
    'share',
    'Send or save',
    24,
    [
      'Can we name a particular person someone would send this to?',
      'Can a viewer reuse a concrete step or insight today?',
      'Is there a natural reason to disagree, laugh or compare experiences?',
      'Does the idea travel outside AI and developer circles?',
    ],
  ],
  [
    'signal',
    'Momentum',
    12,
    [
      'Did the original appear within the past seven days?',
      'Did it appear within the past 72 hours?',
      'Do we have a dated audience signal on this specific clip or demo?',
      'Is there a distinct public reaction, recreation or second channel picking up this exact angle?',
    ],
  ],
  [
    'follow',
    'Reason to follow',
    20,
    [
      'Does this solve a recurring problem for Bot Spill viewers?',
      'Is there a specific next result worth returning for?',
      'Can a viewer meaningfully shape the next test?',
      'Have we built and checked a useful resource or a working follow-up demo?',
    ],
  ],
].map(([key, label, weight, checks]) => ({ key, label, weight, checks }))

// These checks are vetoes. Popularity and polish cannot compensate for a missing result.
const detail = (s) => typeof s === 'string' && s.trim().length >= 12 && s.length <= 380
const lifetime = 72 * 3600000

export function valueCheck(value, now = Date.now()) {
  if (!value || typeof value.url !== 'string') return 'Verify viral original'
  const { url, views, observed, publisher, framing, baseline, gain, frame, outcome } = value
  const x = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(?:[\w]{1,15}|i\/web)\/status\/\d+\/?$/.test(url)
  const yt =
    /^https:\/\/(?:(?:(?:www|m)\.)?youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)[\w-]{11}\/?$/.test(
      url,
    )
  if ((!x && !yt) || !Number.isSafeInteger(views) || views < (x ? 500000 : 70000))
    return 'Verify viral original'
  if (!detail(publisher)) return 'Verify publisher and count'
  const seen = Date.parse(observed)
  if (!/(Z|[+-]\d\d:\d\d)$/.test(observed) || !Number.isFinite(seen) || seen > now || now - seen >= lifetime)
    return 'Refresh evidence'
  if (framing !== 'original') return 'Different story from source'
  if (
    !['work', 'risk', 'reveal'].includes(outcome) ||
    !detail(baseline) ||
    !detail(gain) ||
    baseline.trim().toLowerCase() === gain.trim().toLowerCase()
  )
    return 'Show why it matters'
  if (!detail(frame) || value.shown !== true) return 'Show the real result'
  if (value.early !== true) return 'Make the payoff clear up front'
  if (value.standalone !== true) return 'Deliver the whole payoff'
  return null
}

function copyValue(v) {
  if (!v || typeof v !== 'object') return null
  const saved = {}
  for (const key of ['url', 'observed', 'publisher', 'framing', 'baseline', 'gain', 'frame', 'outcome']) {
    const field = v[key] ?? ''
    if (typeof field !== 'string' || field.length > 380) throw Error('Check evidence for ' + key)
    saved[key] = field.trim()
  }
  saved.views = Number.isSafeInteger(v.views) ? v.views : null
  for (const key of ['shown', 'early', 'standalone']) saved[key] = v[key] === true
  return saved
}

export function evaluateConcept(input, now = Date.now(), historical = false) {
  const points = {}
  for (const { key, weight, checks } of levers) {
    const bits = input?.[key]?.bits
    if (typeof bits !== 'string' || !/^[01]{4}$/.test(bits))
      throw Error('Complete the four checks for ' + key)
    points[key] = ([...bits].filter((bit) => bit === '1').length * weight) / checks.length
  }
  if (input.signal.bits.startsWith('01')) throw Error('A source within 72 hours is also within seven days.')
  const total = Object.values(points).reduce((a, b) => a + b, 0)
  const reach = total - points.follow
  const hold = historical
    ? null
    : valueCheck(input.value, now) ||
      (input.signal.bits[2] !== '1'
        ? 'Verify exact story demand'
        : input.payoff.bits[2] !== '1'
          ? 'Show the real result'
          : null)
  const decision =
    hold ||
    (input.primary !== true
      ? 'Verify source'
      : points.hook < 15
        ? 'Rework hook'
        : points.payoff < 18 || input.payoff.bits[0] !== '1'
          ? 'Prove payoff'
          : input.payoff.bits[3] !== '1'
            ? 'Test ending'
            : reach < 44
              ? 'Park'
              : (historical ? total >= 75 : total > 85) && reach >= 56
                ? 'Prioritise'
                : 'Improve')
  return { points, total, reach, decision, hold }
}

export function createScore(input, at = new Date().toISOString()) {
  evaluateConcept(input)
  const text = (v) => {
    if (typeof v !== 'string' || v.trim().length < 12 || v.trim().length > 380)
      throw Error(
        'Each lever needs a specific observation and the concept needs one next test. Use 12 to 380 characters each.',
      )
    return v.trim()
  }
  if (typeof input.primary !== 'boolean')
    throw Error('Record whether the primary source supports the premise.')
  const score = {
    rubric: 2,
    value: copyValue(input.value),
    at,
    primary: input.primary,
    next: text(input.next),
  }
  for (const { key } of levers) score[key] = { bits: input[key].bits, note: text(input[key].note) }
  return score
}

export function assessment(i, now = Date.now()) {
  const score = i.conceptScore
  if (i.account !== 'bot' || !score || ![1, 2].includes(score.rubric)) return null
  const past = ['published', 'archived'].includes(i.status)
  const result = evaluateConcept(score, past ? Date.parse(score.at) : now, past && score.rubric === 1)
  const age = now - Date.parse(score.at)
  const stale =
    !past && (!Number.isFinite(age) || age < 0 || age >= lifetime || result.hold === 'Refresh evidence')
  let hold = result.hold
  if (!past && score.rubric === 1) hold = 'Verify viral original'
  if (
    !past &&
    !hold &&
    i.reporting &&
    !i.reporting.split('\n').some((line) => line.trim().split(/\s+/)[0] === score.value.url)
  )
    hold = 'Link the original in sources'
  if (
    !past &&
    score.binding &&
    i.hash &&
    (i.hash !== score.binding.hash || (i.asset || '') !== score.binding.asset)
  )
    hold = 'Review the changed cut'
  if (stale) hold = 'Refresh evidence'
  return { ...result, hold, stale, decision: hold || result.decision }
}

export function ranked(items, sort = 'total', now = Date.now()) {
  const rows = items
    .filter((i) => i.account === 'bot' && !['published', 'archived'].includes(i.status))
    .map((i) => ({ i, result: assessment(i, now) }))
  const value = (r) =>
    !r || r.hold || r.stale || r.decision === 'Verify source'
      ? -1
      : sort === 'follow'
        ? r.points.follow
        : sort === 'reach'
          ? r.reach
          : r.total
  return rows.sort(
    (a, b) => value(b.result) - value(a.result) || (b.result?.total || 0) - (a.result?.total || 0),
  )
}
