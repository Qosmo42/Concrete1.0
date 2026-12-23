# Camera-Specific HARP Zone Annotations

Store per-video normalized HARP zone JSON files here (coordinates in `[0, 1]`):

```json
{
  "video_name": "example_clip.mp4",
  "zone_id": "cam_example_01",
  "obstruction_zone": [0.08, 0.25, 0.36, 0.80],
  "hidden_zone": [0.30, 0.32, 0.54, 0.82],
  "conflict_zone": [0.36, 0.52, 0.78, 0.95],
  "notes": "Manually tuned to match a stopped bus on the left side of the frame."
}
```
