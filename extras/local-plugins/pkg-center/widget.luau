--!nonstrict
-- Package Center bar widget: pending update count and panel toggle.
-- Pure renderer over "pkg_state"; actions go through "pkg_request".

local PANEL_ID = "steven/pkg-center:panel"
local STATE_KEY = "pkg_state"
local REQUEST_KEY = "pkg_request"

local snapshot = nil

local function tr(key, args)
  return noctalia.tr(key, args)
end

local function request(action)
  local prev = noctalia.state.get(REQUEST_KEY)
  local nonce = (type(prev) == "table" and tonumber(prev.nonce) or 0) + 1
  noctalia.state.set(REQUEST_KEY, { nonce = nonce, action = action })
end

local function render()
  barWidget.setGlyph(noctalia.getConfig("glyph") or "package")

  local pending = 0
  local busy = false
  local err = nil
  if type(snapshot) == "table" then
    if type(snapshot.updates) == "table" then
      pending = tonumber(snapshot.updates.pending) or 0
      busy = snapshot.updates.busy == true
      if type(snapshot.updates.error) == "string" and snapshot.updates.error ~= "" then
        err = snapshot.updates.error
      end
    end
    if type(snapshot.op) == "table" and snapshot.op.running == true then
      busy = true
    end
  end

  if err ~= nil then
    barWidget.setGlyphColor("error")
  elseif busy then
    barWidget.setGlyphColor("secondary")
  elseif pending > 0 then
    barWidget.setGlyphColor("primary")
  else
    barWidget.setGlyphColor("on_surface")
  end

  local showCount = noctalia.getConfig("show_count") ~= false
  if showCount and pending > 0 then
    barWidget.setText(tostring(pending))
  else
    barWidget.setText("")
  end

  local hideEmpty = noctalia.getConfig("hide_on_empty") == true
  local running = type(snapshot) == "table" and type(snapshot.op) == "table" and snapshot.op.running == true
  barWidget.setVisible(not (hideEmpty and pending == 0 and not running))

  local rows = {}
  if running then
    table.insert(rows, { key = tr("widget.busy"), value = tostring(snapshot.op.label or "") })
  elseif pending > 0 then
    table.insert(rows, { key = tr("widget.pending"), value = tostring(pending) })
  else
    table.insert(rows, { key = tr("widget.status"), value = tr("widget.up_to_date") })
  end
  if err ~= nil then
    table.insert(rows, { key = tr("widget.error"), value = err })
  end
  table.insert(rows, { key = "", value = tr("widget.hint") })
  barWidget.setTooltip(rows)
end

function update()
  render()
end

function onClick()
  noctalia.togglePanel(PANEL_ID)
end

function onRightClick()
  request("refresh")
end

noctalia.state.watch(STATE_KEY, function(value)
  if type(value) == "table" then
    snapshot = value
    render()
  end
end)

noctalia.setUpdateInterval(1000)
snapshot = noctalia.state.get(STATE_KEY)
render()
