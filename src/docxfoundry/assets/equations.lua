-- Word often stores a display as an inline equation followed by a literal label.
-- Restrict the transformation to complete, standalone mathematical paragraphs.
function Para(block)
  local formula, label
  for _, item in ipairs(block.content) do
    if item.t == "Math" and not formula and not label then
      formula = item
    elseif item.t == "Str" and formula and not label then
      label = item.text:match("^%(([%d.%-]+)%)$") or item.text:match("^（([%d.%-]+)）$")
      if not label or not label:match("%d") then return nil end
    elseif item.t ~= "Space" and item.t ~= "SoftBreak" then
      return nil
    end
  end
  if not formula then return nil end
  local suffix = label and ("\\tag{" .. label .. "}") or ""
  return pandoc.Para({pandoc.Math("DisplayMath", formula.text .. suffix)})
end
