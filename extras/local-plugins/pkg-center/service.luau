--!nonstrict
-- Package Center backend: pacman + paru (AUR) search, installed list,
-- update check, and privileged install/remove/upgrade actions via pkexec.
-- UI entries subscribe to "pkg_state" and send commands through "pkg_request".

local STATE_KEY = "pkg_state"
local REQUEST_KEY = "pkg_request"
local POLKIT_RULE_NAME = "49-pkg-center-pacman.rules"
local POLKIT_RULE_PATH = "/etc/polkit-1/rules.d/" .. POLKIT_RULE_NAME
local ACTION_TIMEOUT_MS = 1200000
local QUERY_TIMEOUT_MS = 30000
local FAST_TIMEOUT_MS = 15000

-- One polkit password per run instead of one per pacman transaction.
local POLKIT_RULE = [=[/* Installed by the Package Center Noctalia plugin.
 * Authentication is kept for ~5 minutes, like sudo's timestamp.
 * Scope: only pkexec launching /usr/bin/pacman, for an active local
 * session of a wheel member.
 * Remove: sudo rm /etc/polkit-1/rules.d/49-pkg-center-pacman.rules
 */
polkit.addRule(function(action, subject) {
    if (action.id == "org.freedesktop.policykit.exec" &&
        action.lookup("program") == "/usr/bin/pacman" &&
        subject.active && subject.local &&
        subject.isInGroup("wheel")) {
        return polkit.Result.AUTH_ADMIN_KEEP;
    }
});
]=]

local function cfg(key)
  return noctalia.getConfig(key)
end

local function tr(key, args)
  return noctalia.tr(key, args)
end

local function trim(value)
  if type(value) ~= "string" then
    return ""
  end
  local out = value:match("^%s*(.-)%s*$")
  return out or ""
end

local function shellQuote(value)
  return "'" .. tostring(value or ""):gsub("'", "'\\''") .. "'"
end

local function splitLines(text)
  local out = {}
  if type(text) ~= "string" then
    return out
  end
  for line in (text .. "\n"):gmatch("([^\n]*)\n") do
    table.insert(out, line)
  end
  return out
end

local function firstLine(text)
  for _, line in ipairs(splitLines(text)) do
    local t = trim(line)
    if t ~= "" then
      return t
    end
  end
  return nil
end

local function tailLines(text, maxLines, maxLen)
  local out = {}
  for _, raw in ipairs(splitLines(text)) do
    local line = tostring(raw):gsub("\r", "")
    line = trim(line)
    if line ~= "" then
      if #line > maxLen then
        line = line:sub(1, maxLen) .. "…"
      end
      table.insert(out, line)
      if #out > maxLines then
        table.remove(out, 1)
      end
    end
  end
  return out
end

-- pacman package names: alnum plus @ . _ + -
local function validPkgName(name)
  return type(name) == "string"
    and #name > 0
    and #name <= 200
    and name:match("^[%w@_%+%.%-]+$") ~= nil
end

local helpers = { pacman = false, paru = false, pkexec = false }

local state = {
  stateNonce = 0,
  helpers = helpers,
  updates = { busy = false, items = {}, pending = 0, ignored = 0, error = "", checkedAt = "" },
  search = { query = "", busy = false, results = {}, count = 0, error = "", done = false },
  installed = { busy = false, items = {}, count = 0, error = "" },
  op = { running = false, kind = "", pkg = "", label = "", log = {}, exitCode = nil, timedOut = false, finishedAt = "" },
  polkitRule = nil,
  polkitInstalling = false,
}

local foreignSet = {}
local lastSearchQuery = ""
local searchSeq = 0
local installedGen = 0
local updateGen = 0
local lastRequestNonce = 0

local refreshInstalled
local checkUpdates
local runSearch

local function publish()
  state.stateNonce += 1
  noctalia.state.set(STATE_KEY, state)
end

local function useAur()
  return cfg("include_aur") ~= false and helpers.paru == true
end

local function failImmediate(kind, pkg, label, message)
  state.op = {
    running = false,
    kind = kind,
    pkg = pkg or "",
    label = label,
    log = { message },
    exitCode = -1,
    timedOut = false,
    finishedAt = os.date("%H:%M:%S"),
  }
  publish()
  noctalia.notifyError(tr("notify.fail_title"), label .. " · " .. message)
