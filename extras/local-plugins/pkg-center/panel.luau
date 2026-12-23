--!nonstrict
-- Package Center panel: search pacman/AUR packages, manage updates, and
-- remove installed packages. Pure renderer over "pkg_state"; commands go
-- through "pkg_request".

local STATE_KEY = "pkg_state"
local REQUEST_KEY = "pkg_request"
local CONFIRM_TIMEOUT_S = 6

local snapshot = nil
local tab = "search"
local searchText = ""
local installedFilter = ""
local confirmRemove = nil
local confirmArmedAt = 0
local render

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

local function writeRequest(action, fields)
  local prev = noctalia.state.get(REQUEST_KEY)
  local nonce = (type(prev) == "table" and tonumber(prev.nonce) or 0) + 1
  local payload = { nonce = nonce, action = action }
  if type(fields) == "table" then
    for key, value in pairs(fields) do
      payload[key] = value
    end
  end
  noctalia.state.set(REQUEST_KEY, payload)
end

local function opRunning()
  return type(snapshot) == "table"
    and type(snapshot.op) == "table"
    and snapshot.op.running == true
end

local function searchResultRow(item, index, busy)
  local repoLabel = item.repo == "aur" and tr("search.aur") or tostring(item.repo or "")
  local head = {}
  table.insert(head, ui.label({
    key = "repo-" .. index,
    text = repoLabel,
    fontSize = 10,
    fontWeight = "semibold",
    color = item.repo == "aur" and "tertiary" or "primary",
    width = 54,
    maxLines = 1,
  }))
  table.insert(head, ui.label({
    key = "name-" .. index,
    text = tostring(item.name or ""),
    fontSize = 12,
    fontWeight = "bold",
    color = "on_surface",
    flexGrow = 1,
    maxLines = 1,
  }))
  table.insert(head, ui.label({
    key = "ver-" .. index,
    text = tostring(item.version or ""),
    fontSize = 10,
    color = "on_surface_variant",
    maxLines = 1,
  }))
  if item.installed == true then
    table.insert(head, ui.label({
      key = "inst-" .. index,
      text = tr("search.installed"),
      fontSize = 11,
      color = "on_surface_variant",
      maxLines = 1,
    }))
  else
    table.insert(head, ui.button({
      key = "install-" .. tostring(item.name) .. "-" .. index,
      glyph = "download",
      text = tr("search.install"),
      variant = "primary",
      controlSize = "sm",
      enabled = not busy,
      onClick = function()
        writeRequest("install", {
          pkg = item.name,
          source = item.repo == "aur" and "aur" or "repo",
        })
      end,
    }))
  end

  local children = {
    ui.row({ key = "sr-head-" .. index, gap = 8, align = "center", paddingH = 4 }, head),
  }
  local desc = tostring(item.description or "")
  if desc ~= "" then
    table.insert(children, ui.row({ key = "sr-desc-row-" .. index, paddingH = 4 }, {
      ui.label({
        key = "sr-desc-" .. index,
        text = desc,
        fontSize = 11,
        color = "on_surface_variant",
        maxLines = 2,
        flexGrow = 1,
      }),
    }))
  end
  return ui.column({
    key = "sr-" .. tostring(item.name or "") .. "-" .. index,
    gap = 2,
    paddingV = 4,
  }, children)
end

