-- Opt-in local harness for a disposable test place. Warm the kit first.
local function benchmark(origin, count, reduced)
    if count == nil then
        local report = {}
        for _,n in ipairs({1,3,6}) do
            report[tostring(n)] = benchmark(origin,n,reduced)
        end
        return report
    end
	local run = game:GetService("RunService")
	assert(run:IsClient() and run:IsStudio(), "use a Studio client")
	local a = require(script.Parent.Ability)
	assert(a.stats().active == 0, "stop other casts first")
	count = math.clamp(count or 3, 1, 8)
	local function capture(seconds)
		local samples = {}
		local elapsed = 0
		repeat
			local dt = run.RenderStepped:Wait()
			table.insert(samples, dt * 1000)
			elapsed += dt
		until elapsed >= seconds
		table.sort(samples)
		return {
			frames = #samples,
			p50 = samples[math.ceil(#samples * 0.5)],
			p95 = samples[math.ceil(#samples * 0.95)],
			worst = samples[#samples],
		}
	end
	local base = capture(1)
	local handles = {}
	local ok, stress = pcall(function()
		for i = 1, count do
			local h = assert(
				a.play(origin * CFrame.new((i - 1) * 3, 0, 0), { strict = true, reduced = reduced or false, important = true })
			)
			table.insert(handles, h)
		end
		local cancelled = assert(a.play(origin, { strict = true, important = true }))
		cancelled.stop()
		return capture(a.spec.duration + 0.25)
	end)
	local alive = a.stats().active
	for _, h in ipairs(handles) do
		h.stop()
	end
	if not ok then
		error(stress)
	end
	return { deltaP95 = stress.p95-base.p95, baselineMs = base, stressMs = stress, activeBeforeForcedCleanup = alive, stats = a.stats() }
end
return benchmark