end

local function parseSearch(text)
  local results = {}
  local current = nil
  for _, raw in ipairs(splitLines(text)) do
    local repo, name, version = raw:match("^([^%s/]+)/([^%s]+)%s+(%S+)")
    if repo ~= nil then
      local installedVersion = raw:match("%[installed: ([^%]]+)%]")
      local installed = installedVersion ~= nil or raw:match("%[installed%]") ~= nil
      current = {
        repo = repo,
        name = name,
        version = version,
        installed = installed,
        installed_version = installedVersion or "",
        description = "",
      }
      if #results < 60 then
        table.insert(results, current)
      else
        current = nil
      end
    elseif current ~= nil and raw:match("^%s") ~= nil then
      local desc = trim(raw)
      if desc ~= "" and current.description == "" then
        current.description = desc
      end
    end
  end
  return results
end

local function parseUpdates(text)
  local items = {}
  local pending = 0
  local ignored = 0
  for _, line in ipairs(splitLines(text)) do
    local name, from, to, rest = line:match("^([%w@_%+%.%-]+)%s+(%S+)%s+%->%s+(%S+)%s*(.*)$")
    if name ~= nil then
      local isIgnored = rest:match("%[ignored%]") ~= nil
      table.insert(items, {
        name = name,
        from = from,
        to = to,
        ignored = isIgnored,
        aur = foreignSet[name] == true,
      })
      if isIgnored then
        ignored += 1
      else
        pending += 1
      end
    end
  end
  return items, pending, ignored
end

