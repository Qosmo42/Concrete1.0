# Day 3 • From ink to shapes

In PowerShell inside GenesisLite run

    $py = '..\..\work\genesis-env\Scripts\python.exe'
    & $py day3.py
    & $py -m unittest

The program reads photos directly, applies Day 2 defaults and writes edges, colored overlays and geometry.json to day3_results. The JSON uses resized image pixels, origin top left. Ball entries are [center x, center y, radius]. Each line has two [x,y] endpoints. The angle uses positive y upwards. The generated folder stays out of Git.

## First hour • Read the edge image

Compare the third photo's 5_Clean.png and its edges output. A mask answers which pixels are ink. An edge describes a sharp transition. A thick stroke often creates two edges.

Canny uses intensity derivatives to estimate how sharply brightness changes along x and y. The gradient magnitude is sqrt(Gx² + Gy²). Non-maximum suppression keeps local peaks across each boundary. Hysteresis keeps strong edges and weak ones linked to strong edges. Our 50 and 150 thresholds operate on gradient strength. On a binary mask the transitions are already sharp. Try Canny on the blurred grayscale image to see the difference.

## Second hour • Find lines

Represent a line as x cos(theta) + y sin(theta) = rho. Imagine dropping a perpendicular from the origin to the line. Its signed distance is rho and theta is the direction of the perpendicular. A vertical line x = 20 has theta = 0 and rho = 20. This representation avoids an infinite slope.

Each edge pixel votes for possible lines passing through it. Aligned pixels agree on a common pair. HoughLinesP samples edge evidence and returns finite segments. Our distance step is 1 pixel and angle step pi/720 radians (0.25 degrees). The vote threshold is 45. Minimum length rejects short marks. Maximum gap can bridge breaks but also connect unrelated strokes.

## Third hour • Turn segments into a ramp

Sort endpoints left to right. A downward slope increases image y. Choose the widest candidate between 8 and 70 degrees down. Fit y = mx + b to nearby ink using least squares, minimizing the sum of squared vertical errors. Use central 98% of x positions to reduce endpoint noise. The world angle is -atan2(m,1). Other nearby strokes can bias the fit. A nearly horizontal line is ground only near the lower ramp endpoint. The final endpoints are rounded and may be adjusted at the junction. The angle comes from the fit before rounding.

## Fourth hour • Find the ball

A circle satisfies (x-a)² + (y-b)² = r². Gradient directions near its boundary point along radii. HoughCircles uses these directions to find likely centers and estimates radii. We search for radii from 4% to 13% of the shorter dimension. This is a scene assumption. A detected circle represents a ball by convention.

## Fifth hour • Run a controlled failure

On a scratch copy change maxRadius from 0.13 to 0.06 times size. For a 900 px short side the new maximum is 54 px. The original 74 px ball cannot be returned at its correct size. Record any false matches. Restore the setting and rerun. Explain why the top horizontal in the first photo is rejected. Try an unseen drawing and record false detections. Three development photos are insufficient to estimate general accuracy.
