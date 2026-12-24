-- KyronixStudiosVFX 4.0 / client presentation. The host owns trigger, permissions, movement and damage.
local Run = game:GetService("RunService")
local Players = game:GetService("Players")
local ability = require(script.Parent.Ability)
local scene = require(script.Parent.SceneData)
local C = { data = scene, warm = ability.warm }
local function pos(t)
	for i = 2, #scene.warp do
		local a, b = scene.warp[i - 1], scene.warp[i]
		if t <= b[1] then
			return a[2] + (b[2] - a[2]) * math.clamp((t - a[1]) / (b[1] - a[1]), 0, 1)
		end
	end
	return scene.warp[#scene.warp][2]
end
C.sourceTime = pos
local function vec(v)
	return Vector3.new(v[1], v[2], v[3])
end
local function shot(t)
	local i = 1
	while scene.shots[i + 1] and scene.shots[i + 1][1] <= t do
		i += 1
	end
	local k = scene.shots[i]
	local q = math.clamp((t - k[1]) / ((scene.shots[i + 1] and scene.shots[i + 1][1] or scene.duration) - k[1]), 0, 1)
	if k[2] ~= "Chase" then
		q = q * (1.7 - 0.7 * q)
	end
	return vec(k[3]):Lerp(vec(k[7]), q),
		vec(k[4]):Lerp(vec(k[8]), q),
		k[5] + q * (k[9] - k[5]),
		math.rad(k[6] + q * (k[10] - k[6]))
end
function C.play(options)
	assert(Run:IsClient(), "Cinema requires a local client")
	local o = options or {}
	local viewer = Players.LocalPlayer
	local player = o.actor or viewer.Character
	local root = player and player:FindFirstChild("HumanoidRootPart")
	if not root and not o.frame then
		return nil, "missing actor or stage"
	end
	local cam = workspace.CurrentCamera
	local owns = cam and o.camera ~= false and not o.spectator and not o.reduced
	if owns and cam:GetAttribute("KyronixSceneOwner") then
		return nil, "camera in use"
	end
	local start = math.max(0, o.startAt or 0)
	if start >= scene.duration then
		return nil, "scene over"
	end
	local now = start
	local base = o.frame or (root.CFrame * CFrame.new(0, -(o.hipHeight or 3), 0) * CFrame.Angles(0, math.pi / 2, 0))
	local origin = base * CFrame.new(vec(scene.origin))
	local cancelled, paused, ended = false, false, false
	local links, sounds, tracks = {}, {}, {}
	local fx, ui, line, flash, prev, owner
	local handle = {}
	local function connect(signal, fn)
		table.insert(links, signal:Connect(fn))
	end
	local function discard(item)
		pcall(function()
			item:Destroy()
		end)
	end
	local function finish(reason)
		if cancelled then
			return
		end
		cancelled = true
		for _, v in ipairs(links) do
			v:Disconnect()
		end
		if fx then
			pcall(fx.stop)
		end
		for _, track in ipairs(tracks) do
			pcall(function()
				track:Stop(0.1)
			end)
		end
		for _, sound in ipairs(sounds) do
			discard(sound)
		end
		if ui then
			discard(ui)
		end
		if prev and cam:GetAttribute("KyronixSceneOwner") == owner then
			cam:SetAttribute("KyronixSceneOwner", nil)
			cam.FieldOfView = prev.fov
			cam.CFrame = prev.cf
			if prev.subject and prev.subject.Parent then
				cam.CameraSubject = prev.subject
			end
			cam.CameraType = prev.kind
		end
		if o.onDone then
			pcall(o.onDone, reason)
		end
	end
	function handle.stop()
		finish("cancel")
	end
	function handle.time()
		return now
	end
	function handle.skip()
		if scene.skipAfter and now >= scene.skipAfter then
			finish("skip")
			return true
		end
		return false
	end
	function handle.pause()
		if paused or cancelled then
			return
		end
		paused = true
		if fx then
			fx.pause()
		end
		for _, s in ipairs(sounds) do
			if s.IsPlaying then
				s:Pause()
			end
		end
	end
	function handle.resume()
		if not paused or cancelled then
			return
		end
		paused = false
		if fx then
			fx.resume()
		end
		for _, s in ipairs(sounds) do
			if s.IsPaused then
				s:Resume()
			end
		end
	end
	local function cue(event)
		local label, value = event[2], event[3]
		if label == "line" and line then
			line.Text = value
		elseif label == "impact" and flash and not o.reduced and o.flash == true then
			flash.BackgroundTransparency = 0.78
		elseif label == "sound" and not o.mute then
			local id = (o.sounds or {})[value]
			if type(id) == "string" and string.match(id, "^rbxassetid://%d+$") then
				local s = Instance.new("Sound")
				table.insert(sounds, s)
				s.SoundId = id
				s.Volume = math.clamp(o.volume or 0.45, 0, 1)
				s.Parent = game:GetService("SoundService")
				s:Play()
			end
		end
		if o.onEvent then
			task.defer(o.onEvent, label, value, event[1])
		end
	end
	local function setup()
		if owns then
			owner = game:GetService("HttpService"):GenerateGUID(false)
			prev = { kind = cam.CameraType, subject = cam.CameraSubject, cf = cam.CFrame, fov = cam.FieldOfView }
			cam:SetAttribute("KyronixSceneOwner", owner)
			cam.CameraType = Enum.CameraType.Scriptable
		end
		if not o.spectator and o.ui ~= false and viewer:FindFirstChildOfClass("PlayerGui") then
			ui = Instance.new("ScreenGui")
			ui.Name = "KyronixCinema"
			ui.IgnoreGuiInset = true
			ui.ResetOnSpawn = false
			ui.Parent = viewer:FindFirstChildOfClass("PlayerGui")
			if owns and o.letterbox then
				for _, y in ipairs({ 0, 0.932 }) do
					local bar = Instance.new("Frame")
					bar.BackgroundColor3 = Color3.new()
					bar.BorderSizePixel = 0
					bar.Size = UDim2.fromScale(1, 0.068)
					bar.Position = UDim2.fromScale(0, y)
					bar.Parent = ui
				end
			end
			flash = Instance.new("Frame")
			flash.BackgroundColor3 = Color3.new(1, 0.74, 0.53)
			flash.BackgroundTransparency = 1
			flash.Size = UDim2.fromScale(1, 1)
			flash.Parent = ui
			line = Instance.new("TextLabel")
			line.BackgroundTransparency = 1
			line.Text = ""
			line.TextColor3 = Color3.new(1, 1, 1)
			line.TextStrokeTransparency = 0.2
			line.TextScaled = true
			line.Size = UDim2.fromScale(0.78, 0.047)
			line.Position = UDim2.fromScale(0.11, 0.84)
			line.Parent = ui
		end
		local function bind(model, track)
			if not model then
				return
			end
			local hum = model:FindFirstChildOfClass("Humanoid")
			if hum then
				if hum.Health <= 0 then
					error("actor dead")
				end
				connect(hum.Died, function()
					finish("death")
				end)
			end
			connect(model.AncestryChanged, function()
				if not model:IsDescendantOf(workspace) then
					finish("actor removed")
				end
			end)
			if track and not o.spectator then
				assert(track.Length > 0, "Preload animation before playing")
				table.insert(tracks, track)
				track:Play(0.04, 1, 0)
				track.TimePosition = start
			end
		end
		bind(player, o.track)
		bind(o.target, o.targetTrack)
		local opts = table.clone(o.effect or {})
		opts.camera = false
		opts.screen = false
		opts.reduced = o.reduced
		opts.startAt = pos(now)
		opts.particleRate = function()
			if paused then
				return 0
			end
			return (pos(now + 1 / 120) - pos(now)) * 120
		end
		opts.clock = function()
			return pos(now)
		end
		opts.mute = true
		opts.world = not o.spectator and opts.world ~= false
		opts.important = not o.spectator
		opts.anchors = table.clone(opts.anchors or {})
		if o.target and o.target.PrimaryPart and not opts.anchors.Target then
			opts.anchors.Target = o.target.PrimaryPart
		end
		local reason
		fx, reason = ability.play(origin, opts)
		assert(fx, reason)
		local cursor = 1
		while scene.events[cursor] and scene.events[cursor][1] < start do
			local e = scene.events[cursor]
			if line and e[2] == "line" then
				line.Text = e[3]
			end
			cursor += 1
		end
		local ray = RaycastParams.new()
		ray.FilterType = Enum.RaycastFilterType.Exclude
		ray.FilterDescendantsInstances = { player, o.target }
		ray.RespectCanCollide = true
		local function step(dt)
			if cancelled or paused then
				return
			end
			if owns and (workspace.CurrentCamera ~= cam or cam:GetAttribute("KyronixSceneOwner") ~= owner) then
				finish("camera replaced")
				return
			end
			if ended then
				return
			end
			local nextTime = o.sceneClock and o.sceneClock() or now + dt
			if type(nextTime) ~= "number" or nextTime ~= nextTime or nextTime < now - 0.002 then
				finish("clock reset")
				return
			end
			now = math.clamp(nextTime, now, scene.duration)
			for _, track in ipairs(tracks) do
				track.TimePosition = math.min(now, math.max(0, track.Length - 0.0001))
			end
			if flash then
				flash.BackgroundTransparency = math.min(1, flash.BackgroundTransparency + dt * 2.8)
			end
			while scene.events[cursor] and scene.events[cursor][1] <= now do
				cue(scene.events[cursor])
				cursor += 1
			end
			if owns then
				local eye, focus, lens, roll = shot(now)
				eye = origin * eye
				focus = origin * focus
				local delta = eye - focus
				if delta.Magnitude > 0.2 then
					local hit = workspace:Raycast(focus, delta, ray)
					if hit then
						eye = focus + delta.Unit * math.max(0.2, hit.Distance - 0.22)
					end
					local view = CFrame.lookAt(eye, focus) * CFrame.Angles(0, 0, roll)
					local ar = cam.ViewportSize.X / math.max(1, cam.ViewportSize.Y)
					local fov = math.clamp(math.deg(2 * math.atan(18 / (lens * ar))), 15, 110)
					local k = math.clamp((now - scene.duration + 0.42) / 0.42, 0, 1)
					k = k * k * (3 - 2 * k)
					cam.CFrame = view:Lerp(prev.cf, k)
					cam.FieldOfView = fov + (prev.fov - fov) * k
				end
			end
			if now >= scene.duration then
				ended = true
				finish("end")
			end
		end
		connect(Run.RenderStepped, function(dt)
			local ok, err = pcall(step, dt)
			if not ok then
				finish("error")
				warn(err)
			end
		end)
		step(0)
	end
	local ok, err = pcall(setup)
	if not ok then
		finish("error")
		return nil, tostring(err)
	end
	return handle
end
-- For an external Director. Its camera and actor tracks retain ownership.
function C.bindClock(stageTrack, options)
	local o = table.clone(options or {})
	o.camera = false
	o.track = nil
	o.targetTrack = nil
	o.ui = false
	o.startAt = stageTrack.TimePosition
	o.sceneClock = function()
		if not stageTrack.IsPlaying then
			return nil
		end
		return stageTrack.TimePosition
	end
	return C.play(o)
end
return C
