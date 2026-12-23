// The tree geometry and proof ordering are shared by the two hash examples.
export const HEIGHT = 3
export const LEAVES = 2 ** HEIGHT
export type Position = { readonly level: number, readonly index: number }
export type HashNode = Position & { readonly digest: string }
export type Tree = readonly (readonly HashNode[])[]
export type HashStep = {
  readonly left: HashNode
  readonly right: HashNode
  readonly parent: HashNode
}

export const leafText = (index: number) => `Leaf ${index}`

async function hash(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const result = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function decodeHex(pair: string) {
  const bytes = new Uint8Array(pair.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(pair.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

export interface Construction {
  bytes: 16 | 32
  inputs?: readonly string[]
  leaf: (index: number) => Promise<string>
  combine: (left: string, right: string, parent: Position) => Promise<string>
}
function plainTree(inputs: readonly string[]): Construction {
  return {
    bytes: 32,
    inputs,
    leaf: index => hash(new TextEncoder().encode(inputs[index])),
    combine: (left, right) => hash(decodeHex(left + right)),
  }
}
const simple = plainTree(Array.from({ length: LEAVES }, (_, i) => leafText(i)))

export const initialLetters = 'ABCDEFGH'

export function createLetterExample(letters = initialLetters) {
  if (letters.toUpperCase() !== initialLetters) throw new TypeError('Expected the eight example letters')
  return createExample(plainTree(Array.from(letters)))
}

export function fingerprint(digest: string) {
  return Array.from(decodeHex(digest), byte => byte.toString(2).padStart(8, '0')).join('')
}

export async function buildTree(scheme = simple): Promise<Tree> {
  const leaves = await Promise.all(Array.from({ length: LEAVES }, async (_, index) => ({
    level: 0, index, digest: await scheme.leaf(index),
  })))
  const tree = [leaves]
  for (let level = 1; level <= HEIGHT; level++) {
    const children = tree[level - 1]
    tree.push(await Promise.all(Array.from({ length: children.length / 2 }, async (_, index) => ({
      level, index,
      digest: await scheme.combine(children[2 * index].digest, children[2 * index + 1].digest, { level, index }),
    }))))
  }
  return tree
}

function checkLeaf(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= LEAVES) {
    throw new RangeError('Invalid leaf position')
  }
}

export function authenticationPath(tree: Tree, index: number): HashNode[] {
  checkLeaf(index)
  return tree.slice(0, HEIGHT).map((row, level) => row[(index >> level) ^ 1])
}

// Only these four digests and the leaf index enter reconstruction. The expected
// root is read separately for comparison, never used to derive a parent.
export async function reconstruct(index: number, leaf: string, siblings: readonly string[], scheme = simple) {
  checkLeaf(index)
  if (siblings.length !== HEIGHT || ![leaf, ...siblings].every(s => s.length === scheme.bytes * 2 && /^[0-9a-f]+$/.test(s))) {
    throw new TypeError('Expected one digest per level and one for the leaf')
  }

  const steps: HashStep[] = []
  let node: HashNode = { level: 0, index, digest: leaf }
  for (const digest of siblings) {
    const sibling = { level: node.level, index: node.index ^ 1, digest }
    const [left, right] = node.index % 2 === 0 ? [node, sibling] : [sibling, node]
    const position = { level: node.level + 1, index: node.index >> 1 }
    const parent = { ...position, digest: await scheme.combine(left.digest, right.digest, position) }
    steps.push({ left, right, parent })
    node = parent
  }
  return steps
}

// Compute once so that even immediate reversals or leaf changes are synchronous.
export async function createExample(scheme = simple) {
  const tree = await buildTree(scheme)
  const root = tree[HEIGHT][0]
  const proofs = await Promise.all(tree[0].map(async leaf => {
    const siblings = authenticationPath(tree, leaf.index)
    const steps = await reconstruct(leaf.index, leaf.digest, siblings.map(s => s.digest), scheme)
    return { leaf, siblings, steps, matches: root.digest === steps[HEIGHT - 1].parent.digest }
  }))
  return { tree, root, proofs, bytes: scheme.bytes, inputs: scheme.inputs }
}
export type Example = Awaited<ReturnType<typeof createExample>>
export type Proof = Example['proofs'][number]