local function searchTabRows()
  local rows = {}
  local helpers = type(snapshot) == "table" and type(snapshot.helpers) == "table" and snapshot.helpers or {}
  if helpers.pacman ~= true and helpers.paru ~= true then
    table.insert(rows, ui.label({ key = "no-pkg", text = tr("err.no_pacman"), color = "error", fontSize = 12, maxLines = 2 }))
    return rows
  end

  local s = type(snapshot) == "table" and type(snapshot.search) == "table" and snapshot.search or {}
  table.insert(rows, ui.row({ key = "search-bar", gap = 6, align = "center" }, {
    ui.input({
      key = "search-input",
      value = searchText,
      placeholder = tr("search.placeholder"),
      flexGrow = 1,
      submitOnEnter = true,
      onChange = function(text)
        searchText = text or ""
      end,
      onSubmit = function(text)
        searchText = trim(text or searchText)
        if searchText == "" then
          return
        end
        writeRequest("search", { query = searchText })
      end,
    }),
    ui.button({
      key = "search-btn",
      glyph = "search",
      text = tr("search.button"),
      variant = "primary",
      enabled = s.busy ~= true,
      onClick = function()
        searchText = trim(searchText)
        if searchText == "" then
          return
        end
        writeRequest("search", { query = searchText })
      end,
    }),
  }))

  if s.busy == true then
    table.insert(rows, ui.label({ key = "search-busy", text = tr("search.busy"), fontSize = 12, color = "secondary" }))
  elseif type(s.error) == "string" and s.error ~= "" then
    table.insert(rows, ui.label({ key = "search-error", text = s.error, fontSize = 12, color = "error", maxLines = 3 }))
  elseif s.done == true and type(s.query) == "string" and s.query ~= "" then
    local results = s.results or {}
    if #results == 0 then
      table.insert(rows, ui.label({
        key = "search-none",
        text = tr("search.no_results"),
        fontSize = 12,
        color = "on_surface_variant",
      }))
    else
      table.insert(rows, ui.label({
        key = "search-count",
        text = tr("search.found", { count = tostring(#results) }),
        fontSize = 11,
        color = "on_surface_variant",
      }))
      for index, item in ipairs(results) do
        table.insert(rows, searchResultRow(item, index, opRunning()))
        if index < #results then
          table.insert(rows, ui.separator({ key = "sr-sep-" .. index }))
        end
      end
    end
  else
    table.insert(rows, ui.label({
      key = "search-hint",
      text = tr("search.hint"),
      fontSize = 12,
      color = "on_surface_variant",
      maxLines = 3,
    }))
  end
  return rows
end

local function updatesTabRows()
  local rows = {}
  local up = type(snapshot) == "table" and type(snapshot.updates) == "table" and snapshot.updates or {}
  local helpers = type(snapshot) == "table" and type(snapshot.helpers) == "table" and snapshot.helpers or {}
  local pending = tonumber(up.pending) or 0
  local ignored = tonumber(up.ignored) or 0
  local busy = up.busy == true

  local statusText
  local statusColor
  if busy then
    statusText = tr("updates.checking")
    statusColor = "secondary"
  elseif type(up.error) == "string" and up.error ~= "" and #(up.items or {}) == 0 then
    statusText = up.error
    statusColor = "error"
  elseif pending > 0 then
    statusText = tr("updates.found", { count = tostring(pending) })
    if ignored > 0 then
      statusText = statusText .. " · " .. tr("updates.ignored_suffix", { count = tostring(ignored) })
    end
    statusColor = "primary"
  else
    statusText = tr("updates.up_to_date")
    statusColor = "on_surface_variant"
  end

  table.insert(rows, ui.row({ key = "upd-head", gap = 8, align = "center" }, {
    ui.label({
      key = "upd-status",
      text = statusText,
      fontSize = 12,
      color = statusColor,
      flexGrow = 1,
      maxLines = 2,
    }),
    ui.button({
      key = "upd-all",
      glyph = "arrow-up-circle",
      text = tr("updates.update_all"),
      variant = "primary",
      controlSize = "sm",
      enabled = pending > 0 and not busy and not opRunning(),
      onClick = function()
        writeRequest("update_all")
      end,
    }),
  }))

  if type(up.checkedAt) == "string" and up.checkedAt ~= "" then
    table.insert(rows, ui.label({
      key = "upd-time",
      text = tr("updates.checked_at", { time = up.checkedAt }),
      fontSize = 10,
      color = "on_surface_variant",
    }))
  end

  local items = up.items or {}
  if #items == 0 then
    if not busy and (type(up.error) ~= "string" or up.error == "") then
      table.insert(rows, ui.label({
        key = "upd-empty",
        text = tr("updates.empty"),
        fontSize = 12,
        color = "on_surface_variant",
      }))
    end
  else
    for index, item in ipairs(items) do
      local children = {}
      table.insert(children, ui.label({
        key = "un-" .. index,
        text = tostring(item.name or ""),
        fontSize = 12,
        color = "on_surface",
        flexGrow = 1,
        maxLines = 1,
      }))
      if item.aur == true then
        table.insert(children, ui.label({ key = "ua-" .. index, text = tr("search.aur"), fontSize = 10, color = "tertiary", maxLines = 1 }))
      end
      table.insert(children, ui.label({
        key = "uf-" .. index,
        text = tostring(item.from or ""),
        fontSize = 10,
        color = "on_surface_variant",
        maxWidth = 100,
        maxLines = 1,
      }))
      table.insert(children, ui.label({ key = "uarr-" .. index, text = "→", fontSize = 10, color = "on_surface_variant" }))
      table.insert(children, ui.label({
        key = "ut-" .. index,
        text = tostring(item.to or ""),
        fontSize = 10,
        fontWeight = "semibold",
        color = "primary",
        maxWidth = 100,
        maxLines = 1,
      }))
      if item.ignored == true then
        table.insert(children, ui.label({
          key = "ui-" .. index,
          text = tr("updates.ignored_badge"),
          fontSize = 10,
          color = "tertiary",
          maxLines = 1,
        }))
      end
      table.insert(rows, ui.row({ key = "ur-" .. index, gap = 6, align = "center", paddingH = 4, paddingV = 4 }, children))
    end
  end

  if snapshot ~= nil and snapshot.polkitRule ~= true and helpers.pkexec == true then
    table.insert(rows, ui.separator({ key = "upd-polkit-sep" }))
    local text = snapshot.polkitInstalling == true and tr("updates.polkit_busy") or tr("updates.polkit_hint")
    table.insert(rows, ui.row({ key = "upd-polkit", gap = 8, align = "center" }, {
      ui.label({
        key = "upd-polkit-text",
        text = text,
        fontSize = 10,
        color = "on_surface_variant",
        flexGrow = 1,
        maxLines = 2,
      }),
      ui.button({
        key = "upd-polkit-btn",
        glyph = "shield-check",
        text = tr("updates.polkit_button"),
        variant = "ghost",
        controlSize = "sm",
        enabled = snapshot.polkitInstalling ~= true and not opRunning(),
        onClick = function()
          writeRequest("polkit_install")
        end,
      }),
    }))
  end
  return rows
end

local function installedRow(item, index)
  local busy = opRunning()
  if confirmRemove == item.name then
    return ui.row({ key = "inst-confirm-" .. index, gap = 6, align = "center", paddingH = 4, paddingV = 4 }, {
      ui.label({
        key = "inst-confirm-text-" .. index,
        text = tr("installed.confirm_text", { pkg = tostring(item.name or "") }),
        fontSize = 12,
        color = "on_surface",
        flexGrow = 1,
        maxLines = 1,
      }),
      ui.button({
        key = "inst-confirm-yes-" .. index,
        text = tr("installed.confirm"),
        variant = "destructive",
        controlSize = "sm",
        enabled = not busy,
        onClick = function()
          confirmRemove = nil
          writeRequest("remove", { pkg = item.name })
        end,
      }),
      ui.button({
        key = "inst-confirm-no-" .. index,
        text = tr("installed.cancel"),
        variant = "ghost",
        controlSize = "sm",
        onClick = function()
          confirmRemove = nil
          render()
        end,
      }),
    })
  end

  local children = {}
  table.insert(children, ui.label({
    key = "in-" .. index,
    text = tostring(item.name or ""),
    fontSize = 12,
    color = "on_surface",
    flexGrow = 1,
    maxLines = 1,
  }))
  if item.aur == true then
    table.insert(children, ui.label({ key = "ia-" .. index, text = tr("installed.aur_badge"), fontSize = 10, color = "tertiary", maxLines = 1 }))
  end
  table.insert(children, ui.label({
    key = "iv-" .. index,
    text = tostring(item.version or ""),
    fontSize = 10,
    color = "on_surface_variant",
    maxWidth = 100,
    maxLines = 1,
  }))
  table.insert(children, ui.button({
    key = "irm-" .. index,
    glyph = "trash",
    text = tr("installed.remove"),
    variant = "ghost",
    controlSize = "sm",
    enabled = not busy,
    onClick = function()
      confirmRemove = item.name
      confirmArmedAt = os.time()
      render()
    end,
  }))
  return ui.row({ key = "ir-" .. index, gap = 6, align = "center", paddingH = 4, paddingV = 4 }, children)
end

local function installedTabRows()
  local rows = {}
  local inst = type(snapshot) == "table" and type(snapshot.installed) == "table" and snapshot.installed or {}
  table.insert(rows, ui.input({
    key = "installed-filter",
    value = installedFilter,
    placeholder = tr("installed.placeholder"),
    onChange = function(text)
      installedFilter = text or ""
      render()
    end,
  }))
  if inst.busy == true then
    table.insert(rows, ui.label({ key = "inst-busy", text = tr("installed.busy"), fontSize = 12, color = "secondary" }))
    return rows
  end
  if type(inst.error) == "string" and inst.error ~= "" and #(inst.items or {}) == 0 then
    table.insert(rows, ui.label({ key = "inst-error", text = inst.error, fontSize = 12, color = "error", maxLines = 2 }))
    return rows
  end

  local all = inst.items or {}
  table.insert(rows, ui.label({
    key = "inst-count",
    text = tr("installed.count", { count = tostring(#all) }),
    fontSize = 11,
    color = "on_surface_variant",
  }))
  if #all == 0 then
    table.insert(rows, ui.label({ key = "inst-empty", text = tr("installed.empty"), fontSize = 12, color = "on_surface_variant" }))
    return rows
  end

  local needle = installedFilter:lower()
  local shown = 0
  for _, item in ipairs(all) do
    local name = tostring(item.name or "")
    if needle == "" or name:lower():find(needle, 1, true) ~= nil then
      shown += 1
      if shown <= 250 then
        table.insert(rows, installedRow(item, shown))
      end
    end
  end
  if shown == 0 then
    table.insert(rows, ui.label({ key = "inst-nomatch", text = tr("installed.no_match"), fontSize = 12, color = "on_surface_variant" }))
  elseif shown > 250 then
    table.insert(rows, ui.label({ key = "inst-more", text = "…", fontSize = 10, color = "on_surface_variant" }))
  end
  return rows
end

local function operationNode()
  if type(snapshot) ~= "table" or type(snapshot.op) ~= "table" then
    return nil
  end
  local op = snapshot.op
  if op.running ~= true and (type(op.finishedAt) ~= "string" or op.finishedAt == "") then
    return nil
  end
  local children = {}
  if op.running == true then
    table.insert(children, ui.row({ key = "op-head", gap = 8, align = "center" }, {
      ui.glyph({ key = "op-glyph", name = "refresh", size = 16, color = "primary" }),
      ui.label({
        key = "op-title",
        text = tostring(op.label or ""),
        fontSize = 12,
        fontWeight = "semibold",
        color = "on_surface",
        flexGrow = 1,
        maxLines = 2,
      }),
    }))
    table.insert(children, ui.label({
      key = "op-hint",
      text = tr("op.running_hint"),
      fontSize = 11,
      color = "secondary",
      maxLines = 2,
    }))
  else
    local ok = tonumber(op.exitCode) == 0 and op.timedOut ~= true
    local status = ok and tr("op.success") or tr("op.failed")
    table.insert(children, ui.row({ key = "op-head", gap = 8, align = "center" }, {
      ui.glyph({ key = "op-glyph", name = ok and "circle-check" or "alert-triangle", size = 16, color = ok and "primary" or "error" }),
      ui.label({
        key = "op-title",
        text = tostring(op.label or "") .. " · " .. status,
        fontSize = 12,
        fontWeight = "semibold",
        color = ok and "primary" or "error",
        flexGrow = 1,
        maxLines = 2,
      }),
    }))
    local lines = op.log or {}
    if #lines > 0 then
      local lineNodes = {}
      for i = 1, #lines do
        table.insert(lineNodes, ui.row({ key = "oplog-row-" .. i, paddingH = 4 }, {
          ui.label({
            key = "oplog-" .. i,
            text = tostring(lines[i] or ""),
            fontSize = 10,
            color = ok and "on_surface_variant" or "error",
            flexGrow = 1,
            maxLines = 1,
          }),
        }))
      end
      table.insert(children, ui.column({ key = "op-log", gap = 1 }, lineNodes))
    end
  end
  return ui.column({
    key = "op-box",
    gap = 4,
    padding = 8,
    fill = "surface_container",
    radius = 8,
  }, children)
end

local function activityTabRows()
  local rows = {}
  local node = operationNode()
  if node ~= nil then
    table.insert(rows, node)
  else
    table.insert(rows, ui.label({
      key = "op-empty",
      text = tr("op.empty"),
      fontSize = 12,
      color = "on_surface_variant",
      maxLines = 2,
    }))
  end
  return rows
end

render = function()
  if type(snapshot) ~= "table" then
    snapshot = noctalia.state.get(STATE_KEY) or {}
  end
  local pending = 0
  if type(snapshot.updates) == "table" then
    pending = tonumber(snapshot.updates.pending) or 0
  end

  local tabButtons = {}
  local tabs = {
    { id = "search", label = tr("tab.search") },
    { id = "updates", label = tr("tab.updates") .. (pending > 0 and (" " .. tostring(pending)) or "") },
    { id = "installed", label = tr("tab.installed") },
    { id = "activity", label = tr("tab.activity") .. (opRunning() and " ●" or "") },
  }
  for _, info in ipairs(tabs) do
    table.insert(tabButtons, ui.button({
      key = "tab-" .. info.id,
      text = info.label,
      variant = tab == info.id and "primary" or "ghost",
      controlSize = "sm",
      selected = tab == info.id,
      onClick = function()
        tab = info.id
        confirmRemove = nil
        render()
      end,
    }))
  end

  local bodyRows
  if tab == "updates" then
    bodyRows = updatesTabRows()
  elseif tab == "installed" then
    bodyRows = installedTabRows()
  elseif tab == "activity" then
    bodyRows = activityTabRows()
  else
    bodyRows = searchTabRows()
  end

  local children = {
    ui.row({ key = "header", gap = 8, align = "center" }, {
      ui.label({
        key = "title",
        text = tr("panel.title"),
        fontSize = 16,
        fontWeight = "bold",
        color = "on_surface",
        flexGrow = 1,
      }),
      ui.button({
        key = "refresh-btn",
        glyph = "refresh",
        variant = "ghost",
        tooltip = tr("panel.refresh_tip"),
        enabled = not opRunning(),
        onClick = function()
          writeRequest("refresh")
        end,
      }),
      ui.button({
        key = "close-btn",
        glyph = "close",
        variant = "ghost",
        tooltip = tr("panel.close"),
        onClick = function()
          panel.close()
        end,
      }),
    }),
    ui.row({ key = "tabs", gap = 6, align = "center" }, tabButtons),
    ui.separator({ key = "head-sep" }),
    ui.scroll({
      key = "body-" .. tab,
      flexGrow = 1,
      gap = 2,
      padding = 8,
      radius = 12,
      fill = "surface/0.45",
    }, bodyRows),
  }

  panel.render(ui.column({
    gap = 10,
    flexGrow = 1,
    align = "stretch",
  }, children))
end

function onOpen(_context)
  snapshot = noctalia.state.get(STATE_KEY)
  if type(snapshot) == "table" and type(snapshot.search) == "table" then
    local q = tostring(snapshot.search.query or "")
    if q ~= "" then
      searchText = q
    end
  end
  confirmRemove = nil
  panel.setWantsSecondTicks(true)
  render()
end

function update()
  if confirmRemove ~= nil and os.time() - confirmArmedAt >= CONFIRM_TIMEOUT_S then
    confirmRemove = nil
    render()
  end
end

noctalia.state.watch(STATE_KEY, function(value)
  if type(value) ~= "table" then
    return
  end
  snapshot = value
  render()
end)

function onIpc(event, payload)
  local action, arg = tostring(event):match("^([%w_]+):(.+)$")
  if action ~= nil then
    event = action
    payload = arg
  end
  if tostring(event) == "tab" and type(payload) == "string"
      and (payload == "search" or payload == "updates" or payload == "installed" or payload == "activity") then
    tab = payload
    confirmRemove = nil
    render()
  end
end

snapshot = noctalia.state.get(STATE_KEY)
