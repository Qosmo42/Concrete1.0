'use strict'

// Read balanced TeX arguments. A closing bracket inside braces does not end
// an optional argument. Control symbols such as \{ are not delimiters.
function group(text, start, left = '{') {
  if (text[start] !== left) return
  let depth = left === '{' ? 1 : 0
  const stop = Math.min(text.length, start + 4098)
  for (let i = start + 1; i < stop; i++) {
    const c = text[i]
    if (c === '\\') {
      i++
      continue
    }
    if (c === '{') depth++
    if (c === '}') depth--
    if (depth < 0) return
    if (!depth && c === (left === '{' ? '}' : ']'))
      return { value: text.slice(start + 1, i), end: i + 1 }
  }
}
function spaces(text, i) {
  while (i < text.length && /\s/.test(text[i])) i++
  return i
}
function readMacros(text) {
  const macros = new Map()
  const tokens =
    /\\(newcommand|renewcommand|providecommand|DeclareRobustCommand|DeclareMathOperator|def)(\*?)(?![a-zA-Z@])|\\[^\r\n]/g
  const namePattern = /\s*(?:\{\s*\\([A-Za-z@]+)\s*\}|\\([A-Za-z@]+))/y
  let match
  while ((match = tokens.exec(text))) {
    const kind = match[1]
    if (!kind) continue
    namePattern.lastIndex = tokens.lastIndex
    const id = namePattern.exec(text)
    if (!id) continue
    const name = id[1] || id[2]
    let i = spaces(text, namePattern.lastIndex),
      count = 0,
      optional
    if (kind === 'def') {
      while (count < 9 && text.startsWith('#' + (count + 1), i)) {
        count++
        i += 2
      }
    } else if (text[i] === '[') {
      const arity = group(text, i, '[')
      if (!arity || !/^[0-9]$/.test(arity.value)) continue
      count = Number(arity.value)
      i = spaces(text, arity.end)
      if (count && text[i] === '[') {
        const value = group(text, i, '[')
        if (!value) continue
        optional = value.value
        i = spaces(text, value.end)
      }
    }
    const body = group(text, i)
    if (!body) continue
    tokens.lastIndex = body.end
    if (kind === 'providecommand' && macros.has(name)) continue
    const replacement =
      kind === 'DeclareMathOperator' ? '\\operatorname' + match[2] + '{' + body.value + '}' : body.value
    const args = Array.from(
      { length: count - Number(optional !== undefined) },
      (_, j) => 'arg ' + (j + 1),
    )
    macros.set(name, {
      name,
      position: match.index,
      owner: 'Document',
      args,
      optional,
      replacement,
      provide: kind === 'providecommand',
    })
  }
  return macros
}

// Expand only literal substitutions before using the existing isolated renderer.
// Bound both intermediate size and work for recursive definitions. No directives
// or preamble code are passed to TeX, and cached images use the expanded text.
function expandMath(tex, macros) {
  if (!macros.size) return tex
  const token = /\\([a-zA-Z@]+|[^\r\n])/g
  let match,
    remaining = 64
  while ((match = token.exec(tex))) {
    const macro = macros.get(match[1])
    if (!macro) continue
    if (!remaining--) return
    let i = token.lastIndex
    const values = []
    if (macro.optional !== undefined) {
      i = spaces(tex, i)
      const arg = group(tex, i, '[')
      if (tex[i] === '[' && !arg) return
      values.push(arg?.value ?? macro.optional)
      if (arg) i = arg.end
    }
    for (let n = 0; n < macro.args.length; n++) {
      i = spaces(tex, i)
      const arg = group(tex, i)
      if (arg) {
        values.push(arg.value)
        i = arg.end
      } else {
        const single = tex.slice(i).match(/^(?:\\[A-Za-z@]+|\\.|[^{}\\])/u)
        if (!single) return
        values.push(single[0])
        i += single[0].length
      }
    }
    let value = ''
    for (let j = 0; j < macro.replacement.length; j++) {
      const c = macro.replacement[j]
      if (c === '\\' && macro.replacement[j + 1] === '#') {
        value += '\\#'
        j++
      } else if (c === '#') {
        const arg = values[Number(macro.replacement[++j]) - 1]
        if (arg === undefined) return
        value += arg
        if (/\\[A-Za-z@]+$/.test(arg) && /[a-zA-Z@]/.test(macro.replacement[j + 1] || '')) value += ' '
      } else value += c
      if (value.length > 2048) return
    }
    if (/\\[A-Za-z@]+$/.test(value) && /[A-Za-z@]/.test(tex[i] || '')) value += ' '
    tex = tex.slice(0, match.index) + value + tex.slice(i)
    if (tex.length > 2048) return
    token.lastIndex = match.index
  }
  return tex
}
module.exports = { readMacros, expandMath }
