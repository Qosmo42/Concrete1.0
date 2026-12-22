# Day 5 • Simulating motion

Open day5_results/play.html locally. This file embeds your original photo. Keep it out of public commits unless you intend to share it. The current viewer framing is tuned to 03_scene.jpeg. The program selects the first reconstructed scene with both ground and ball. The other two photographs have no ball.

## 1. Watch, predict, measure (45 min)

Select Earth and click First contact. The ball touches the slope before the centre reaches the ramp. Watch at 0.05×. Reset, then Play. Switch to Smooth. Compare the dark radius mark. Try to predict which run reaches the ground first.

## 2. Read simulate() in day5.py (75 min)

A space holds bodies, shapes and the collision solver. The static body supports the ramp and two ground segments. Zero segment radius matches Day 4's thin line. The dynamic body carries mass, position, velocity and rotation. The attached circle defines its collision boundary. The centre of mass begins at rest. A flat uniform disk has moment of inertia I = m r² / 2. Our mass of 0.02 kg is an assumption. A solid 3D sphere would have I = 2 m r² / 5 and different rolling acceleration.

Each space.step(dt) advances simulated time. In free fall gravity changes vertical velocity by roughly -9.81 dt. Contact impulses push the disk away from the ramp and tangential friction can spin it. Surface coefficients are multiplied by default. Setting each track coefficient to one lets the disk supply the effective values. Elasticity measures rebound along the normal, not energy retained. The solver allows a small penetration tolerance. The replay stops when the centre passes the drawn track end or at the time limit.

## 3. Validate the first impact (60 min)

The collision callback records the first step reporting contact. For this photo the analytical estimate is 58.114 ms. Try the following from PowerShell inside GenesisLite.

    $py = '..\..\work\genesis-env\Scripts\python.exe'
    & $py -c "from day5 import load,simulate; s=load()[1]; print([(h,simulate(s,hz=h)['events']['ramp']) for h in (120,500,1000,2000,4000)])"
    & $py day5.py
    & $py -m unittest

The resulting seconds convert to 66.67, 60, 59, 58.5 and 58.25 ms. Smaller steps cost more computation. The browser draws stored positions at its own refresh rate. Playback speed changes viewing time only. A match to Day 4 checks numerical consistency under shared assumptions, not real-world accuracy.

## 4. Trace the data (60 min)

Each runs.json frame is [seconds, x metres, y metres, angle radians, speed metres/second, angular velocity radians/second]. The browser reverses the y direction and rotation sign when drawing pixels. Negative angular velocity is clockwise in world coordinates. Compare speed v to radius times absolute spin r|ω| at the end. Equal values suggest rolling without slip on stationary ground. The Smooth run has zero spin and positive speed. Low gravity changes only g. Bouncy changes only elasticity.

## 5. Practice (60 min)

Predict the effect of doubling the mass while keeping radius fixed. Change mass in a scratch copy and recompute the moment. Compare first contact. Explain why friction does not change the first impact time for a disk released in air and why it changes later motion. Explain how a numerical integrator differs from the analytical drop formula.
