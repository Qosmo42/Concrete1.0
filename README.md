# Step Back

Moves the camera back on a close-up selfie, after the fact, using the lens law.

![](docs/dots.gif)

## Run

Double-click `run.cmd`, or serve the `web` folder.

## How

![](docs/how.svg)

## Build

```
pip install -r requirements.txt
python tools/download.py
python tools/extract.py
python tools/focal.py
python tools/uncertainty.py
python tools/export.py
```

Faces: Caltech Multi-Distance Portraits by Burgos-Artizzu, Ronchi and Perona (CC BY). Face points: MediaPipe.