refreshInstalled = function(done)
  installedGen += 1
  local gen = installedGen
  state.installed = {
    busy = true,
    items = state.installed.items or {},
    count = state.installed.count or 0,
    error = "",
  }
  publish()

  if not helpers.pacman then
    state.installed = { busy = false, items = {}, count = 0, error = tr("err.no_pacman") }
    publish()
    if done ~= nil then
      done()
    end
    return
  end

  local remaining = 2
  local explicitText = ""
  local foreignText = ""
  local errMsg = ""
  local finished = false

  local function step()
    remaining -= 1
    if remaining > 0 or finished then
      return
    end
    finished = true
    if gen ~= installedGen then
      return
    end

    local foreign = {}
    for _, line in ipairs(splitLines(foreignText)) do
      local name = line:match("^(%S+)")
      if name ~= nil then
        foreign[name] = true
      end
    end
    foreignSet = foreign

    local items = {}
    for _, line in ipairs(splitLines(explicitText)) do
      local name, version = line:match("^(%S+)%s+(%S+)")
      if name ~= nil then
        table.insert(items, {
          name = name,
          version = version or "",
          aur = foreign[name] == true,
        })
      end
    end

    state.installed = { busy = false, items = items, count = #items, error = errMsg }
    publish()
    if done ~= nil then
      done()
    end
  end

  local function onExplicit(res)
    if gen ~= installedGen then
      return
    end
    explicitText = res.stdout or ""
    if res.timedOut then
      errMsg = tr("err.installed_failed")
    elseif (tonumber(res.exitCode) or 1) ~= 0 and trim(explicitText) == "" then
      errMsg = firstLine(res.stderr) or tr("err.installed_failed")
    end
    step()
  end

  local function onForeign(res)
    if gen ~= installedGen then
      return
    end
    foreignText = res.stdout or ""
    step()
  end

  local startedE = noctalia.runAsync({ "env", "LC_ALL=C", "pacman", "-Qe" }, onExplicit, FAST_TIMEOUT_MS)
  local startedM = noctalia.runAsync({ "env", "LC_ALL=C", "pacman", "-Qm" }, onForeign, FAST_TIMEOUT_MS)
  if not startedE then
    onExplicit({ exitCode = 127, stdout = "", stderr = "", timedOut = false })
  end
  if not startedM then
    onForeign({ exitCode = 1, stdout = "", stderr = "", timedOut = false })
  end
end

checkUpdates = function(done)
  updateGen += 1
  local gen = updateGen
  state.updates = {
    busy = true,
    items = state.updates.items or {},
    pending = state.updates.pending or 0,
    ignored = state.updates.ignored or 0,
    error = "",
    checkedAt = state.updates.checkedAt or "",
  }
  publish()

  if not helpers.pacman then
    state.updates = { busy = false, items = {}, pending = 0, ignored = 0, error = tr("err.no_pacman"), checkedAt = "" }
    publish()
    if done ~= nil then
      done()
    end
    return
  end

  local argv
  if useAur() then
    argv = { "env", "LC_ALL=C", "paru", "-Qu" }
  else
    argv = { "env", "LC_ALL=C", "pacman", "-Qu" }
  end

  local started = noctalia.runAsync(argv, function(res)
    if gen ~= updateGen then
      return
    end
    local items, pending, ignored = parseUpdates(res.stdout or "")
    local errMsg = ""
    local code = tonumber(res.exitCode) or 0
    if res.timedOut then
      errMsg = tr("err.updates_timeout")
    elseif #items == 0 and code ~= 0 and code ~= 1 and trim(res.stderr or "") ~= "" then
      errMsg = firstLine(res.stderr) or tr("err.updates_failed")
    end
    state.updates = {
      busy = false,
      items = items,
      pending = pending,
      ignored = ignored,
      error = errMsg,
      checkedAt = os.date("%H:%M"),
    }
    publish()
    if done ~= nil then
      done()
    end
  end, QUERY_TIMEOUT_MS)

  if not started then
    state.updates = { busy = false, items = {}, pending = 0, ignored = 0, error = tr("err.updates_failed"), checkedAt = "" }
    publish()
    if done ~= nil then
      done()
    end
  end
end

runSearch = function(query, done)
  query = trim(query or "")
  lastSearchQuery = query
  searchSeq += 1
  local seq = searchSeq

  if query == "" then
    state.search = { query = "", busy = false, results = {}, count = 0, error = "", done = false }
    publish()
    if done ~= nil then
      done()
    end
    return
  end
  if #query > 120 then
    state.search = { query = query:sub(1, 120), busy = false, results = {}, count = 0, error = tr("search.query_too_long"), done = true }
    publish()
    if done ~= nil then
      done()
    end
    return
  end

  state.search = { query = query, busy = true, results = {}, count = 0, error = "", done = false }
  publish()

  if not helpers.pacman and not helpers.paru then
    state.search = { query = query, busy = false, results = {}, count = 0, error = tr("err.no_pacman"), done = true }
    publish()
    if done ~= nil then
      done()
    end
    return
  end

  local argv
  if useAur() then
    argv = { "env", "LC_ALL=C", "paru", "-Ss", "--limit", "40", "--", query }
  else
    argv = { "env", "LC_ALL=C", "pacman", "-Ss", "--", query }
  end

  local started = noctalia.runAsync(argv, function(res)
    if seq ~= searchSeq then
      return
    end
    local results = parseSearch(res.stdout or "")
    local errMsg = ""
    local code = tonumber(res.exitCode) or 0
    if res.timedOut then
      errMsg = tr("err.search_timeout")
    elseif #results == 0 and code ~= 0 and code ~= 1 then
      errMsg = firstLine(res.stderr) or tr("err.search_failed")
    end
    state.search = {
      query = query,
      busy = false,
      results = results,
      count = #results,
      error = errMsg,
      done = true,
    }
    publish()
    if done ~= nil then
      done()
    end
  end, QUERY_TIMEOUT_MS)

  if not started then
    state.search = { query = query, busy = false, results = {}, count = 0, error = tr("err.search_failed"), done = true }
    publish()
    if done ~= nil then
      done()
    end
  end
end

local function refreshAll(done)
  refreshInstalled(function()
    checkUpdates(function()
      if lastSearchQuery ~= "" then
        runSearch(lastSearchQuery, done)
      elseif done ~= nil then
        done()
      end
    end)
  end)
end

local function finishOp(res)
  local op = state.op
  local exitCode = tonumber(res.exitCode) or -1
  local raw = (res.stdout or "") .. "\n" .. (res.stderr or "")
  local lines = tailLines(raw, 14, 280)
  if #lines == 0 then
    lines = { tr("op.exit_code", { code = tostring(exitCode) }) }
  end
  op.running = false
  op.exitCode = exitCode
  op.timedOut = res.timedOut == true
  op.finishedAt = os.date("%H:%M:%S")
  op.log = lines
  publish()

  if exitCode == 0 and not op.timedOut then
    noctalia.notify(tr("notify.done_title"), op.label .. " · " .. tr("notify.success"))
  else
    local reason
    if op.timedOut then
      reason = tr("op.timeout")
    elseif exitCode == 126 then
      reason = tr("op.auth_cancelled")
    elseif exitCode == 127 then
      reason = tr("op.command_missing")
    else
      reason = tr("op.exit_code", { code = tostring(exitCode) })
    end
    noctalia.notifyError(tr("notify.fail_title"), op.label .. " · " .. reason)
  end

  refreshAll()
end

local function runOp(kind, pkg, source)
  if state.op.running then
    noctalia.notifyError(tr("panel.title"), tr("op.still_running"))
    return
  end
  pkg = pkg or ""
  if (kind == "install" or kind == "remove") and not validPkgName(pkg) then
    failImmediate(kind, pkg, pkg, tr("err.invalid_package"))
    return
  end

  local label = ""
  local argv = nil

  if kind == "install" then
    if source == "aur" then
      if not helpers.paru then
        failImmediate(kind, pkg, pkg, tr("err.no_paru"))
        return
      end
      if not helpers.pkexec then
        failImmediate(kind, pkg, pkg, tr("err.no_pkexec"))
        return
      end
      label = tr("op.install_aur", { pkg = pkg })
      argv = {
        "env", "LC_ALL=C", "paru", "-S", "--noconfirm", "--skipreview",
        "--sudo", "pkexec", "--noprogressbar", "--color", "never", pkg,
      }
    else
      if not helpers.pacman then
        failImmediate(kind, pkg, pkg, tr("err.no_pacman"))
        return
      end
      if not helpers.pkexec then
        failImmediate(kind, pkg, pkg, tr("err.no_pkexec"))
        return
      end
      label = tr("op.install_repo", { pkg = pkg })
      argv = {
        "pkexec", "pacman", "-S", "--needed", "--noconfirm",
        "--noprogressbar", "--color", "never", pkg,
      }
    end
  elseif kind == "remove" then
    if not helpers.pacman then
      failImmediate(kind, pkg, pkg, tr("err.no_pacman"))
      return
    end
    if not helpers.pkexec then
      failImmediate(kind, pkg, pkg, tr("err.no_pkexec"))
      return
    end
    label = tr("op.remove", { pkg = pkg })
    argv = {
      "pkexec", "pacman", "-Rns", "--noconfirm",
      "--noprogressbar", "--color", "never", pkg,
    }
  elseif kind == "update_all" then
    if not helpers.pkexec then
      failImmediate(kind, "", tr("op.update_all"), tr("err.no_pkexec"))
      return
    end
    label = tr("op.update_all")
    if useAur() then
      argv = {
        "env", "LC_ALL=C", "paru", "-Syu", "--sudo", "pkexec", "--skipreview",
        "--noconfirm", "--noprogressbar", "--color", "never",
      }
    else
      argv = {
        "pkexec", "pacman", "-Syu", "--noconfirm",
        "--noprogressbar", "--color", "never",
      }
    end
  else
    return
  end

  state.op = {
    running = true,
    kind = kind,
    pkg = pkg,
    label = label,
    log = {},
    exitCode = nil,
    timedOut = false,
    finishedAt = "",
  }
  publish()

  local started = noctalia.runAsync(argv, function(res)
    finishOp(res)
  end, ACTION_TIMEOUT_MS)
  if not started then
    finishOp({ exitCode = 127, stdout = "", stderr = "", timedOut = false })
  end
end

local function markerPath()
  local dir = noctalia.pluginDataDir()
  return dir ~= nil and (dir .. "/polkit_rule_installed") or nil
end

local function checkPolkitRule()
  local cmd = "if [ -f " .. POLKIT_RULE_PATH .. " ]; then echo yes;"
    .. " elif [ -r /etc/polkit-1/rules.d ]; then echo no;"
    .. " else echo opaque; fi"
  local started = noctalia.runAsync(cmd, function(res)
    local answer = trim(res.stdout or "")
    if answer == "yes" then
      state.polkitRule = true
    elseif answer == "no" then
      state.polkitRule = false
      local marker = markerPath()
      if marker ~= nil then
        noctalia.runAsync("rm -f " .. shellQuote(marker))
      end
    else
      local marker = markerPath()
      state.polkitRule = marker ~= nil and noctalia.readFile(marker) ~= nil
    end
    publish()
  end, 5000)
  if not started then
    state.polkitRule = nil
  end
end

local function installPolkitRule()
  if state.polkitInstalling then
    return
  end
  if not helpers.pkexec then
    noctalia.notifyError(tr("notify.polkit_fail_title"), tr("err.no_pkexec"))
    return
  end
  local dir = noctalia.pluginDataDir()
  if dir == nil then
    noctalia.notifyError(tr("notify.polkit_fail_title"), tr("err.polkit_failed"))
    return
  end
  local staged = dir .. "/" .. POLKIT_RULE_NAME
  noctalia.writeFile(staged, POLKIT_RULE)
  state.polkitInstalling = true
  publish()
  local cmd = "pkexec install -Dm644 -o root -g root "
    .. shellQuote(staged) .. " " .. POLKIT_RULE_PATH
  local started = noctalia.runAsync(cmd, function(res)
    state.polkitInstalling = false
    if (tonumber(res.exitCode) or -1) == 0 then
      local marker = markerPath()
      if marker ~= nil then
        noctalia.writeFile(marker, "1")
      end
      state.polkitRule = true
      publish()
      noctalia.notify(tr("notify.polkit_ok_title"), tr("notify.polkit_ok_body"))
    elseif (tonumber(res.exitCode) or -1) ~= 126 then
      publish()
      noctalia.notifyError(tr("notify.polkit_fail_title"), tr("err.polkit_failed"))
      checkPolkitRule()
    else
      publish()
    end
  end, 120000)
  if not started then
    state.polkitInstalling = false
    publish()
  end
end

local function payloadQuery(payload)
  if type(payload) == "table" then
    return tostring(payload.query or "")
  end
  return tostring(payload or "")
end

local function payloadPkg(payload)
  if type(payload) == "table" then
    return tostring(payload.pkg or "")
  end
  return tostring(payload or "")
end

local function handle(action, payload)
  if action == "search" then
    runSearch(payloadQuery(payload))
  elseif action == "refresh" then
    if not state.op.running then
      refreshAll()
    end
  elseif action == "check_updates" then
    checkUpdates()
  elseif action == "refresh_installed" then
    refreshInstalled()
  elseif action == "install" then
    local source = type(payload) == "table" and tostring(payload.source or "repo") or "repo"
    runOp("install", payloadPkg(payload), source)
  elseif action == "install_aur" then
    runOp("install", payloadPkg(payload), "aur")
  elseif action == "remove" then
    runOp("remove", payloadPkg(payload))
  elseif action == "update_all" then
    runOp("update_all")
  elseif action == "polkit_install" then
    installPolkitRule()
  end
end

local existingRequest = noctalia.state.get(REQUEST_KEY)
if type(existingRequest) == "table" then
  lastRequestNonce = tonumber(existingRequest.nonce) or 0
end

noctalia.state.watch(REQUEST_KEY, function(value)
  if type(value) ~= "table" then
    return
  end
  local nonce = tonumber(value.nonce) or 0
  if nonce <= lastRequestNonce then
    return
  end
  lastRequestNonce = nonce
  handle(tostring(value.action or ""), value)
end)

-- IPC examples:
--   noctalia msg plugin steven/pkg-center:service all search kitty
--   noctalia msg plugin steven/pkg-center:service all refresh
function onIpc(event, payload)
  local action, arg = tostring(event):match("^([%w_]+):(.+)$")
  if action ~= nil then
    handle(action, arg)
  else
    handle(tostring(event), payload)
  end
end

function onEnable()
  if helpers.pacman and not state.op.running then
    refreshAll()
  end
end

function onConfigChanged()
  if helpers.pacman and not state.op.running then
    refreshAll()
  end
end

helpers = { pacman = noctalia.commandExists("pacman"), paru = noctalia.commandExists("paru"), pkexec = noctalia.commandExists("pkexec") }
state.helpers = helpers
publish()
checkPolkitRule()

if helpers.pacman then
  refreshInstalled(function()
    checkUpdates()
  end)
else
  state.updates = { busy = false, items = {}, pending = 0, ignored = 0, error = tr("err.no_pacman"), checkedAt = "" }
  state.installed = { busy = false, items = {}, count = 0, error = tr("err.no_pacman") }
  publish()
end
