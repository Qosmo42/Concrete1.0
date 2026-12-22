# APEXRL per-circuit reference lines

Every circuit the project has been taught lives here as two files:

| File | Contents | Rewritten when |
| --- | --- | --- |
| `<name>.yaml` | Small, human-edited configuration: which geometry file, the game track id and length | The lap is re-recorded, or a threshold is retuned |
| `<name>.json` | The reference line itself: a few thousand resampled positions and curvatures | The lap is re-recorded |

They are separate on purpose. A config review should not have to scroll past a
megabyte of coordinates, and a re-recorded lap should not churn the configuration.

## Nothing here is written by hand

`game_track_id` and `game_track_length_m` are the values F1 2021 reported in its
own Session packet at the moment the reference lap was recorded. Recording a lap
and saving it is what creates these files:

```python
from apexrl.telemetry.f1_2021.adapter import F1_2021Adapter
from apexrl.tracks import attach_to_adapter, make_recorder, save_recording, track_settings

settings = track_settings("imola")
adapter = attach_to_adapter(F1_2021Adapter(), context.provider)  # see load_track_context

recorder = make_recorder(settings, track_length_m=session.m_trackLength,
                         game_track_id=session.m_trackId)
result = recorder.offer(frame)
if result and result.ok:
    save_recording(settings, result.geometry, description="reference lap")
```

Do not type a track id or a length in by hand. If either number is wrong, every
curvature, progress and lap-time figure derived from this circuit is wrong, and
nothing downstream will notice.

## This directory is empty until a lap is recorded

That is the intended state, not a missing feature. Asking for a circuit that has
not been recorded raises rather than falling back to a stand-in, because silently
running on the wrong circuit's curvature would corrupt every observation and reward
built on top of it. For offline work and tests, build an analytically known circuit
directly with `TrackGeometry.stadium_loop()` instead of adding a fake entry here.

`config/f1_2021.yaml` sets `track.default: imola`. Until an Imola lap is recorded,
loading it fails with instructions rather than guessing.

## The two lengths are not supposed to match

`game_track_length_m` is the length of the circuit's **centre** line, straight
through the apexes. A driven reference line cuts corners and runs wider, so
`reference_line_length_m` in the YAML is normally one to three per cent *longer*.
That is expected.

A line that comes out **shorter** by more than a few metres is a broken recording:
it means the lap did not close, and lap-time and progress derived from it will be
wrong. The loader warns when the two differ by more than ten per cent.

## The two files must agree

`game_track_id` is checked on every load. A file named `imola.json` that was
actually recorded at Silverstone raises rather than being used, because it would
otherwise produce curvature and progress figures that are subtly wrong for the
circuit being driven. A re-recording keeps the previous line as
`<name>.prev.json` so a bad lap can be recovered.

## Naming

Lowercase letters, digits, `-` and `_`, starting with a letter or digit, 64
characters at most. The name becomes both filenames, and a name that could escape
this directory is rejected.
