warn = function(...)
	print(...)
end
RaycastParams = {
	new = function()
		return {}
	end,
}
Color3.fromHex = function()
	return Color3.new(1, 1, 1)
end
methods.Raycast = function()
	return nil
end
methods.FastForward = function() end
methods.ClearAllChildren = function(o)
	for _, v in ipairs(o:GetChildren()) do
		v:Destroy()
	end
end
local prev = V3.__index
V3.__index = function(v, k)
	if k == "Max" then
		return function(a, b)
			return v3(math.max(a.X, b.X), math.max(a.Y, b.Y), math.max(a.Z, b.Z))
		end
	end
	return prev(v, k)
end
workspace.CurrentCamera.CFrame = CFrame.new()
local z = { 0, 0, 0 }
local keys = { { 0, z, z, { 1, 1, 1 }, 1 }, { 0.5, { 0, 4, 0 }, { 0, 360, 0 }, { 2, 2, 2 }, 0.1 } }
local s = {
	name = "Test",
	duration = 0.5,
	geometry = { orb = { size = { 1, 1, 1 }, center = z, shape = "orb" } },
	layers = {},
}
for _, kind in ipairs({ "mesh", "beam", "trail", "particles", "screen", "light" }) do
	table.insert(s.layers, {
		id = kind,
		kind = kind,
		rank = 0,
		mesh = "orb",
		anchor = "Aura",
		color = "ffffff",
		power = 1,
		keys = keys,
		endpoint = {
			1,
			2,
			3,
		},
		count = 5,
	})
end
s.softMasks = { glint = { width = 2, alpha = "05af" } }
s.layers[4].material = "glint"
s.layers[4].brightness = 3.7
R.preload(s, { editable = true })
R.preload(s, { editable = true })
assert(maskWrites == 1)
local sampleFrame, size, a = R.sample(s.layers[1], 0.25)
assert(math.abs(a - 0.55) < 0.001 and size.X == 1.5 and sampleFrame.Position.Y == 2)
local function start(opts)
	return R.play(s, CFrame.new(), opts)
end
s.lane = { span = 60 }
local invalid, message = start({ aim = Vector3.new(0, 2, 0) })
assert(invalid == nil and message == "lane needs a horizontal direction")
local valid = assert(start({ aim = Vector3.new(16, 0, -55) }))
local masked = false
for _, p in ipairs(workspace:GetDescendants()) do
	if p:IsA("ParticleEmitter") and p.TextureContent and p.Brightness == 3.7 then
		masked = true
	end
end
assert(masked, "native sprite binding failed")
valid.stop()
local oldCF = CF.__index
CF.__index = function(c, k)
	if k == "Rotation" then
		return cf(v3(), c.r)
	end
	return oldCF(c, k)
end
s.layers[1].anchor = "CastHand"
s.anchorKeys = { CastHand = { { 0, { 1, 3, 0 }, z, { 1, 1, 1 }, 1 }, { 0.5, { 1, 3, 0 }, z, { 1, 1, 1 }, 1 } } }
for x = 1, 2 do
	local h = start({ freezeAt = 0.25, anchors = x == 2 and { CastHand = CFrame.new(2, 3, 0) * CFrame.Angles(0, 0, 1) }
		or {} })
	local found = false
	for _, p in ipairs(workspace:GetDescendants()) do
		if p.Name == "mesh" then
			assert(math.abs(p.Position.X - x) < 0.01 and math.abs(p.Position.Y - 5) < 0.01, "cast pivot")
			found = true
		end
	end
	assert(found)
	h.stop()
end
s.layers[1].anchor = "Aura"
s.anchorKeys = nil
CF.__index = oldCF
s.lane = nil
local before = #workspace:GetDescendants()
local frozen = start({ freezeAt = 0.25, screen = true })
local second = start({ screen = true })
assert(R.stats().active == 2 and not start({ maxCasts = 2 }))
_G.__heartbeats(3)
assert(frozen.time() == 0.25 and second.time() > 0)
second.stop()
second.stop()
assert(R.stats().active == 1)
local third = start({})
_G.__heartbeats(33)
assert(third.time() >= 0.5 and R.stats().active == 1)
frozen.stop()
assert(R.stats().active == 0 and R.stats().pooled > 0 and #workspace:GetDescendants() == before)
assert(not pcall(start, { strict = true }))
for i = 1, 20 do
	local h = start({ reduced = true })
	h.stop()
end
R.clear()
assert(maskClears == 1)
assert(#workspace:GetDescendants() == before and R.stats().pooled == 0 and R.stats().active == 0)
print("Lifecycle, cancellation, overlap, strict missing assets, freeze, culling and pool passed")
