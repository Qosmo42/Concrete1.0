-- Client-side VFX and temporary upper-body pose. No damage or camera writes.
local ability = require(script.Parent.Ability)
local run = game:GetService("RunService")
local cast = {}
local actors = setmetatable({}, {__mode="k"})
local function rot(x,y,z)
    return CFrame.Angles(math.rad(x), math.rad(y), math.rad(z))
end
local function ease(t,a,b)
    local f=math.clamp((t-a)/(b-a),0,1)
    return f*f*(3-2*f)
end
function cast.play(character,options)
    local o=table.clone(options or {})
    local root=character:FindFirstChild("HumanoidRootPart")
    local hand=character:FindFirstChild("RightHand") or character:FindFirstChild("Right Arm")
    assert(root and hand,"Focused shot requires a right hand and root")
    if actors[character] then actors[character].stop() end
    local joints={}
    for _,j in character:GetDescendants() do
        if j:IsA("Motor6D") or j:IsA("AnimationConstraint") then joints[j.Name:gsub(" ","")]=j end
    end
    local function pose(name,offset,blend)
        local j=joints[name]
        if j and j.Parent then
            local basis=j.C0.Rotation
            j.Transform=j.Transform:Lerp(basis:Inverse()*offset*basis,blend)
        end
    end
    -- Avatar packages can have non-vertical bone vectors even in the rest pose.
    -- Rotate those actual segments into the aiming direction instead of assuming
    -- each upper arm points straight down.
    local function align(segment,target)
        local u,v=segment.Unit,target.Unit
        local cross=u:Cross(v)
        if cross.Magnitude<.0001 then return u:Dot(v)>0 and CFrame.identity or rot(180,0,0) end
        return CFrame.fromAxisAngle(cross.Unit,math.atan2(cross.Magnitude,u:Dot(v)))
    end
    local a,b,d=joints.RightShoulder,joints.RightElbow,joints.RightWrist
    local upper=b and a and (b.C0.Position-a.C1.Position)
    local lower=d and b and (d.C0.Position-b.C1.Position)
    local direction=o.direction or root.CFrame.LookVector+Vector3.yAxis*.057
    assert(direction.Magnitude>.0001 and direction.Magnitude<math.huge,"Expected a finite nonzero direction")
    local axis=direction.Unit
    local across=axis:Cross(math.abs(axis.Y)>.98 and Vector3.zAxis or Vector3.yAxis).Unit
    local aim=CFrame.fromMatrix(Vector3.zero,axis,across:Cross(axis),across)
    -- Anchor the summon at cast time. The animation can recoil independently.
    local start=CFrame.new(root.Position+Vector3.new(0,1.24,0))*aim*CFrame.new(13.1,-4.5,0)
    local h,conn,listener
    local callback=o.onDone
    local function finish()
        if conn then conn:Disconnect() end
        if listener then listener:Disconnect() end
        if actors[character]==h then actors[character]=nil end
        if callback then callback() end
    end
    o.onDone=finish
    o.anchors=table.clone(o.anchors or {})
    local locked
    local function palm()
        return CFrame.new(hand.CFrame:PointToWorldSpace(Vector3.new(0,-hand.Size.Y*.47,0))+axis*.14)*aim
    end
    local direct=ability.spec.shot and ability.spec.shot.caster=="hand"
    if direct then
        o.anchors.Palm=palm
        o.anchors.Bore=function()
            if not locked and h and h.time()>=ability.spec.hit then locked=palm() end
            return locked or palm()
        end
    else
        -- Keep the summoning mark level on the ground even when the attack aims upward.
        local forward=Vector3.new(axis.X,0,axis.Z)
        forward=forward.Magnitude>.01 and forward.Unit or root.CFrame.LookVector
        local mark=root.Position+forward*6.1
        local params=RaycastParams.new()
        params.FilterDescendantsInstances={character}
        params.RespectCanCollide=true
        local floor=workspace:Raycast(mark+Vector3.yAxis*2,-Vector3.yAxis*14,params)
        local up=floor and floor.Normal or Vector3.yAxis
        local x=(forward-up*forward:Dot(up))
        if not floor or x.Magnitude<.01 then
            o.anchors.Pact=CFrame.new(0,-10000,0)
        else
            o.anchors.Pact=CFrame.fromMatrix(floor.Position+up*4.31,x.Unit,up)
        end
    end
    if o.editable==nil then o.editable=true end
    local err
    h,err=ability.play(start,o)
    if not h then return nil,err end
    actors[character]=h
    listener=character.AncestryChanged:Connect(function()
        if not character:IsDescendantOf(workspace) then h.stop() end
    end)
    conn=run.PreSimulation:Connect(function()
        if not hand.Parent or not root.Parent then h.stop() return end
        local t=h.time()

        if direct and t>=ability.spec.hit and not locked then locked=palm() end
        if o.pose==false then return end
        local w=ease(t,.03,.32)*(1-ease(t,3.86,4.41))
        if w<.001 then return end
        local prep=ease(t,.08,.35)-ease(t,.35,.75)
        local raise=ease(t,.27,1.03)-ease(t,3.18,4.15)
        local gather=ease(t,.3,.57)-ease(t,.57,.97)
        local load=ease(t,1.26,1.55)-ease(t,1.55,1.673)
        local recoil=ease(t,1.68,1.755)-ease(t,1.755,1.98)
        local fire=ease(t,1.69,1.83)-ease(t,2.92,3.21)
        local release=ease(t,2.95,3.07)-ease(t,3.07,3.45)
        local pitch=math.deg(math.asin(math.clamp(axis.Y,-1,1)))
        local lean=-4*raise+5*recoil+3*prep-3*load
        local twist=13*raise-7*prep-5*load-7*recoil
        local shoulder=(87+pitch)*raise-17*prep-27*gather-16*load+2*recoil+7*release+fire*math.sin(38*t)*.85
        pose("Waist",rot(lean,twist,1.2*raise),w)
        pose("Neck",rot(-lean*.8+pitch*.4*raise,-twist,0),w)
        local arm=rot(0,-twist,0)*rot(shoulder-lean,0,5+4*gather-4*raise)
        local elbow=rot(6+44*gather+16*load+6*recoil,0,0)
        local wrist=rot(-2-3*raise,0,-6*raise)
        if upper and lower and upper.Magnitude>.01 and lower.Magnitude>.01 then
            local forward=root.CFrame:VectorToObjectSpace(axis)
            local aimBlend=ease(t,.46,.99)*(1-ease(t,3.15,3.92))
            local brace=Vector3.new(.14,-.12-.44*load-.31*recoil+.14*release,0)
            local top=align(upper,forward+brace)
            local fore=align(lower,forward-brace*.76)
            local fist=align(-Vector3.yAxis,forward)
            local torso=rot(lean,twist,1.2*raise)
            arm=arm:Lerp(torso:Inverse()*top,aimBlend)
            elbow=elbow:Lerp(top:Inverse()*fore,aimBlend)
            wrist=wrist:Lerp(fore:Inverse()*fist,aimBlend)
        end
        pose("RightShoulder",arm,w)
        pose("RightElbow",elbow,w)
        pose("RightWrist",wrist,w)
        pose("LeftShoulder",rot(-7-31*raise-16*recoil,0,-9-17*raise),w)
        pose("LeftElbow",rot(17+53*raise,0,0),w)
        if o.stance then
            pose("Root",CFrame.new(0,-.04*raise,.105*recoil),w)
            pose("RightHip",rot(15*raise,0,5*raise),w)
            pose("LeftHip",rot(-6*raise,0,-5*raise),w)
            pose("RightKnee",rot(-11*raise,0,0),w)
            pose("LeftKnee",rot(-5*raise,0,0),w)
            pose("RightAnkle",rot(-4*raise,0,0),w)
            pose("LeftAnkle",rot(11*raise,0,0),w)
        end
    end)
    return h
end
return cast
