'use strict'
// This scanner only schedules simple, top-level literal dependencies.
// Do not speculate about the value of user-defined TeX conditionals.
function dependencies(text, { writing = false } = {}) {
  const source = writing
    ? text
    : text
        .replace(/(?<!\\)%.*$/gm, '')
        .replace(/\\begin\{(verbatim\*?|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}/g, '')
        .replace(/\\verb\*?([^\w\s]).*?\1/g, '')
  const tokens = /\\([a-zA-Z@]+|.)|[{}]/g
  const arg = /\s*(?:\[([^\]]*)\]\s*)?(?:\[[^\]]*\]\s*)?\{([^{}\\#$%\r\n]+)\}/y
  const stack = [],
    found = []
  let braces = 0,
    m
  while ((m = tokens.exec(source))) {
    const cmd = m[1]
    if (cmd === 'newif') {
      tokens.exec(source)
      continue
    }
    if (/^if/.test(cmd || '')) {
      stack.push({ known: cmd === 'iftrue' || cmd === 'iffalse', active: cmd === 'iftrue' })
      continue
    }
    if (cmd === 'else') {
      const top = stack.at(-1)
      if (top) top.active = top.known && !top.active
      continue
    }
    if (cmd === 'fi') {
      stack.pop()
      continue
    }
    if (stack.some((s) => !s.active)) continue
    if (m[0] === '{') {
      braces++
      continue
    }
    if (m[0] === '}') {
      braces = Math.max(0, braces - 1)
      continue
    }
    if (braces) continue
    if (cmd === 'endinput') break
    if (
      !['end', 'externaldocument', 'input', 'include'].includes(cmd) &&
      !(writing && (cmd === 'usepackage' || cmd === 'RequirePackage'))
    )
      continue
    arg.lastIndex = tokens.lastIndex
    const args = arg.exec(source)
    if (!args) continue
    tokens.lastIndex = arg.lastIndex
    if (cmd === 'end') {
      if (args[2].trim() === 'document') break
      continue
    }
    found.push({
      ...(writing ? { position: m.index } : {}),
      cmd,
      prefix: args[1] || '',
      value: args[2].trim(),
    })
  }
  return found
}
module.exports = { dependencies }
