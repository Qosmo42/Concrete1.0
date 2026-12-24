-- Select one script-free library import in Studio Edit mode. Run in the Command Bar.
-- Only visual layers are copied. Animation, gameplay, audio and scripts never run.
local function preview(root, origin, checkOnly)
	local rows = root:GetDescendants()
	table.insert(rows, root)
	local count = 0
	for _, item in rows do
		assert(not item:IsA("LuaSourceContainer") and not item:IsA("PackageLink"), "Use a script-free visual export")
		if item:IsA("ParticleEmitter") or item:IsA("Trail") or item:IsA("Beam") then
			count += 1
		end
	end
	assert(count > 0, "Select a model with emitters, beams or trails")
	assert(checkOnly or count <= 160, "Select a smaller group for preview")
	local bin = Instance.new("Folder")
	bin.Name = "Kyronix temporary preview"
	bin.Parent = workspace
	game:GetService("Debris"):AddItem(bin, 12)
	local function carrier()
		local part = Instance.new("Part")
		part.Transparency, part.Anchored, part.CastShadow = 1, true, false
		part.CanCollide, part.CanQuery, part.CanTouch = false, false, false
		part.Size = Vector3.one
		part.CFrame = origin
		part.Parent = bin
		return part
	end
	local base, moving = carrier(), carrier()
	local function point(part, cf)
		local at = Instance.new("Attachment")
		at.CFrame = cf
		at.Parent = part
		return at
	end
	local function frame(obj)
		if obj and obj:IsA("Attachment") then
			return obj.WorldCFrame
		end
		if obj and obj:IsA("BasePart") then
			return obj.CFrame
		end
	end
	local pivot
	local function relative(cf)
		if not cf then
			return CFrame.identity
		end
		pivot = pivot or cf
		local offset = pivot:ToObjectSpace(cf)
		if offset.Position.Magnitude > 60 then
			return offset.Rotation
		end
		return offset
	end
	local stats = { emitters = 0, beams = 0, trails = 0, temporaryPairs = 0 }
	local function start(copy, duration, burst)
		if not bin.Parent then
			return
		end
		if copy:IsA("ParticleEmitter") then
			copy:Emit(if checkOnly then 1 else burst)
			stats.emitters += 1
			if checkOnly then
				copy:Clear()
			end
		elseif copy:IsA("Beam") then
			stats.beams += 1
		else
			stats.trails += 1
		end
		copy.Enabled = duration > 0 or checkOnly
		if not checkOnly and duration > 0 then
			task.delay(duration, function()
				if copy.Parent then
					copy.Enabled = false
				end
			end)
		end
	end
	local ok, err = pcall(function()
		for _, item in rows do
			if not (item:IsA("ParticleEmitter") or item:IsA("Trail") or item:IsA("Beam")) then
				continue
			end
			local copy = assert(item:Clone())
			copy:ClearAllChildren()
			copy.Enabled = false
			local isEmitter = copy:IsA("ParticleEmitter")
			if isEmitter then
				copy.Parent = point(base, relative(frame(item.Parent)))
			else
				local part = if item:IsA("Trail") then moving else base
				local a, b = frame(item.Attachment0), frame(item.Attachment1)
				local first = relative(a or b)
				local last = if a and b then relative(b) else first
				if (last.Position - first.Position).Magnitude < 0.001 then
					last = first * (if item:IsA("Trail") then CFrame.new(0, 1, 0) else CFrame.new(5, 0, 0))
					stats.temporaryPairs += 1
				end
				copy.Attachment0, copy.Attachment1 = point(part, first), point(part, last)
				copy.Parent = part
			end
			local delayTime = math.clamp(tonumber(item:GetAttribute("EmitDelay")) or 0, 0, 4)
			local duration =
				math.clamp(tonumber(item:GetAttribute("EmitDuration")) or (if isEmitter then 0 else 1.2), 0, 3)
			local burst = math.clamp(math.floor(tonumber(item:GetAttribute("EmitCount")) or 4), 1, 32)
			if checkOnly or delayTime == 0 then
				start(copy, duration, burst)
			else
				task.delay(delayTime, start, copy, duration, burst)
			end
		end
		if not checkOnly then
			game:GetService("TweenService")
				:Create(
					moving,
					TweenInfo.new(1, Enum.EasingStyle.Linear, Enum.EasingDirection.InOut, 3, true),
					{ CFrame = origin * CFrame.new(0, 0, -7) }
				)
				:Play()
		end
	end)
	if checkOnly or not ok then
		bin:Destroy()
	end
	assert(ok, tostring(err))
	return stats
end

local selected = game:GetService("Selection"):Get()
assert(game:GetService("RunService"):IsEdit() and #selected == 1, "Select one import in Edit mode")
return preview(selected[1], workspace.CurrentCamera.CFrame * CFrame.new(0, 0, -18), false)
