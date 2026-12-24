'use strict'
const path = require('node:path')
const { safePath } = require('./runtime')
const manifest = require('../package.json')
const properties = Object.assign({}, ...manifest.contributes.configuration.map((g) => g.properties))
const formats = properties['retex.export.format'].enum

function expand(value, vars) {
  return value.replace(
    /\$\{(workspaceFolder|rootDir|jobName|fileDirname|rootFile)\}/g,
    (_, key) => vars[key] ?? '',
  )
}
function settings(cfg, root, workspaceFolder) {
  const opts = {}
  for (const [name, def] of Object.entries(properties)) {
    const key = name.slice(6)
    opts[key] =
      def.scope === 'machine' && cfg.inspect
        ? (cfg.inspect(key)?.globalValue ?? def.default)
        : cfg.get(key, def.default)
  }
  const vars = {
    workspaceFolder,
    rootDir: path.dirname(root),
    rootFile: root,
    fileDirname: path.dirname(root),
    jobName: opts.jobName || path.parse(root).name,
  }
  const replace = (value) => expand(value, vars)
  for (const k of [
    'outputDirectory',
    'cacheDirectory',
    'export.outputIntent',
    'executable',
    'synctexExecutable',
    'native.latexmkPath',
  ])
    opts[k] = replace(opts[k])
  for (const k of ['texInputs', 'extraArgs', 'terminalArgs']) opts[k] = opts[k].map(replace)
  opts.environment = Object.fromEntries(
    Object.entries(opts.environment).map(([k, v]) => [k, replace(v)]),
  )
  opts.executable ||= 'retex'
  opts.workspaceFolder = workspaceFolder
  return opts
}
function env(options = {}) {
  const extra =
    process.platform === 'darwin' ? ['/Library/TeX/texbin', '/opt/homebrew/bin', '/usr/local/bin'] : []
  const keep = [
    'HOME',
    'USER',
    'LOGNAME',
    'USERPROFILE',
    'SystemRoot',
    'WINDIR',
    'COMSPEC',
    'PATHEXT',
    'APPDATA',
    'LOCALAPPDATA',
    'TEMP',
    'TMP',
    'TMPDIR',
    'LANG',
    'LANGUAGE',
    'LC_ALL',
    'LC_CTYPE',
    'LC_MESSAGES',
    'LC_COLLATE',
    'LC_NUMERIC',
    'TZ',
    'XDG_CACHE_HOME',
    'XDG_CONFIG_HOME',
    'XDG_DATA_HOME',
    'FONTCONFIG_PATH',
    'FONTCONFIG_FILE',
    'SOURCE_DATE_EPOCH',
    'FORCE_SOURCE_DATE',
    'TEXINPUTS',
    'TEXMF',
    'TEXMFCNF',
    'TEXMFHOME',
    'TEXMFLOCAL',
    'TEXMFSYSVAR',
    'TEXMFSYSCONFIG',
    'TEXMFCONFIG',
    'TEXMFVAR',
    'TEXMFCACHE',
    'BIBINPUTS',
    'BSTINPUTS',
    'INDEXSTYLE',
    'OSFONTDIR',
    'RETEX_CACHE',
  ]
  const result = {
    ...Object.fromEntries(
      keep.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]),
    ),
    PATH: [process.env.PATH, ...extra].filter(Boolean).join(path.delimiter),
    ...options.environment,
  }
  if (process.platform === 'win32') {
    for (const key of Object.keys(result)) {
      if (key !== 'PATH' && key.toUpperCase() === 'PATH') {
        result.PATH = result[key]
        delete result[key]
      }
    }
  }
  result.PATH = safePath(result.PATH)
  if (process.env.PERL5LIB) {
    const perl = process.env.PERL5LIB.split(path.delimiter).filter((p) => path.isAbsolute(p))
    if (perl.length) result.PERL5LIB = perl.join(path.delimiter)
  }
  if (options.cacheDirectory) result.RETEX_CACHE = options.cacheDirectory
  if (options.repository) result.RETEX_REPOSITORY = options.repository
  if (options.checkpointMs) result.RETEX_CHECKPOINT_MS = String(options.checkpointMs)
  if (options.offline !== false) result.RETEX_OFFLINE = '1'
  return result
}
function argsFor(t, o, { watch = false, format, task } = {}) {
  const compat = o.engine && o.engine !== 'auto'
  if (compat && watch) throw Error('Watch requires Auto mode. Use build on save in compatibility modes.')
  const args = []
  if (task === 'profile') args.push('profile')
  if (compat) args.push('--compat=' + o.engine, '-interaction=nonstopmode', '-file-line-error')
  else {
    args.push('--message-format=json')
    if (o.symbols !== false && !format && !task) args.push('--symbols')
  }
  if (watch) args.push('--watch', '--no-clear')
  if (task === 'check') args.push('-draftmode')
  if (o.synctex !== false && !format && !task) args.push('-synctex=1')
  if (o.recorder !== false || (compat && o.symbols !== false)) args.push('-recorder')
  if (o.readLatexmkrc === false) args.push('--no-latexmkrc')
  if (o.offline !== false) args.push('--offline')
  if (o.shellEscape === 'enabled') args.push('-shell-escape')
  else if (o.shellEscape !== 'restricted') args.push('-no-shell-escape')
  args.push(o.socket ? '--socket' : '--nosocket')
  if (o.safer) args.push('-safer')
  if (o.texLiveYear) args.push('--tl=' + o.texLiveYear)
  if (o.passes) args.push('--passes=' + o.passes)
  if (o.maxExpansions != null) args.push('--max-expansions=' + o.maxExpansions)
  if (o.haltOnError) args.push('-halt-on-error')
  if (o.draftImages && !format) args.push('--draft-images')
  if (o.verbose) args.push('--verbose')
  if (o.accessible && !format) args.push('--accessible')
  if (o.jobName) args.push('-jobname=' + t.stem)
  const inputs = [...(o.texInputs || [])]
  if (t.fonts) inputs.unshift('./' + path.relative(t.cwd, t.fonts))
  if (inputs.length) args.push('--texinputs=' + inputs.join(path.delimiter) + path.delimiter)
  if (format) {
    if (!formats.includes(format)) throw Error('Unknown export format: ' + format)
    args.push('-output-format=' + format)
    if (format.includes('pdf-x')) {
      if (o['export.outputIntent']) args.push('--output-intent=' + o['export.outputIntent'])
      if (o['export.bleed']) args.push('--bleed=' + o['export.bleed'])
      if (o['export.cropMarks']) args.push('--crop-marks')
      if (o['export.blackOverprint'] === false) args.push('--no-black-overprint')
    }
    if (format === 'html') {
      if (o['export.htmlAssets'] === 'files') args.push('--html-assets=files')
      if (['chapter', 'section'].includes(o['export.htmlSplit']))
        args.push('--html-split=' + o['export.htmlSplit'])
      if (o['export.htmlRasterAbove']) args.push('--html-raster-above=' + o['export.htmlRasterAbove'])
    }
    if (['pptx', 'odp'].includes(format) && o['export.overlays'] === 'slides')
      args.push('--overlays=slides')
  }
  for (const arg of o.extraArgs || []) {
    if (
      !/^--?[a-z][\w-]*(=.*)?$/i.test(arg) ||
      /^--?(?:out|job|mess|wat|comp|inter|synct|symb|open|ini|luaonly|dra|shell|socket|help|version|html-)/i.test(
        arg,
      )
    )
      throw Error('Unsupported extra argument. Use the corresponding setting instead.')
    args.push(arg)
  }
  args.push('-output-directory=' + path.relative(t.cwd, t.work), './' + path.basename(t.root))
  return args
}
module.exports = { properties, settings, formats, env, argsFor, expand }
