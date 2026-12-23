// "Recently viewed" is stored locally: it reflects what THIS student actually opened,
// with no account required and nothing invented.
const KEY = 'svtai.recent'

export function recordView(item) {
  const list = getRecent().filter((x) => !(x.type === item.type && x.id === item.id))
  list.unshift({ ...item, at: Date.now() })
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 8)))
}

export function getRecent() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || []
  } catch {
    return []
  }
}
