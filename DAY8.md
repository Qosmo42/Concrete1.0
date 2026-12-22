# Day 8 • Motion studio

Double-click Start-Genesis.cmd on the development laptop or run the following from the GenesisLite folder. The Python server chooses a free port on 127.0.0.1. Keep the terminal open and press Ctrl+C to stop it. Opening studio.html by itself will not work.

    & ..\..\work\genesis-env\Scripts\python.exe day8.py

## 1. Input and geometry (60 min)

Follow My drawing through analyze() in day8.py. The browser posts a JPEG or PNG to /photo or asks for the built-in photograph at /example. Day 2 cleans the image, Day 3 detects shapes and Day 4 converts pixels to metres. Toggle the five vision stages. A missing ramp is rejected. A missing usable ball gets an explicitly marked sample disk. The photo panel shows the input detection, while controls edit the reconstructed world. The length defaults to 13 cm. Changing length holds radius and lift fixed as an experiment.

Sketch uses three points instead of computer vision. Try the ramp top at (100,170), foot at (520,320) and centre at (220,100) on the 700 by 370 canvas. For a radius r and angle a, first contact lies r sin(a) to the left of the initial centre. Release is the fraction down the incline to that point. Lift is the vertical distance before touching. The model expects release 15–35% and lift 5–35 mm.

## 2. Independent outputs (60 min)

Read compare(). Both engines get the same scene. The physics engine steps at 2000 Hz. The predictor only gets the starting parameters and requested times. A flat extended ground matches training and allows a full 400 ms trace, unlike the finite tilted track on Day 5. One scene uses 800 integration steps plus the initial state. Keep every fifth state for display, then every eighth displayed interval for scoring. 5 × 8 × 0.5 ms = 20 ms. The known starting point is used for display only.

## 3. Data flow (60 min)

Read run() and paint() in studio.js. Moving a slider waits 80 ms for a pause, then posts JSON to /run. A sequence number discards stale results. Positions travel back to the browser as JSON. The same scale maps both paths into canvas pixels with y flipped. requestAnimationFrame draws smoothly by interpolating between samples. Pause and speed change presentation only. The chart uses sampled predictions, never interpolated ones. The ring represents the predicted centre, not predicted spin.

## 4. Investigate (60 min)

On My drawing the default release is 6.21%. Compare with 25%. Restore and try low gravity 1.62. Record mean error, worst sampled time and error at 400 ms. The label checks individual training ranges. Being inside them does not guarantee a reliable prediction. The network has no hard collision constraints. A ring crossing the ramp can be a genuine modeling error. No held-out test labels are used here.

## 5. Explain and test (60 min)

    & ..\..\work\genesis-env\Scripts\python.exe -m unittest

Explain why a 3 mm x miss and a 4 mm y miss produce 5 mm Euclidean error. Explain why independent inference matters, why sample times must match, and why a simulator comparison cannot measure physical accuracy. This local educational server has no public deployment or accounts. It processes images in memory. Keep private photographs out of the repository.
