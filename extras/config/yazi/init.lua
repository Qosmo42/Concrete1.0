-- yazi init.lua（Windows）
require("full-border"):setup()

-- ── duibi（多版本对拍）标记显示 ─────────────────────────────────────────
-- 现象：在 yazi 里按 i / e 只往 /tmp/duibi-marks.txt 追加一行，列表上看不出
-- 哪个文件标过，容易标错/重复标（用户 2026-11-16 提的）。
-- 做法：自定义 linemode `duibi`（yazi.toml 里 [mgr] linemode = "duibi"），
-- 标记过的文件在 mtime 那一列显示 `i` / `e`，没标记的照旧显示 mtime，
-- 所以不丢信息、也不用额外开一列。
-- 注意读取时要去掉 yazi 给带空格路径自动加的引号（和 nvim 侧 unquote 同理）。
local DUIBI_MARKS = "/tmp/duibi-marks.txt"

local function duibi_marks()
  local set = {}
  local f = io.open(DUIBI_MARKS, "r")
  if not f then
    return set
  end
  for line in f:lines() do
    local kind, path = line:match("^([%a])\t(.+)$")
    if kind then
      path = path:gsub("^['\"]", ""):gsub("['\"]$", "")
      set[path] = kind
    end
  end
  f:close()
  return set
end

function Linemode:duibi()
  local kind = duibi_marks()[tostring(self._file.url)]
  if kind == "i" then
    return "i"
  elseif kind == "e" then
    return "e"
  end
  local time = math.floor(self._file.cha.mtime or 0)
  if time == 0 then
    return ""
  end
  if os.date("%Y", time) == os.date("%Y") then
    return os.date("%b %d %H:%M", time)
  end
  return os.date("%b %d %Y", time)
end
