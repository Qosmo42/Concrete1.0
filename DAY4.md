# Genesis Lite • Day 4 • Building the world

Open day4_results/lab.html offline. The HTML embeds copies of the original photos. Keep it private unless you want to share those photos. Run the following in PowerShell from GenesisLite.

    $py = '..\..\work\genesis-env\Scripts\python.exe'
    & $py day3.py
    & $py day4.py --length-cm 13
    & $py -m unittest

Run Day 3 again only if photos change. Day 4 replaces its generated JSON and lab on each run. Refresh the browser after rebuilding. The generator assumes the same reference length in all photos and a front-facing camera parallel to the page.

## Hour 1 • Coordinate frames

Compare all three photos in the selector. Move the opacity slider to zero. Tap the top of the ramp, then the bottom. The bottom is the origin B, x increases right and y upward. In a photo x increases right but y increases downward. Our resized pixel frame is 900 by 1200. For B = (653,860), a point 10 pixels left and 20 above is (643,840). The relative offset in world directions is (-10,+20). Day 1 used the bottom left of the image. Moving the origin changes positions but preserves distances and angles.

## Hour 2 • Scale and units

For each photo compute s = distance(A,B) / reference_metres. A reference of 13 cm equals 0.13 m. The third scene has 616.14 pixels along the ramp, about 4739.52 px/m. Convert positions by subtracting B, flipping vertical direction and dividing by s. Radii are distances, so only divide by s. A negative x means left of the ramp foot. Verify with the inverse mapping x = Bx + sX, y = By - sY. Try this for the ball.

One known length sets scale. It cannot correct perspective. The resulting 13 cm ramp is guaranteed by construction. Check a separate measured dimension such as ball diameter to assess scale accuracy. Day 3 used a fitted angle. Day 4 uses the final rounded endpoints after snapping. The ground keeps its slight tilt and is split at the ramp foot to prevent a gap.

## Hour 3 • The normal

Let A and B denote world points. Divide B-A by its length to obtain the unit tangent u, a direction along the slope of length one. Rotate it a quarter turn to get the upward normal n = (-uy, ux). Their dot product is zero. A dot product multiplies corresponding coordinates and adds them. Projecting C-A onto n gives the perpendicular distance from ball centre C to the ramp line. Subtract radius r to get the edge gap.

## Hour 4 • First contact

When C moves vertically down by d, its projection onto n decreases by d times ny. Therefore d = gap / ny. The landing centre is Q = C - (0,d). The contact point P = Q - r n must lie within the segment. The code checks this and flags invalid starts. It does not handle endpoint impacts, other obstacles, bounce or rolling. For release from rest with constant g = 9.81 m/s², d = gt²/2. Solve for t using metres. This is a model estimate for a virtual ball, not a measured time.

## Hour 5 • Predict, change and test

Run with --length-cm 26. The scale in px/m halves. Radius and drop double. Angle stays fixed. Fall time grows by sqrt(2). Explain why the drawing still lines up with the overlay. Restore --length-cm 13. Read test_day4.py and derive the expected drop for the 3-4-5 test before looking at the assertion.

Interview exercise: explain why a circle first touches a ramp at a point offset from its vertical centre line. Sketch the radius perpendicular to the surface.
