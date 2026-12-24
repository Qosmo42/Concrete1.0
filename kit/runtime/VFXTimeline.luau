-- Local visual playback only. Warm templates BEFORE connecting animation events.
local R = {}
local Run = game:GetService("RunService")
local Asset = game:GetService("AssetService")
local Pool = {}
local Cache = {}
local Masks = {}
local Playing = {}
-- One local sky owner. No writes to the player camera or existing Lighting settings.
local domains = {}
local function strongest()
    local owner
    for _, d in pairs(domains) do
        if d.weight > 0 and (not owner or d.weight>owner.weight or (d.weight==owner.weight and d.order>owner.order)) then owner=d end
    end
    return owner
end
-- Shared, reversible visual-only floor override within this ability.
-- Tagged roots can be parts or folders. Never mutate collisions or scene transparency.
local covered={}
local function collectFloor(domain, hit, options)
    domain.parts={}
    domain.links={}
    local function include(p)
        if p:IsA("BasePart") and not p:IsA("Terrain") and not p:FindFirstAncestorWhichIsA("Accessory")
            or p:IsA("Decal") or p:IsA("Texture") then
            domain.parts[p]=true
        end
    end
    local function root(p)
        if not p or not p:IsDescendantOf(workspace) or p:IsA("Terrain") then return end
        include(p)
        for _,child in ipairs(p:GetDescendants()) do include(child) end
        table.insert(domain.links,p.DescendantAdded:Connect(include))
    end
    local tags=game:GetService("CollectionService")
    if options.floors then
        for _,p in ipairs(options.floors) do root(p) end
    else
        for _,p in ipairs(tags:GetTagged("VFXDomainFloor")) do root(p) end
        table.insert(domain.links,tags:GetInstanceAddedSignal("VFXDomainFloor"):Connect(root))
        for _,name in ipairs({"Floor","Floors","Baseplate","TestGround"}) do root(workspace:FindFirstChild(name)) end
        if hit and hit.Normal.Y>.45 and hit.Instance:IsA("BasePart") then
            local part=hit.Instance
            local parent=part:FindFirstAncestorOfClass("Model")
            if not (parent and parent:FindFirstChildOfClass("Humanoid")) then root(part) end
        end
    end
end
local function cover(domain,weight)
    if not domain.parts or (domain.last==0 and weight==0) then return end
    domain.last=weight
    for p in pairs(domain.parts) do
        local entry=covered[p]
        if not entry and weight>0 and p.Parent then
            entry={base=p.LocalTransparencyModifier,owners={}}
            covered[p]=entry
        end
        if entry then
            entry.owners[domain]=weight>0 and weight or nil
            local w=0
            for _,v in pairs(entry.owners) do w=math.max(w,v) end
            if p.Parent then p.LocalTransparencyModifier=entry.base+(1-entry.base)*w end
            if w==0 then covered[p]=nil end
        end
    end
end
local active = 0
local serial = 0
local frames = 0
local worst = 0
local misses = {}
local function warnOnce(n, msg)
	if not misses[n] then
		misses[n] = true
		warn("KyronixStudiosVFX", n, msg)
	end
end
local function vec(v)
	return Vector3.new(v[1], v[2], v[3])
end
local function get(x)
	if type(x) == "function" then
		return get(x())
	end
	if typeof(x) == "CFrame" then
		return x
	end
	if typeof(x) == "Vector3" then
		return CFrame.new(x)
	end
	if not x or not x.Parent then
		return nil
	end
	if x:IsA("Attachment") then
		return x.WorldCFrame
	end
	return x:GetPivot()
