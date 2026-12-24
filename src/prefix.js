'use strict'

// Sort once per catalogue or successful build. Exact-name lookups stay in Maps.
function prefixIndex(entries) {
  const sorted = Array.from(entries, (entry) => [entry.name.toLowerCase(), entry])
  sorted.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return function find(prefix, limit = Infinity) {
    const key = prefix.toLowerCase()
    let lo = 0,
      hi = sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (sorted[mid][0] < key) lo = mid + 1
      else hi = mid
    }
    const items = []
    for (let i = lo; i < sorted.length && items.length < limit && sorted[i][0].startsWith(key); i++)
      items.push(sorted[i][1])
    return items
  }
}
module.exports = { prefixIndex }
