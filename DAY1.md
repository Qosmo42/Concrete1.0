# Genesis Lite • Day 1

Can a drawing become a physical scene? Today we recover the endpoints of a single black line on a white canvas and measure its length and angle. This is classical computer vision. The physics engine and learned model come later.

## Start here

Open lab.html in a browser. No server or network needed. In PowerShell in this folder, use the isolated interpreter already set up on this machine.

    $py = '..\..\work\genesis-env\Scripts\python.exe'
    & $py ramp.py
    & $py -m unittest -v
    & $py build_lab.py

For a new checkout, use Python 3.13 and create your own environment instead.

    python -m venv .venv
    $py = '.\.venv\Scripts\python.exe'
    & $py -m pip install -r requirements.txt

## The five-hour lesson

| Minutes | Task | Checkpoint |
|---|---|---|
| 0–30 | Run the example and move the slider | Make B higher than A and predict the sign |
| 30–90 | Read draw_ramp and endpoints | Identify where row and column become x and y |
| 90–150 | Derive measure on paper | Recover the angle of a 3-4-5 triangle |
| 150–210 | Reimplement measure in a scratch copy without looking | Run the tests against the edited copy in place of ramp.py |
| 210–260 | Break the detector with a stray dot | Explain why the answer changed |
| 260–300 | Review the tests and rehearse the explanation below | Record one failure and a possible fix |

## Follow one image through ramp.py

1. A digital image is a grid. A grayscale pixel has one brightness value. For an unsigned 8-bit integer, 0 means black and 255 means white. NumPy creates 481 rows by 641 columns. OpenCV draws a one-pixel-wide segment. The endpoints are the known answer for our test.
2. OpenCV drawing points use (x, y). A NumPy array uses image[row, column], so pixel A lives at image[120, 80]. The first row is row zero.
3. The expression image < 128 creates a True/False mask. np.where returns the row and column indices of the True cells. The detector receives only pixels. It never reads the original drawing coordinates.
4. The leftmost and rightmost dark columns define the horizontal extent. Taking the median row in each column gives a central position when several rows are dark. A single mark outside the line can still corrupt an extreme column.
5. In the world frame, positive y points up. For H rows and scale s pixels per metre, X = x/s and Y = (H − 1 − y)/s. The last row maps to zero. We chose a scale for a virtual scene. A real photograph would need calibration to recover actual metres.
6. At s = 100, A = (0.8, 3.6) and B = (5.6, 1.8). Subtract A from B to get (4.8, −1.8). Pythagoras gives length = sqrt(4.8² + 1.8²) = 5.126 m. The direction is atan2(−1.8, 4.8) = −0.359 radians, or −20.56°. atan2 uses both signs to determine the quadrant and handles vertical directions. The detector itself rejects vertical lines because they span one column.
7. build_lab.py runs the pipeline for 45 drops and three scales. It saves measurements in lab.html. JavaScript only selects the result and redraws the diagram. Rebuild after changing Python. The diagram assumes the supplied A and B x positions.

## Break it on purpose

Insert this line immediately after image = draw_ramp() inside the main block of ramp.py.

    image[20, 10] = 0

Predict the result first. Run the file. A moves to (10, 20) because the minimum dark column changed. Remove the line after the experiment. How would you distinguish a connected ramp from an isolated pixel? This motivates connected components on Day 2.

## Interview rehearsal

- Why use synthetic images? The exact endpoints are known. This isolates geometry errors before introducing camera noise.
- Why test scale? A uniform change in units must change length while preserving angle. This checks a property across inputs.
- Why no neural network yet? We need a transparent baseline and verified geometry before predicting motion.
- What is the cost? Scanning H × W pixels takes O(HW) time. The mask needs O(HW) space and the coordinates need O(K) for K dark pixels.
- What would fail? Shadows, additional shapes, rotated camera perspective and stray ink. Seven passing unit tests do not measure accuracy on real photos.

## Nine-day architecture

Day 1 image → endpoints → world coordinates. Days 2–4 clean phone photos, separate lines and circles, then assemble an editable scene. Day 5 simulate with Pymunk. Days 6–7 generate trajectories, split by scene before training, and benchmark against an analytical baseline. Days 8–9 build the interface, measure errors and document limitations.

Portfolio budget in hours — Genesis Lite 45, DataPilot 35, RAGScope 30, DriftWatch 25, portfolio preparation 15.

## Day 2

[Photo collection, preprocessing and experiments](DAY2.md)

## Day 3

[Edges, lines and circles](DAY3.md)

## Day 4

[World coordinates and first contact](DAY4.md)

## Day 5

[Physics simulation and replay](DAY5.md)

## Day 6

[Synthetic data and leakage prevention](DAY6.md)

## Day 7

[Training and selection](DAY7.md) · [Validation comparison](day7_results/comparison.png)

## Day 8

[Motion studio instructions](DAY8.md)
