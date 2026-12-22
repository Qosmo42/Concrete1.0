export function isMarkId(id: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(id) && !Object.hasOwn(Object.prototype, id)
}
export function assertMarkId(id: string): void {
  if (!isMarkId(id)) throw new TypeError('Invalid mark identifier')
}

// Keep the SDK's historical IDs stable for saved projects and toolbar clients.
const xmlNames = new Map([
  ['tenuto', 'fermata'], ['sustain', 'tenuto'], ['arpeggio', 'arpeggiate'],
  ['extra-accent', 'strong-accent'], ['breath', 'breath-mark'],
  ['reverse-turn', 'inverted-turn'], ['trill', 'trill-mark'],
])
const sdkNames = new Map(Array.from(xmlNames, ([id, tag]) => [tag, id]))
export const markSelector = 'notations > ornaments > *, notations > articulations > *, notations > fermata, notations > arpeggiate'
export const markId = (el: Element) => sdkNames.get(el.tagName) ?? el.tagName
export const markTag = (id: string) => xmlNames.get(id) ?? id
export function markContainer(tag: string) {
  if (tag === 'fermata' || tag === 'arpeggiate') return 'notations'
  return ['accent', 'strong-accent', 'staccato', 'tenuto', 'staccatissimo', 'detached-legato', 'breath-mark'].includes(tag)
    ? 'articulations' : 'ornaments'
}

// Earlier SDK files used the element name as a toolbar ID. A standard
// MusicXML tenuto without our project metadata must always mean a held note.
export function migrateMarkNames(doc: Document) {
  const work = doc.querySelector('work[data-score-type]')
  if (!work || work.hasAttribute('data-mark-format')) return
  work.setAttribute('data-mark-format', 'musicxml')
  for (const el of Array.from(doc.querySelectorAll('notations > ornaments > *, notations > articulations > *'))) {
    const tag = xmlNames.get(el.tagName)
    if (!tag) continue
    const group = el.parentElement!
    const node = doc.createElement(tag)
    for (const attr of Array.from(el.attributes)) node.setAttribute(attr.name, attr.value)
    while (el.firstChild) node.appendChild(el.firstChild)
    const type = markContainer(tag)
    if (group.tagName === type) {
      el.replaceWith(node)
      continue
    }
    // Split a mixed group around this mark to keep the user's stacking order.
    const tail = group.cloneNode(false) as Element
    while (el.nextSibling) tail.appendChild(el.nextSibling)
    el.remove()
    const sibling = type === 'notations' ? node : doc.createElement(type)
    if (sibling !== node) sibling.appendChild(node)
    group.after(sibling)
    if (tail.children.length) sibling.after(tail)
    if (!group.children.length) group.remove()
  }
}