end
local function sample(l, t)
	local keys = l.keys
	if t < keys[1][1] or t > keys[#keys][1] then
		return
	end
	for i = 2, #keys do
		local b = keys[i]
		if t <= b[1] then
			local a = keys[i - 1]
			local x = (t - a[1]) / (b[1] - a[1])
			if l.ease == "smooth" then
				x = x * x * (3 - 2 * x)
			elseif l.ease == "out" then
				x = 1 - (1 - x) ^ 3
			end
			local r = vec(a[3]):Lerp(vec(b[3]), x) * (math.pi / 180)
			return CFrame.new(vec(a[2]):Lerp(vec(b[2]), x)) * CFrame.Angles(r.X, r.Y, r.Z),
				vec(a[4]):Lerp(vec(b[4]), x),
				a[5] + (b[5] - a[5]) * x
		end
	end
end
R.sample = sample
function R.length(s)
	return s.duration
end
local function makeMesh(m)
	local e = assert(Asset:CreateEditableMesh(), "device mesh budget")
	local ok, p = pcall(function()
		local v = {}
		for i, x in ipairs(m.vertices) do
			v[i] = e:AddVertex(vec(x) - vec(m.center))
		end
		local uvCache = {}
		for i, f in ipairs(m.triangles) do
			local uv = {}
			for j, a in ipairs(m.uv[i]) do
				local coord = Vector2.new(a[1], a[2])
                local id = uvCache[coord]
                if not id then
                    id = e:AddUV(coord)
                    uvCache[coord] = id
                end
                uv[j] = id
			end
			local a, b, c = v[f[1] + 1], v[f[2] + 1], v[f[3] + 1]
			e:SetFaceUVs(e:AddTriangle(a, b, c), uv)
			if not m.closed and #m.triangles < 9500 then
				e:SetFaceUVs(e:AddTriangle(c, b, a), { uv[3], uv[2], uv[1] })
			end
		end
		-- Release the large topology workspace once this immutable template is complete.
        local converted, fixed = pcall(function()
            return Asset:CreateEditableMeshAsync(Content.fromObject(e), { FixedSize = true })
        end)
        if converted and fixed and fixed ~= e then
            e:Destroy()
            e = fixed
        end
        return Asset:CreateMeshPartAsync(Content.fromObject(e))
	end)
	if not ok then
		e:Destroy()
		error(p)
	end
	return { part = p, mesh = e }
end
local function template(s, n, o)
	if o.templates then
		local p = o.templates:FindFirstChild(n, true)
		if p and p:IsA("MeshPart") then
			return p
		end
	end
	local row = Cache[s] and Cache[s][n]
	return row and row.part
end
local function loadMask(info)
	local n = info.width
	assert(n > 0 and n <= 512 and #info.alpha == n * n, "invalid mask")
	local rgba = buffer.create(4 * n * n)
	for i = 1, #info.alpha do
		local a = assert(tonumber(string.sub(info.alpha, i, i), 16))
		buffer.writeu32(rgba, (i - 1) * 4, 0xffffff + (a * 17) * 0x1000000)
	end
	local size = Vector2.new(n, n)
	local tex = assert(Asset:CreateEditableImage({ Size = size }), "mask memory budget")
	local ok, err = pcall(function()
		tex:WritePixelsBuffer(Vector2.new(0, 0), size, rgba)
	end)
	if not ok then
		tex:Destroy()
		error(err)
	end
	return tex
end
local function applyMask(target, tex)
	return pcall(function()
		target.TextureContent = Content.fromObject(tex)
	end)
end
function R.preload(s, o)
	o = o or {}
	Cache[s] = Cache[s] or {}
	local list = {}
	local missing = {}
	if s.softMasks and o.editable then
		Masks[s] = Masks[s] or {}
		for name, info in pairs(s.softMasks) do
			if not Masks[s][name] and not (o.masks and o.masks[name]) then
				local ok, tex = pcall(loadMask, info)
				if ok then
					Masks[s][name] = tex
				else
					warnOnce("mask/" .. name, tex)
				end
			end
		end
	end
	for n, m in pairs(s.geometry) do
		if not template(s, n, o) and o.editable then
			local ok, row = pcall(makeMesh, m)
			if ok then
				Cache[s][n] = row
			else
				warnOnce(n, row)
			end
		end
		local p = template(s, n, o)
		if p then
			table.insert(list, p)
		else
			table.insert(missing, n)
		end
	end
	for _, l in ipairs(s.layers) do
		if l.texture then
			table.insert(list, l.texture)
		end
	end
	if #list > 0 then
		local ok, err = pcall(function()
			game:GetService("ContentProvider"):PreloadAsync(list, function(id, status)
				if status ~= Enum.AssetFetchStatus.Success then
					table.insert(missing, id)
				end
			end)
		end)
		if not ok then
			table.insert(missing, tostring(err))
		end
	end
	return missing
end
local function part(proto, shape)
	local key = proto or shape
	local bin = Pool[key]
	local p = bin and table.remove(bin)
	if not p then
		if proto then
			p = proto:Clone()
			for _, child in ipairs(p:GetChildren()) do
				child:Destroy()
			end
		else
			p = Instance.new("Part")
			p.Shape = shape == "orb" and Enum.PartType.Ball
				or shape == "ring" and Enum.PartType.Cylinder
				or Enum.PartType.Block
		end
	end
	p.Anchored = true
	p.CanCollide = false
	p.CanTouch = false
	p.CanQuery = false
	p.CastShadow = false
	p.Material = Enum.Material.Neon
	p.Transparency = 1
	p.Size = Vector3.new(0.05, 0.05, 0.05)
	return p, key
end
local function release(p, key)
	p.Parent = nil
	p:ClearAllChildren()
	if p:IsA("MeshPart") then
		p.TextureID = key.TextureID
	end
	Pool[key] = Pool[key] or {}
	if #Pool[key] < 32 then
		table.insert(Pool[key], p)
	else
		p:Destroy()
	end
end
local function floorAt(cf, o)
	local filter = RaycastParams.new()
	filter.FilterType = Enum.RaycastFilterType.Exclude
	filter.FilterDescendantsInstances = o.exclude or {}
	local hit = workspace:Raycast(cf.Position + Vector3.yAxis * 4, -Vector3.yAxis * (o.depth or 32), filter)
	if not hit then
		return cf
	end
	local up = hit.Normal
	local right = cf.LookVector:Cross(up)
	if right.Magnitude < 0.01 then
		right = cf.RightVector:Cross(up)
	end
	local ground = CFrame.fromMatrix(hit.Position + up * 0.055, right.Unit, up)
	local obj = hit.Instance
	if obj:IsA("BasePart") and not obj:IsA("Terrain") then
		local relative = obj.CFrame:ToObjectSpace(ground)
		return ground, function()
			return obj.Parent and obj.CFrame * relative or ground
		end, hit
	end
	return ground, nil, hit
end
local function native(l, p, c, image, override)
	local k = l.kind
	local a = Instance.new("Attachment", p)
	if k == "particles" then
		local x = Instance.new("ParticleEmitter")
		x.Enabled = false
		x.Lifetime = NumberRange.new(l.lifetimeMin or l.lifetime or 1, l.lifetime or 1)
		x.Speed = NumberRange.new(l.speedMin or (l.speed or 5) * 0.5, l.speed or 5)
		x.SpreadAngle = l.spread and Vector2.new(l.spread[1], l.spread[2]) or Vector2.new(180, 180)
		x.Drag = l.drag or 2
		x.Acceleration = l.acceleration and vec(l.acceleration) or Vector3.new(0, -4, 0)
		x.Color = ColorSequence.new(c)
		x.LightEmission = l.lightEmission or 0.85
		x.Texture = override or l.texture or "rbxasset://textures/particles/sparkles_main.dds"
		if l.brightness then
			x.LightInfluence = 0
			x.Brightness = l.brightness
		end
		if image and not override and not applyMask(x, image) then
			warnOnce("sprite/" .. l.material, "Using built-in sprite fallback")
		end
		if l.material == "powder" then
			x.Rotation = NumberRange.new(-180, 180)
			x.RotSpeed = NumberRange.new(-36, 36)
		end
		x.Size = NumberSequence.new(l.width or 0.35, 0)
		x.Transparency = NumberSequence.new(0, 1)
		for field, values in pairs(l.sequences or {}) do
			if field == "Transparency" or field == "Size" then
				local points = {}
				for _, entry in ipairs(values) do
					table.insert(points, NumberSequenceKeypoint.new(entry[1], entry[2], entry[3] or 0))
				end
				x[field] = NumberSequence.new(points)
			end
		end
		if l.grid and (l.texture or override or image) then
			x.FlipbookLayout = Enum.ParticleFlipbookLayout["Grid" .. l.grid .. "x" .. l.grid]
			x.FlipbookMode = Enum.ParticleFlipbookMode.OneShot
		end
		x.Parent = a
		return x
	elseif k == "light" then
		local x = Instance.new("PointLight", a)
		x.Color = c
		x.Range = l.range or 14
		x.Shadows = false
		x.Enabled = false
		return x
	else
		local b = Instance.new("Attachment", p)
		local x = Instance.new(k == "beam" and "Beam" or "Trail")
		x.Attachment0 = a
		x.Attachment1 = b
		x.Color = ColorSequence.new(c)
		x.Enabled = false
		x.FaceCamera = true
		x.LightEmission = 1
		if l.texture then
			x.Texture = l.texture
		end
		if k == "beam" then
			x.Width0 = l.width or 0.35
			x.Width1 = l.tip or 0.06
			x.CurveSize0 = l.curve or 0
			x.CurveSize1 = l.curve or 0
			x.TextureSpeed = l.scroll or 0
		else
			x.Lifetime = l.lifetime or 0.2
		end
		x.Parent = a
		return x, b
	end
end
-- Additive kick layered after the player's camera controller. Remove our last offset before the next frame.
function R.cameraKick()
	serial += 1
	local name = "VFXKick" .. tostring(serial) .. "_" .. tostring(os.clock())
	local amt, phase = 0, 0
	local cam, before, after, fov, zoom
	local function reset()
		if cam and cam.Parent then
			if cam.CFrame == after then
				cam.CFrame = before
			end
			if math.abs(cam.FieldOfView - zoom) < 0.0002 then
				cam.FieldOfView = fov
			end
		end
		cam = nil
	end
	Run:BindToRenderStep(name .. "Pre", Enum.RenderPriority.Camera.Value - 1, reset)
	Run:BindToRenderStep(name, Enum.RenderPriority.Camera.Value + 1, function()
		if amt < 0.001 then
			return
		end
		cam = workspace.CurrentCamera
		if not cam then
			return
		end
		before = cam.CFrame
		fov = cam.FieldOfView
		after = before
			* CFrame.Angles(0.009 * amt * math.sin(phase * 89), 0.007 * amt * math.cos(phase * 73), 0.004 * amt)
		zoom = math.min(120, fov + amt * 3.2)
		cam.CFrame = after
		cam.FieldOfView = zoom
	end)
	return function(power, t)
		amt = math.clamp(power, 0, 1)
		phase = t
	end, function()
		Run:UnbindFromRenderStep(name)
		Run:UnbindFromRenderStep(name .. "Pre")
		reset()
	end
end
function R.play(s, origin, o)
	o = o or {}
	if active >= (o.maxCasts or 12) then
		return nil, "cast limit"
	end
	local base = assert(get(origin), "missing origin")
	if s.lane and o.aim then
		local direction = assert(get(o.aim), "missing lane target").Position - base.Position
		local heading = Vector3.new(direction.X, 0, direction.Z)
		if heading.Magnitude < 0.001 then
			return nil, "lane needs a horizontal direction"
		end
		base = CFrame.lookAt(base.Position, base.Position + heading)
	end
	local camera = workspace.CurrentCamera
	local dist = camera and (camera.CFrame.Position - base.Position).Magnitude or 0
	local worldEnabled=s.world and o.world~=false and Run:IsClient()
    local far=dist>(o.cull or 360) and not o.important
    if far and not worldEnabled then
		return nil, "distance"
	end
	local quality = math.min(o.rank or 4, dist > 125 and 0 or dist > 66 and 1 or 4)
	if s.weapon and o.adaptive ~= false then
        local projected = camera and camera.ViewportSize and camera.ViewportSize.Y * 6 / math.max(1,dist) or 200
        if projected < 42 or active >= 4 then quality = math.min(quality,1)
        elseif active >= 2 then quality = math.min(quality,2) end
        if o.reduced then quality = math.min(quality,1) end
    end
    local ground, follow, hit = floorAt(base, o)
	local sites = {}
    if s.contacts then
        local filter = RaycastParams.new()
        filter.FilterDescendantsInstances = o.exclude or {}
        for n, site in pairs(s.contacts) do
            local frame, followSite, result = floorAt(base * CFrame.new(vec(site.localPoint)), o)
            if result and result.Normal.Y > (o.minNormal or 0.35) then
                local height = s.framing[1] * 2.6
                local ceiling = workspace:Raycast(frame.Position,frame.UpVector*height,filter)
                sites[n] = {cf=frame, follow=followSite, surface=result.Material.Name,
                    factor=ceiling and math.min(1,ceiling.Distance/height) or 1}
            else
                sites[n] = {skip=true}
            end
        end
    end
    local function resolve(n, t)
        local site=sites[n]
        if site then
            if site.skip then return nil end
            return site.follow and site.follow() or site.cf
        end
		local external = get(o.anchors and o.anchors[n])
		if external then
			-- The player's wrist can twist without turning the whole attack.
			if n == "CastHand" and s.lane then
				return CFrame.new(external.Position) * ground.Rotation
			end
			return external
		end
		if s.anchorKeys and s.anchorKeys[n] then
			local keys = s.anchorKeys[n]
			local offset = sample({ keys = keys }, math.clamp(t, keys[1][1], keys[#keys][1]))
			return (n == "CastHand" and ground or base) * offset
		end
		if n == "Aura" then
			return get(o.anchors and o.anchors.Caster) or base
		end
		return nil
	end
	local folder = Instance.new("Folder")
	folder.Name = s.name
	folder.Parent = o.parent or workspace
	local rows = {}
	local h = {}
	local clock = math.clamp(o.freezeAt or o.startAt or 0, 0, s.duration)
	local conn, flash
    local domain
    if worldEnabled then
        domain={weight=0,order=serial,tint=Instance.new("ColorCorrectionEffect")}
        domain.tint.Name="KyronixDomain"
        domain.tint.Enabled=false
        domain.tint.Parent=game:GetService("Lighting")
        domains[h]=domain
    end
	local stopped = false
	local cameraFn, cleanup = (not s.fixedView) and o.camera or nil, nil
	if cameraFn == true and not o.reduced and dist < 66 and Run:IsClient() then
		cameraFn, cleanup = R.cameraKick()
	elseif type(cameraFn) ~= "function" then
		cameraFn = nil
	end
	active += 1
	serial += 1
	Playing[h] = true
	local paused = false
    local seen = {}
    function h.pause()
        paused = true
        if o.clock then
            for _,item in ipairs(folder:GetDescendants()) do
                if item:IsA("ParticleEmitter") then item.TimeScale=0 end
            end
        end
    end
    function h.resume() paused = false end
    function h.time()
		return clock
	end
	function h.stop()
		if stopped then
			return
		end
		stopped = true
		active -= 1
		Playing[h] = nil
        if domain then
            cover(domain,0)
            for _,link in ipairs(domain.links or {}) do link:Disconnect() end
            domains[h]=nil
            domain.tint:Destroy()
        end
		if conn then
			conn:Disconnect()
		end
		if flash then
			flash:Destroy()
		end
		for _, row in ipairs(rows) do
			if row.p then
				if row.p.Parent then
					release(row.p, row.key)
				else
					row.p:Destroy()
				end
			end
		end
		folder:Destroy()
		if cleanup then
			cleanup()
		end
		if cameraFn and not o.reduced then
			pcall(cameraFn, 0, clock, 0)
		end
		if o.onDone then
			pcall(o.onDone)
		end
	end
	local function setup()
        if domain and s.world.hideFloor and o.hideFloor~=false then collectFloor(domain,hit,o) end
		for _, l in ipairs(s.layers) do
			if (l.world and not domain) or (far and not l.world) or (sites[l.anchor] and sites[l.anchor].skip) or l.rank > (l.world and math.min(o.rank or 4, o.reduced and 0 or 4) or quality) or o.reduced and (l.kind == "screen" or l.kind == "light") then
				continue
			end
			local c = Color3.fromHex(l.color)
            if l.id=="WorldNight" and s.world and s.world.base then c=Color3.fromHex(s.world.base) end
            if l.world and l.radiant then c=Color3.new(math.min(1,c.R*1.32),math.min(1,c.G*1.32),math.min(1,c.B*1.32)) end
			local row = { l = l }
			table.insert(rows, row)
			if l.kind == "screen" then
				if o.screen and camera and not flash then
					flash = Instance.new("ColorCorrectionEffect", camera)
					flash.Name = "VFXFlash"
				end
			else
				local m = l.kind == "mesh" and s.geometry[l.mesh]
				local proto = m and template(s, l.mesh, o)
				local shape = m and m.shape or "Anchor"
				if m and not proto then
					warnOnce(l.mesh, "missing template, using rough proxy")
					if o.strict then
						error("missing mesh " .. l.mesh)
					end
				end
				row.p, row.key = part(proto, shape)
				row.m = m
				row.proxy = m and not proto
				local p = row.p
				p.Name = l.id
				if l.finish=="Steel" or l.finish=="Filigree" then
                    p.Material = Enum.Material.Metal
                elseif l.finish=="Wrap" then
                    p.Material = Enum.Material.SmoothPlastic
                elseif s.lane and l.color == "020425" then
					p.Material = Enum.Material.SmoothPlastic
				end
				local site=sites[l.anchor]
                if site and l.surface then
                    local hues = o.surfaceColors or {Water="72cbff",Grass="a4bb65",Sand="dcbd8d",Metal="ffb366",Wood="b58559"}
                    if hues[site.surface] then c=Color3.fromHex(hues[site.surface]) end
                end
                p.Color = l.inheritGround and hit and hit.Instance:IsA("BasePart") and hit.Instance.Color or c
				local override = l.material and o.masks and o.masks[l.material]
				local image = l.material and Masks[s] and Masks[s][l.material]
				local texture = override or l.texture
				local textured = false
				if proto and texture then
					p.TextureID = texture
					textured = true
				elseif proto and image then
					textured = applyMask(p, image)
					if not textured then
						warnOnce("mesh/" .. l.material, "Using reduced opacity fallback")
					end
				end
				-- Fully opaque parts can suppress alpha on procedural images.
                row.alpha = textured and (l.world and .92 or l.radiant and 0.76 or 0.995) or (l.fallbackAlpha or 1)
				if l.id=="WorldNight" and textured then
                    p.Color=Color3.fromHex(s.world.color or "c20020")
                    row.alpha=1
                end
                if l.gameAlpha and textured then row.alpha=l.gameAlpha end
                p.Parent = folder
                if not m then
					row.fx, row.tip = native(l, p, c, image, override)
				end
			end
		end
	end
	local function tick(t, dt)
		if not folder.Parent then
			h.stop()
			return
		end
		local at = o.follow and get(origin) or base
		local floor = follow and follow() or ground
		local pulse = 0
        local skyActive=false
        if domain then
            local w=0
            for _,span in ipairs(s.world.intervals) do
                if t>=span[1] and t<=span[4] then
                    w=math.min(1,(t-span[1])/(span[2]-span[1]),(span[4]-t)/(span[4]-span[3]))
                end
            end
            domain.weight=w
            cover(domain,math.clamp((w-.08)/.85,0,1))
            skyActive=strongest()==domain
            if skyActive then
                for _,other in pairs(domains) do
                    if domain~=other then other.tint.Enabled=false end
                end
            end
            domain.tint.Enabled=skyActive
            if skyActive then
                local strength=w*(o.reduced and 0.28 or 1)
                domain.tint.TintColor=Color3.new(1,1-.26*strength,1-.23*strength)
                domain.tint.Brightness=0
                domain.tint.Contrast=0
            end
        end
        if (o.onCue or o.sounds or s.audio) and not o.freezeAt then
            for name,time in pairs(s.markers or {}) do
                if t>=time and not seen[name] then
                    seen[name]=true
                    local site = sites["Site"..(string.match(name,"^Strike(%d+)$") or "")]
                    if not (site and site.skip) and time >= (o.startAt or 0) then
                        if o.onCue then pcall(o.onCue,name,time,site and (site.follow and site.follow() or site.cf) or at,site and site.surface) end
                        local sound=(o.sounds or s.audio or {})[name]
                        if type(sound)=="string" and string.match(sound,"^rbxassetid://%d+$") and not o.mute then
                            local audio=Instance.new("Sound")
                            audio.SoundId=sound
                            audio.Volume=math.clamp(o.volume or 0.4,0,1)
                            audio.Parent=folder
                            audio:Play()
                        end
                    end
                end
            end
        end
		for _, row in ipairs(rows) do
			local l = row.l
			local cf, scale, opacity = sample(l, t)
			local p = row.p
			if l.kind == "screen" then
				pulse = math.max(pulse, (opacity or 0) * l.power)
				continue
			end
			if not cf then
				p.Transparency = 1
				if row.fx then
					row.fx.Enabled = false
				end
				continue
			end
			local anchor = l.anchor
			-- One locked frame for the telegraph, charge, shot and wound.
			-- A caster turning mid-shot must never move the damage warning.
			local root = s.lane and floor or at
            if l.world then
                local viewer=workspace.CurrentCamera
                if not skyActive or not viewer or row.proxy then
                    p.Transparency=1
                    continue
                end
                root=CFrame.new(viewer.CFrame.Position)
            end
			if anchor == "Ground" then
				root = floor
			elseif anchor and anchor ~= "Origin" then
				root = resolve(anchor, t)
				if not root then
					warnOnce(anchor, "missing anchor")
					p.Transparency = 1
					if row.fx then
						row.fx.Enabled = false
					end
					continue
				end
			end
			local site=sites[anchor]
            if site and site.factor < 1 and (l.finish or l.kind=="trail") then
                cf=CFrame.new(cf.Position*site.factor)*cf.Rotation
                scale*=site.factor
            end
            cf = root * cf
			if row.m then
				local size = vec(row.m.size) * scale
				cf *= CFrame.new(vec(row.m.center) * scale)
				if row.proxy and row.m.shape == "ring" then
					cf *= CFrame.Angles(0, 0, math.pi / 2)
					size = Vector3.new(size.Y, size.X, size.Z)
					opacity *= 0.12
				end
				p.Size = size:Max(Vector3.new(0.012, 0.012, 0.012))
				p.CFrame = cf
				p.Transparency = 1 - opacity * row.alpha
			else
				p.CFrame = cf
				local x = row.fx
				if l.kind == "particles" then
                    if o.clock then x.TimeScale = math.clamp(o.particleRate and o.particleRate() or 1,0,1) end
                    if not row.fired then
						row.fired = true
						x:Emit(quality < 2 and s.weapon and math.max(1, math.floor(l.count * 0.6)) or l.count)
						if o.freezeAt then
							local steps = math.floor((t - l.keys[1][1]) * 60)
							if steps > 0 then
								pcall(function() x:FastForward(steps) end) -- Some Studio contexts only support freezing at birth.
							end
							x.TimeScale = 0
						end
					end
				elseif l.kind == "light" then
					x.Enabled = opacity > 0.01
					x.Brightness = (l.gamePower or l.power) * opacity
				else
					local target = l.target and resolve(l.target, t)
					x.Enabled = target ~= nil or l.endpoint ~= nil
					if x.Enabled then
						row.tip.Position = target and cf:PointToObjectSpace(target.Position) or vec(l.endpoint) * scale
						x.Transparency = NumberSequence.new(1 - opacity)
					end
				end
			end
		end
		if flash then
			flash.Brightness = math.min(0.16, pulse * 0.17)
			flash.Contrast = pulse * 0.06
		end
		if cameraFn and not o.reduced and dist < 66 then
			cameraFn(pulse * (1 - dist / 66), t, dt)
		end
	end
	local ok, err = pcall(function()
		setup()
		tick(clock, 0)
	end)
	if not ok then
		h.stop()
		error(err)
	end
	if not stopped then
		conn = Run.Heartbeat:Connect(function(dt)
			if not folder.Parent then
				h.stop()
				return
			end
			if o.freezeAt or paused then
				return
			end
			frames += 1
			worst = math.max(worst, dt)
			local previous = clock
            if o.clock then
                local success, value = pcall(o.clock)
                if not success or type(value) ~= "number" or value ~= value then
                    h.stop()
                    return
                end
                clock = math.max(clock, value)
                dt = clock - previous
            else
                clock += dt * (o.speed or 1)
            end
			if clock >= s.duration then
				h.stop()
				return
			end
			local good, msg = pcall(tick, clock, dt)
			if not good then
				h.stop()
				warn(msg)
			end
		end)
	end
	return h
end
function R.bind(s, track, marker, origin, o)
	return track:GetMarkerReachedSignal(marker):Connect(function()
		R.play(s, origin, o)
	end)
end
function R.stats()
	local n = 0
	for _, list in pairs(Pool) do
		n += #list
	end
	return {
		active = active,
		started = serial,
		pooled = n,
		updates = frames,
		worstHeartbeat = worst,
		missing = table.clone(misses),
	}
end
function R.clear()
	for h in pairs(table.clone(Playing)) do
		h.stop()
	end
	for _, bin in pairs(Pool) do
		for _, p in ipairs(bin) do
			p:Destroy()
		end
	end
	for _, row in pairs(Cache) do
		for _, entry in pairs(row) do
			entry.part:Destroy()
			entry.mesh:Destroy()
		end
	end
	for _, row in pairs(Masks) do
		for _, tex in pairs(row) do
			tex:Destroy()
		end
	end
	Masks = {}
	Pool = {}
	Cache = {}
	misses = {}
	worst = 0
	frames = 0
end
return R
