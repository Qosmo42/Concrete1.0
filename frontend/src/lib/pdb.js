// Minimal PDB reader for the 3D molecule viewer: atoms only (first model), no bonds.
const NUCLEO = new Set(['DA', 'DC', 'DG', 'DT', 'DU', 'A', 'C', 'G', 'U', 'T'])
const WATER = new Set(['HOH', 'WAT', 'DOD'])

export function parsePdb(text) {
  const atoms = []
  for (const line of text.split('\n')) {
    if (line.startsWith('ENDMDL')) break
    const rec = line.slice(0, 6)
    if (rec !== 'ATOM  ' && rec !== 'HETATM') continue
    const res = line.slice(17, 20).trim()
    if (WATER.has(res)) continue
    const name = line.slice(12, 16).trim()
    let el = line.slice(76, 78).trim().toUpperCase()
    if (!el) el = name.replace(/[^A-Za-z]/g, '').slice(0, 1).toUpperCase()
    const x = parseFloat(line.slice(30, 38)), y = parseFloat(line.slice(38, 46)), z = parseFloat(line.slice(46, 54))
    if (!Number.isFinite(x + y + z)) continue
    atoms.push({ name, el, res, chain: line[21] || 'A', seq: parseInt(line.slice(22, 26), 10), x, y, z,
      kind: rec === 'HETATM' ? 'ligand' : NUCLEO.has(res) ? 'nucleic' : 'protein' })
  }
  return atoms
}

export function summary(atoms) {
  const chains = new Set(atoms.map((a) => a.chain))
  const residues = new Set(atoms.filter((a) => a.kind !== 'ligand').map((a) => `${a.chain}:${a.seq}`))
  const kinds = new Set(atoms.map((a) => a.kind))
  return { atoms: atoms.length, chains: chains.size, residues: residues.size, nucleic: kinds.has('nucleic'), protein: kinds.has('protein') }
}

// Backbone traces: CA for proteins, P for nucleic acids, broken at chain changes and gaps.
export function traces(atoms) {
  const out = []
  let cur = null
  for (const a of atoms) {
    const isTrace = (a.kind === 'protein' && a.name === 'CA') || (a.kind === 'nucleic' && a.name === 'P')
    if (!isTrace) continue
    const max = a.kind === 'protein' ? 4.4 : 8.5
    const last = cur?.pts[cur.pts.length - 1]
    if (!cur || cur.chain !== a.chain || cur.kind !== a.kind || Math.hypot(a.x - last.x, a.y - last.y, a.z - last.z) > max) {
      cur = { chain: a.chain, kind: a.kind, pts: [] }
      out.push(cur)
    }
    cur.pts.push(a)
  }
  return out.filter((t) => t.pts.length >= 3)
}

export const CPK = { C: '#9ca3af', N: '#3b82f6', O: '#ef4444', S: '#facc15', P: '#f97316', H: '#f8fafc', FE: '#b45309', MG: '#22c55e', ZN: '#a78bfa', CA: '#84cc16', NA: '#c084fc', CL: '#10b981' }
export const RADIUS = { H: 1.1, C: 1.7, N: 1.55, O: 1.52, S: 1.8, P: 1.8, FE: 1.4 }
export const BASES = { A: '#ef4444', DA: '#ef4444', T: '#facc15', DT: '#facc15', U: '#facc15', DU: '#facc15', G: '#22c55e', DG: '#22c55e', C: '#3b82f6', DC: '#3b82f6' }
export const CHAIN_COLORS = ['#818cf8', '#a78bfa', '#f472b6', '#34d399', '#fbbf24', '#60a5fa', '#fb7185', '#a3e635', '#f97316', '#2dd4bf']
